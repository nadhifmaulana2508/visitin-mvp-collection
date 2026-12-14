<?php
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

/**
 * Base URL follows the directory where this front controller is served.
 * This supports both the site root and local subdirectories such as /visitin-ao.
 */
$requestScheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$requestHost = $_SERVER['HTTP_HOST'] ?? 'localhost';
$appBasePath = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/'));
$appBasePath = ($appBasePath === '/' || $appBasePath === '.') ? '' : rtrim($appBasePath, '/');
define('BASE_APP', $requestScheme . '://' . $requestHost . $appBasePath);

require_once __DIR__ . '/api/config/env.php';
require_once __DIR__ . '/api/helpers/http.php';
require_once __DIR__ . '/api/helpers/cookie.php';
require_once __DIR__ . '/api/helpers/response.php';
require_once __DIR__ . '/api/config/database.php';
require_once __DIR__ . '/api/controllers/AuthController.php';
require_once __DIR__ . '/api/helpers/rbac_menu.php';
require_once __DIR__ . '/api/helpers/audit_log.php';

// =========================
// COOKIE -> SESSION BRIDGE (SSO TOKEN + LOCAL ROLE)
// =========================
// Jika ada cookie sso_token, decode dan refresh session dari token.
// Jika tidak ada cookie, JANGAN hapus session (karena login POST set session tanpa cookie).
if (!empty($_COOKIE['sso_token'])) {
    $token = $_COOKIE['sso_token'];
    $sessionToken = (string)($_SESSION['user_data']['token'] ?? '');

    if ($sessionToken !== $token) {
        $sessionUser = AuthController::buildSessionUser($token, AuthController::fetchLocalUserForToken($token));
        if ($sessionUser) {
            $_SESSION['user_data'] = $sessionUser;
        } else {
            clearAuthCookie();
            unset($_SESSION['user_data']);
        }
    }
}
// NOTE: Jika tidak ada cookie tapi session ada (dari POST login), biarkan session hidup.

// =========================
// AMBIL URL DARI REQUEST URI (ANTI BADAI NGINX)
// =========================
$requestUri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$requestUri = is_string($requestUri) ? $requestUri : '/';

// Hilangkan prefix aplikasi hanya jika request memang berada di subdirektori ini.
if ($appBasePath !== '' && ($requestUri === $appBasePath || str_starts_with($requestUri, $appBasePath . '/'))) {
    $requestUri = substr($requestUri, strlen($appBasePath));
}

$url = trim($requestUri, '/');

// =========================
// STATIC UPLOAD FALLBACK (aaPanel/Nginx rewrite)
// =========================
// Jika rewrite server melempar /uploads/... ke index.php, layani file aslinya.
if (strpos($url, 'uploads/') === 0) {
    $relativeUploadPath = str_replace(['..', '\\'], ['', '/'], $url);
    $filePath = realpath(__DIR__ . '/' . $relativeUploadPath);
    $uploadRoot = realpath(__DIR__ . '/uploads');

    if ($filePath && $uploadRoot && str_starts_with($filePath, $uploadRoot) && is_file($filePath)) {
        $mime = function_exists('mime_content_type') ? (mime_content_type($filePath) ?: 'application/octet-stream') : 'application/octet-stream';
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($filePath));
        header('Cache-Control: private, max-age=86400');
        header('X-Content-Type-Options: nosniff');
        readfile($filePath);
        exit;
    }

    http_response_code(404);
    echo 'File upload tidak ditemukan';
    exit;
}

// =========================
// JANGAN LEWATKAN API KE ROUTER HALAMAN
// =========================
if (strpos($url, 'api/') === 0) {
    $apiPath = __DIR__ . '/' . $url . '.php';

    if (is_file($apiPath)) {
        require $apiPath;
    } else {
        http_response_code(404);
        header('Content-Type: application/json'); // Output murni format JSON
        echo json_encode([
            'status' => false,
            'message' => 'API endpoint not found'
        ]);
    }
    exit;
}

// =========================
// ROUTING DEFAULT
// =========================

// *** HANDLE LOGIN POST (fallback tanpa JS/fetch) ***
if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($url === 'login' || $url === '')) {
    $idPeg = trim($_POST['id_peg'] ?? '');
    $password = $_POST['password'] ?? '';
    
    if ($idPeg !== '' && $password !== '') {
        try {
            AuthController::authenticateAndStoreSession($idPeg, $password);
            header('Location: ' . BASE_APP . '/home');
            exit;
        } catch (RuntimeException $e) {
            $_SESSION['login_error'] = $e->getMessage() ?: 'Login SSO gagal.';
        }
    }
}

if ($url === '') {
    // Kalau sudah login (ada session), langsung ke home; jika belum, ke login.
    $url = !empty($_SESSION['user_data']) ? 'home' : 'login';
}

// Pisahkan antara halaman (page) dan parameter (param)
[$page, $param] = array_pad(explode('/', $url, 2), 2, null);

// =========================
// GUARD: halaman yang butuh login
// =========================
$publicPages = ['login', 'reset'];
if (!in_array($page, $publicPages, true) && empty($_SESSION['user_data'])) {
    header('Location: ' . BASE_APP . '/login');
    exit;
}

// =========================
// KEAMANAN (SECURITY FIX)
// =========================
// Mencegah Path Traversal (Hacker memasukkan URL ../../ untuk baca file rahasia)
$page = basename($page); 

$baseDir = __DIR__;

// =========================
// REACT / SHADCN COLLECTION UI
// =========================
// Serve the compiled frontend for the authenticated dashboard and Collection
// routes. PHP remains the session boundary; only non-sensitive display fields
// are exposed to the browser. Legacy PHP pages continue through the router.
$reactUiPages = ['home', 'collection', 'account-handle', 'login', 'setting_rbac'];
$reactIndexPath = __DIR__ . '/frontend/dist/index.html';
$reactDevServer = rtrim(trim((string) env('VISITIN_FRONTEND_DEV_SERVER', '')), '/');
$requestHost = strtolower(trim((string)($_SERVER['HTTP_HOST'] ?? ''), '[]'));
$requestHost = preg_replace('/:\d+$/', '', $requestHost) ?? $requestHost;
$sessionUser = is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : [];
$canViewAuditLog = visitinAuditLogCanView($sessionUser);
$isAuditLogRoute = $page === 'audit-log';
$isLocalPrototypeHost = in_array($requestHost, ['localhost', '127.0.0.1', '::1'], true)
    && !visitinAuditLogIsProduction();
$useReactDevServer = false;
if ($isLocalPrototypeHost && preg_match('#^http://(?:127\.0\.0\.1|localhost):([1-9][0-9]{0,4})$#', $reactDevServer, $devServerMatch)) {
    $socket = @fsockopen('127.0.0.1', (int) $devServerMatch[1], $socketError, $socketMessage, 0.2);
    if (is_resource($socket)) {
        fclose($socket);
        $useReactDevServer = true;
    }
}

if ($isAuditLogRoute && !$canViewAuditLog) {
    http_response_code(visitinAuditLogIsEnabled() ? 403 : 404);
    echo visitinAuditLogIsEnabled() ? 'Akun ini tidak memiliki akses ke Audit Log.' : 'Halaman tidak ditemukan.';
    exit;
}

$shouldServeReact = in_array($page, $reactUiPages, true)
    || ($isAuditLogRoute && $canViewAuditLog);
if ($shouldServeReact && ($useReactDevServer || is_file($reactIndexPath))) {
    $menuAccess = visitinRbacDefaultAccess((string)($sessionUser['job_position'] ?? ''), $sessionUser);
    if (!$isAuditLogRoute && !empty($sessionUser['employee_id'])) {
        try {
            $menuAccess = visitinRbacMenuAccess(
                Database::getVisitin(),
                (string)($sessionUser['job_position'] ?? ''),
                (string)($sessionUser['unit_kerja'] ?? ''),
                (string)($sessionUser['employee_id'] ?? $sessionUser['id_peg'] ?? ''),
                $sessionUser
            );
        } catch (Throwable $error) {
            error_log('Visitin React menu access lookup failed: ' . $error->getMessage());
            $menuAccess = array_merge($menuAccess, [
                'can_access_ph_visits' => false,
                'can_access_ph_mapping_progress' => false,
                'can_access_hapus_buku' => false,
                'can_access_be' => false,
                'can_access_fe' => false,
                'can_access_sc' => false,
            ]);
        }
    }
    if (visitinRbacIsAdmin($sessionUser)) {
        $menuAccess = visitinRbacGrantAllMenuAccess($menuAccess);
    }
    $hasAssignedPhAccounts = false;
    $sessionEmployeeId = trim((string) ($sessionUser['employee_id'] ?? $sessionUser['id_peg'] ?? ''));
    if ($isLocalPrototypeHost && env_bool('COLLECTION_PH_LOCAL_DATA_ENABLED', false) && $sessionEmployeeId !== '') {
        try {
            $assignedPhCount = Database::getDpk()->prepare(
                'SELECT COUNT(*) FROM collection_ph_debtor_pic WHERE employee_id = :employee_id'
            );
            $assignedPhCount->execute([':employee_id' => $sessionEmployeeId]);
            $hasAssignedPhAccounts = (int) $assignedPhCount->fetchColumn() > 0;
        } catch (Throwable $error) {
            error_log('Visitin Account Handle menu lookup failed: ' . $error->getMessage());
        }
    }
    if (visitinRbacIsAdmin($sessionUser)) {
        $hasAssignedPhAccounts = true;
    }
    $safeUiContext = [
        'basePath' => $appBasePath,
        'authenticated' => !empty($_SESSION['user_data']),
        'canManageRbac' => !$isAuditLogRoute && visitinRbacIsAdmin($sessionUser),
        'canManagePhMapping' => !$isAuditLogRoute && visitinRbacCanManagePhMapping($sessionUser),
        'canViewAuditLog' => $canViewAuditLog,
        'auditLogOnly' => $isAuditLogRoute && $canViewAuditLog,
        'menuAccess' => [
            'dashboard' => !$isAuditLogRoute && !empty($menuAccess['can_access_home']),
            'phVisits' => !$isAuditLogRoute && !empty($menuAccess['can_access_ph_visits']),
            'phMappingProgress' => !$isAuditLogRoute && !empty($menuAccess['can_access_ph_mapping_progress']),
            'collection' => [
                'hapus-buku' => !$isAuditLogRoute && !empty($menuAccess['can_access_hapus_buku']),
                'be' => !$isAuditLogRoute && !empty($menuAccess['can_access_be']),
                'fe' => !$isAuditLogRoute && !empty($menuAccess['can_access_fe']),
                'sc' => !$isAuditLogRoute && !empty($menuAccess['can_access_sc']),
            ],
        ],
        'accountHandle' => [
            'ph' => !$isAuditLogRoute && $hasAssignedPhAccounts,
        ],
        'loginError' => $page === 'login' ? (string)($_SESSION['login_error'] ?? '') : '',
        'user' => [
            'name' => (string)($sessionUser['full_name'] ?? $sessionUser['nama'] ?? ''),
            'employeeId' => (string)($sessionUser['employee_id'] ?? $sessionUser['id_peg'] ?? ''),
            'officeCode' => (string)($sessionUser['kode_kantor'] ?? $sessionUser['kode'] ?? ''),
            'email' => (string)($sessionUser['email'] ?? ''),
            'phone' => (string)($sessionUser['telp'] ?? ''),
            'branchName' => (string)($sessionUser['branch'] ?? $sessionUser['branch_name'] ?? ''),
            'unitCode' => (string)($sessionUser['kode_unit_kerja'] ?? ''),
            'jobPosition' => (string)($sessionUser['job_position'] ?? ''),
            'unit' => (string)($sessionUser['unit_kerja'] ?? ''),
            'level' => (string)($sessionUser['level'] ?? ''),
            'group' => (string)($sessionUser['group_jabatan'] ?? ''),
            'role' => (string)($sessionUser['role'] ?? ''),
            'permissions' => array_values(array_filter(
                is_array($sessionUser['permissions'] ?? null) ? $sessionUser['permissions'] : [],
                static fn($permission): bool => is_string($permission) && trim($permission) !== ''
            )),
        ],
    ];
    $safeUiContextJson = json_encode(
        $safeUiContext,
        JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_UNESCAPED_SLASHES
    );
    if ($page === 'login') {
        unset($_SESSION['login_error']);
    }
    $reactHtml = null;
    if (is_string($safeUiContextJson) && $useReactDevServer) {
        $devOrigin = htmlspecialchars($reactDevServer, ENT_QUOTES, 'UTF-8');
        $appBaseHref = htmlspecialchars(rtrim(BASE_APP, '/') . '/', ENT_QUOTES, 'UTF-8');
        $reactHtml = '<!doctype html><html lang="id"><head><meta charset="UTF-8">' .
            '<meta name="viewport" content="width=device-width, initial-scale=1.0">' .
            '<meta name="theme-color" content="#f7f8fb"><base href="' . $appBaseHref . '">' .
            '<link rel="icon" type="image/svg+xml" href="' . $devOrigin . '/favicon.svg">' .
            '<title>Visitin · Collection</title>' .
            '<script>window.VISITIN_CONTEXT=' . $safeUiContextJson . ';</script>' .
            '<script type="module">import { injectIntoGlobalHook } from "' . $devOrigin . '/@react-refresh";' .
            'injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;</script>' .
            '<script type="module" src="' . $devOrigin . '/@vite/client"></script></head>' .
            '<body><div id="root"></div><script type="module" src="' . $devOrigin . '/src/main.tsx"></script></body></html>';
    } elseif (is_string($safeUiContextJson)) {
        $reactHtml = file_get_contents($reactIndexPath);
        if (is_string($reactHtml)) {
            $assetBase = htmlspecialchars(BASE_APP . '/frontend/dist/', ENT_QUOTES, 'UTF-8');
            $injectedHead = '<base href="' . $assetBase . '">' .
                '<script>window.VISITIN_CONTEXT=' . $safeUiContextJson . ';</script>';
            $reactHtml = preg_replace('/<head([^>]*)>/i', '$0' . $injectedHead, $reactHtml, 1) ?? $reactHtml;
        }
    }

    if (is_string($reactHtml)) {

        header('Content-Type: text/html; charset=UTF-8');
        header('Cache-Control: private, no-store, max-age=0');
        header('X-Content-Type-Options: nosniff');
        echo $reactHtml;
        exit;
    }
}

// Production login must not silently fall back to the legacy PHP page when
// the React build is missing or unreadable. This makes incomplete deployments
// visible and keeps /login on the React implementation.
if ($page === 'login') {
    http_response_code(503);
    header('Content-Type: text/plain; charset=UTF-8');
    header('Cache-Control: no-store');
    exit('Build React login belum tersedia. Deploy frontend/dist atau jalankan npm run build di folder frontend.');
}

// Lempar variabel $page biar bisa dibaca sama navbar.php untuk nentuin menu aktif
$current_page = $page; 

// =========================
// HEADER
// =========================
include $baseDir . "/views/header.php";

// Halaman login tidak usah menampilkan navbar
if ($page !== 'login') {
    include $baseDir . "/views/navbar.php";
}

// =========================
// LOAD PAGE
// =========================
$path = $baseDir . "/pages/{$page}.php";

if (is_file($path)) {
    if ($param !== null) {
        // Cegah serangan XSS pada parameter URL
        $_GET['id'] = htmlspecialchars($param, ENT_QUOTES, 'UTF-8'); 
    }
    include $path;
} else {
    // Tampilkan pesan 404 jika file halaman tidak ditemukan
    http_response_code(404);
    echo "<div class='container mt-5 pt-5 text-center'>
            <h1 class='text-danger' style='font-size: 5rem;'>404</h1>
            <h4>Halaman Tidak Ditemukan</h4>
            <p>Halaman <b>" . htmlspecialchars($page) . "</b> belum dibuat brokuu!</p>
            <a href='" . BASE_APP . "' class='btn btn-primary mt-3'>Kembali ke Home</a>
          </div>";
}

// =========================
// FOOTER / SCRIPT
// =========================
include $baseDir . "/views/script.php";
// include $baseDir . "/views/footer.php"; // Buka comment ini kalau nanti punya file footer khusus
?>

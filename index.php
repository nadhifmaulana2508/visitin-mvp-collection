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
// Session yang dibuat endpoint login API tetap dipakai saat cookie tidak hadir.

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

// API calls from hosts that only execute the root PHP front controller can
// dispatch through /index.php?url=api/index&action=....
if ($url === 'index.php' && ($_GET['url'] ?? '') === 'api/index') {
    $url = 'api/index';
}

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

// Static PWA files may be sent through this front controller by Nginx.
$pwaAssetTypes = [
    'manifest.json' => 'application/json; charset=UTF-8',
    'sw.js' => 'application/javascript; charset=UTF-8',
    'pwa-icons/visitin-180.png' => 'image/png',
    'pwa-icons/visitin-192.png' => 'image/png',
    'pwa-icons/visitin-512.png' => 'image/png',
];
if (isset($pwaAssetTypes[$url])) {
    $pwaAssetPath = realpath(__DIR__ . '/' . $url);
    $applicationRoot = realpath(__DIR__);
    if ($pwaAssetPath && $applicationRoot && str_starts_with($pwaAssetPath, $applicationRoot . DIRECTORY_SEPARATOR) && is_file($pwaAssetPath)) {
        header('Content-Type: ' . $pwaAssetTypes[$url]);
        header('Cache-Control: ' . ($url === 'manifest.json' || $url === 'sw.js' ? 'no-cache' : 'public, max-age=86400'));
        header('X-Content-Type-Options: nosniff');
        readfile($pwaAssetPath);
        exit;
    }

    http_response_code(404);
    exit('PWA asset tidak ditemukan');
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

if ($url === '') {
    // Kalau sudah login (ada session), langsung ke home; jika belum, ke login.
    $url = !empty($_SESSION['user_data']) ? 'home' : 'login';
}

// Nama route tingkat pertama dipakai untuk guard khusus Audit Log.
$page = explode('/', $url, 2)[0] ?? '';

// =========================
// GUARD: halaman yang butuh login
// =========================
$publicPages = ['login'];
if (!in_array($page, $publicPages, true) && empty($_SESSION['user_data'])) {
    header('Location: ' . BASE_APP . '/login');
    exit;
}

// =========================
// REACT FRONTEND
// =========================
// Serve every application page from React. PHP remains the session boundary;
// old PHP-rendered pages are no longer used as a fallback.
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

if ($useReactDevServer || is_file($reactIndexPath)) {
    $pwaManifestHref = htmlspecialchars(rtrim(BASE_APP, '/') . '/manifest.json', ENT_QUOTES, 'UTF-8');
    $pwaAppleIconHref = htmlspecialchars(rtrim(BASE_APP, '/') . '/pwa-icons/visitin-180.png', ENT_QUOTES, 'UTF-8');
    $menuAccess = visitinRbacDefaultAccess((string)($sessionUser['job_position'] ?? ''), $sessionUser);
    $userMenuOverride = null;
    $sessionEmployeeId = trim((string)($sessionUser['employee_id'] ?? ''));
    if ($sessionEmployeeId === '') {
        $sessionEmployeeId = trim((string)($sessionUser['id_peg'] ?? ''));
    }
    if (!$isAuditLogRoute && $sessionEmployeeId !== '') {
        try {
            $menuPdo = Database::getVisitin();
            $menuAccess = visitinRbacMenuAccess(
                $menuPdo,
                (string)($sessionUser['job_position'] ?? ''),
                (string)($sessionUser['unit_kerja'] ?? ''),
                $sessionEmployeeId,
                $sessionUser
            );
            $userMenuOverride = visitinRbacReadUserAccess(
                $menuPdo,
                $sessionEmployeeId
            );
        } catch (Throwable $error) {
            error_log('Visitin React menu access lookup failed: ' . $error->getMessage());
            $menuAccess = array_merge($menuAccess, [
                'can_access_ph_visits' => false,
                'can_access_janji_bayar' => false,
                'can_access_collection_summary_detail' => false,
                'can_access_ph_report' => false,
                'can_access_ph_mapping_progress' => false,
                'can_access_hapus_buku' => false,
                'can_access_rbac_matrix' => false,
                'can_access_ph_closing_data' => false,
                'can_access_be' => false,
                'can_access_fe' => false,
                'can_access_sc' => false,
                'can_view_credit_referrals' => false,
                'can_input_credit_referral' => false,
                'can_assign_credit_referral' => false,
                'can_follow_up_credit_initial' => false,
                'can_decide_credit_rac' => false,
                'can_view_credit_pipeline' => false,
                'can_view_credit_agenda' => false,
                'can_follow_up_credit_pipeline' => false,
                'can_finalize_credit_pipeline' => false,
            ]);
        }
    }
    // Admins start with every menu enabled, but a saved per-user matrix is
    // authoritative so administrators can hide the menus they do not use.
    if (visitinRbacIsAdmin($sessionUser) && $userMenuOverride === null) {
        $rbacMatrixAccess = !empty($menuAccess['can_access_rbac_matrix']);
        $phClosingDataAccess = !empty($menuAccess['can_access_ph_closing_data']);
        $menuAccess = visitinRbacGrantAllMenuAccess($menuAccess);
        $menuAccess['can_access_rbac_matrix'] = $rbacMatrixAccess;
        $menuAccess['can_access_ph_closing_data'] = $phClosingDataAccess;
    }
    $hasAssignedPhAccounts = false;
    $phDataEnabled = env_bool(
        'COLLECTION_PH_DATA_ENABLED',
        env_bool('COLLECTION_PH_LOCAL_DATA_ENABLED', false)
    );
    if ($phDataEnabled && $sessionEmployeeId !== '') {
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
    $hasMappedPhAccounts = $hasAssignedPhAccounts;
    if (visitinRbacIsAdmin($sessionUser)) {
        $hasAssignedPhAccounts = true;
    }
    $safeUiContext = [
        'basePath' => $appBasePath,
        'authenticated' => !empty($_SESSION['user_data']),
        'canManageRbac' => !$isAuditLogRoute && visitinRbacIsAdmin($sessionUser),
        'canAccessRbacMatrix' => !$isAuditLogRoute && !empty($menuAccess['can_access_rbac_matrix']),
        'canManagePhMapping' => !$isAuditLogRoute && visitinRbacCanManagePhMapping($sessionUser),
        'phMappingActions' => [
            'canDelete' => !$isAuditLogRoute && (visitinRbacIsAdmin($sessionUser) || !empty($menuAccess['can_delete_ph_mapping'])),
            'canExport' => !$isAuditLogRoute && (visitinRbacIsAdmin($sessionUser) || !empty($menuAccess['can_export_ph_mapping'])),
        ],
        'canViewAuditLog' => $canViewAuditLog,
        'auditLogOnly' => $isAuditLogRoute && $canViewAuditLog,
        'creditAccess' => [
            'canViewReferrals' => !$isAuditLogRoute && !empty($menuAccess['can_view_credit_referrals']),
            'canInput' => !$isAuditLogRoute && !empty($menuAccess['can_input_credit_referral']),
            'canViewPipeline' => !$isAuditLogRoute && !empty($menuAccess['can_view_credit_pipeline']),
            'canViewAgenda' => !$isAuditLogRoute && !empty($menuAccess['can_view_credit_agenda']),
            'canAssign' => !$isAuditLogRoute && !empty($menuAccess['can_assign_credit_referral']),
            'canManageProducts' => !$isAuditLogRoute && !empty($menuAccess['can_manage_credit_products']),
            'canInitialFollowUp' => !$isAuditLogRoute && !empty($menuAccess['can_follow_up_credit_initial']),
            'canDecideRac' => !$isAuditLogRoute && !empty($menuAccess['can_decide_credit_rac']),
            'canPipelineFollowUp' => !$isAuditLogRoute && !empty($menuAccess['can_follow_up_credit_pipeline']),
            'canFinalizePipeline' => !$isAuditLogRoute && !empty($menuAccess['can_finalize_credit_pipeline']),
            'isCreditAo' => !$isAuditLogRoute && (
                !visitinRbacIsAdmin($sessionUser)
                && (($sessionUser['role'] ?? '') === 'ao_kredit'
                    || in_array('AO_KREDIT', $sessionUser['permissions'] ?? [], true))
            ),
        ],
        'menuAccess' => [
            'collectionWorkspace' => !$isAuditLogRoute && !empty($menuAccess['can_access_collection_workspace']),
            'creditWorkspace' => !$isAuditLogRoute && !empty($menuAccess['can_access_credit_workspace']),
            'dashboard' => !$isAuditLogRoute && !empty($menuAccess['can_access_home']),
            'phVisits' => !$isAuditLogRoute && !empty($menuAccess['can_access_ph_visits']),
            'phPromises' => !$isAuditLogRoute && !empty($menuAccess['can_access_janji_bayar']),
            'collectionSummaryDetail' => !$isAuditLogRoute && !empty($menuAccess['can_access_collection_summary_detail']),
            'phReport' => !$isAuditLogRoute && !empty($menuAccess['can_access_ph_report']),
            'phMappingProgress' => !$isAuditLogRoute && !empty($menuAccess['can_access_ph_mapping_progress']),
            'phClosingData' => !$isAuditLogRoute && !empty($menuAccess['can_access_ph_closing_data']),
            'collection' => [
                'hapus-buku' => !$isAuditLogRoute && !empty($menuAccess['can_access_hapus_buku']),
                'be' => !$isAuditLogRoute && !empty($menuAccess['can_access_be']),
                'fe' => !$isAuditLogRoute && !empty($menuAccess['can_access_fe']),
                'sc' => !$isAuditLogRoute && !empty($menuAccess['can_access_sc']),
            ],
        ],
        'accountHandle' => [
            'ph' => !$isAuditLogRoute && $hasAssignedPhAccounts,
            'mappedPh' => !$isAuditLogRoute && $hasMappedPhAccounts,
        ],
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
    $reactHtml = null;
    if (is_string($safeUiContextJson) && $useReactDevServer) {
        $devOrigin = htmlspecialchars($reactDevServer, ENT_QUOTES, 'UTF-8');
        $appBaseHref = htmlspecialchars(rtrim(BASE_APP, '/') . '/', ENT_QUOTES, 'UTF-8');
        $reactHtml = '<!doctype html><html lang="id"><head><meta charset="UTF-8">' .
            '<meta name="viewport" content="width=device-width, initial-scale=1.0">' .
            '<meta name="theme-color" content="#fbfbfb"><meta name="apple-mobile-web-app-capable" content="yes">' .
            '<meta name="apple-mobile-web-app-title" content="Visitin">' .
            '<meta name="apple-mobile-web-app-status-bar-style" content="default">' .
            '<link rel="manifest" href="' . $pwaManifestHref . '">' .
            '<link rel="apple-touch-icon" href="' . $pwaAppleIconHref . '"><base href="' . $appBaseHref . '">' .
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
                '<link rel="manifest" href="' . $pwaManifestHref . '">' .
                '<link rel="apple-touch-icon" href="' . $pwaAppleIconHref . '">' .
                '<meta name="apple-mobile-web-app-capable" content="yes">' .
                '<meta name="apple-mobile-web-app-title" content="Visitin">' .
                '<meta name="apple-mobile-web-app-status-bar-style" content="default">' .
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

// Never fall through to the removed PHP/Bootstrap frontend when the React
// build is missing or unreadable.
http_response_code(503);
header('Content-Type: text/plain; charset=UTF-8');
header('Cache-Control: no-store');
exit('Build React belum tersedia atau gagal dibaca. Jalankan npm run build dari root repository.');

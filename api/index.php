<?php
// --- /api/index.php ---
// Front Controller / Router utama API

// Handle CORS preflight
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    header("Access-Control-Allow-Origin: *");
    header("Access-Control-Allow-Methods: OPTIONS,GET,POST,PUT,DELETE");
    header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With");
    header("Access-Control-Max-Age: 86400");
    http_response_code(204);
    exit;
}

// Setup Headers untuk REST API
header("Access-Control-Allow-Origin: *");
header("Content-Type: application/json; charset=UTF-8");
header("Access-Control-Allow-Methods: OPTIONS,GET,POST,PUT,DELETE");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With");

// Bootstrap
require_once __DIR__ . '/config/env.php';
require_once __DIR__ . '/helpers/response.php';
require_once __DIR__ . '/helpers/http.php';
require_once __DIR__ . '/helpers/cookie.php';
require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/middlewares/AuthMiddleware.php';

// Autoload controllers
spl_autoload_register(function ($class) {
    $file = __DIR__ . '/controllers/' . $class . '.php';
    if (is_file($file)) {
        require_once $file;
    }
});

// Start session (untuk session bridge & dummy storage)
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

// Tangkap request method & action
$request_method = $_SERVER["REQUEST_METHOD"];
$action = $_GET['action'] ?? '';

// =====================================================
// ROUTER: Coba match di file router khusus dulu
// =====================================================

// Prospect router (action prefix: prospect_* atau master_*)
if (str_starts_with($action, 'prospect_') || str_starts_with($action, 'master_')) {
    $matched = require __DIR__ . '/routers/prospect.php';
    if ($matched !== false) exit;
}

if (str_starts_with($action, 'credit_workflow_')) {
    try {
        $matched = require __DIR__ . '/routers/credit_workflow.php';
        if ($matched !== false) exit;
    } catch (Throwable $error) {
        error_log('Visitin credit workflow endpoint failed: ' . $error->getMessage());
        sendResponse(500, 'Layanan Kredit gagal diproses. Pastikan migrasi database Visitin sudah dijalankan.', null);
    }
}

if (str_starts_with($action, 'ao_credit_')) {
    $matched = require __DIR__ . '/routers/ao_credit_portfolio.php';
    if ($matched !== false) exit;
}

if (str_starts_with($action, 'collection_ph_') || $action === 'collection_visit_action_catalog') {
    $matched = require __DIR__ . '/routers/collection_ph.php';
    if ($matched !== false) exit;
}

if (str_starts_with($action, 'collection_segment_')) {
    $matched = require __DIR__ . '/routers/collection_segment.php';
    if ($matched !== false) exit;
}

if (str_starts_with($action, 'collection_credit_visit_')) {
    $matched = require __DIR__ . '/routers/collection_credit_visits.php';
    if ($matched !== false) exit;
}

if ($action === 'audit_log_list') {
    AuthMiddleware::require();
    require_once __DIR__ . '/helpers/audit_log.php';
    if (!visitinAuditLogIsEnabled()) {
        sendResponse(404, 'Audit log sedang dinonaktifkan.', null);
    }
    $actor = is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : [];
    if (!visitinAuditLogCanView($actor)) {
        sendResponse(403, 'Akun ini tidak memiliki akses ke Audit Log.', null);
    }
    if ($request_method !== 'GET') {
        sendResponse(405, 'Method harus GET.', null);
    }
    require_once __DIR__ . '/controllers/AuditLogController.php';
    (new AuditLogController(Database::getVisitin()))->list($_GET);
}

// RBAC menu berbasis jabatan. Endpoint ini hanya mengatur tampilan menu;
// pemeriksaan akses ke halaman dan tindakan bisnis tetap mengikuti aturan lama.
if (str_starts_with($action, 'rbac_')) {
    AuthMiddleware::require();
    require_once __DIR__ . '/helpers/rbac_menu.php';
    require_once __DIR__ . '/controllers/RbacController.php';

    try {
        $controller = new RbacController(
            Database::getVisitin(),
            is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : []
        );

        switch ($action) {
            case 'rbac_bootstrap':
                if ($request_method !== 'GET') sendResponse(405, 'Method harus GET', null);
                $controller->bootstrap();
                break;

            case 'rbac_matrix':
                if ($request_method !== 'GET') sendResponse(405, 'Method harus GET', null);
                $controller->matrix([
                    'scope' => $_GET['scope'] ?? 'role',
                    'job_position' => $_GET['job_position'] ?? '',
                    'unit_kerja' => $_GET['unit_kerja'] ?? '',
                    'employee_id' => $_GET['employee_id'] ?? '',
                ]);
                break;

            case 'rbac_save':
                if ($request_method !== 'POST') sendResponse(405, 'Method harus POST', null);
                $controller->save(readJsonBody());
                break;

            case 'rbac_reset_users':
                if ($request_method !== 'POST') sendResponse(405, 'Method harus POST', null);
                $controller->resetUsers(readJsonBody());
                break;

            case 'rbac_bulk_deny_permission':
                if ($request_method !== 'POST') sendResponse(405, 'Method harus POST', null);
                $controller->bulkDenyPermission(readJsonBody());
                break;

            case 'rbac_global_permission_restore':
                if ($request_method !== 'POST') sendResponse(405, 'Method harus POST', null);
                $controller->restoreGlobalPermission(readJsonBody());
                break;

            default:
                sendResponse(404, 'Endpoint RBAC tidak ditemukan.', null);
        }
    } catch (Throwable $error) {
        error_log('Visitin RBAC endpoint failed: ' . $error->getMessage());
        sendResponse(500, 'Matrix akses gagal diproses. Periksa migrasi database Visitin dan log PHP server.', null);
    }
}

// =====================================================
// ROUTER: Action utama (auth, kunjungan, dll)
// =====================================================
switch ($action) {

    // ===================== AUTH =====================
    case 'login':
        if ($request_method !== 'POST') {
            sendResponse(405, 'Method harus POST', null);
        }
        (new AuthController())->login(readJsonBody());
        break;

    case 'whoami':
        if ($request_method !== 'GET') {
            sendResponse(405, 'Method harus GET', null);
        }
        (new AuthController())->whoami();
        break;

    case 'sso_session':
        if ($request_method !== 'POST') {
            sendResponse(405, 'Method harus POST', null);
        }
        (new AuthController())->storeSsoSession(readJsonBody());
        break;

    case 'logout':
        if ($request_method !== 'POST') {
            sendResponse(405, 'Method harus POST', null);
        }
        (new AuthController())->logout();
        break;

    case 'file_upload':
        if ($request_method !== 'GET') {
            sendResponse(405, 'Method harus GET', null);
        }

        AuthMiddleware::require();
        $path = trim((string)($_GET['path'] ?? ''), '/');
        if ($path === '' || !str_starts_with($path, 'uploads/')) {
            sendResponse(400, 'Path file tidak valid', null);
        }

        $path = str_replace(['..', '\\'], ['', '/'], $path);
        $filePath = realpath(__DIR__ . '/../' . $path);
        $uploadRoot = realpath(__DIR__ . '/../uploads');
        if (!$filePath || !$uploadRoot || !str_starts_with($filePath, $uploadRoot) || !is_file($filePath)) {
            sendResponse(404, 'File upload tidak ditemukan', null);
        }

        $mime = function_exists('mime_content_type') ? (mime_content_type($filePath) ?: 'application/octet-stream') : 'application/octet-stream';
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . filesize($filePath));
        header('Cache-Control: private, max-age=86400');
        header('X-Content-Type-Options: nosniff');
        readfile($filePath);
        exit;

    // ===================== KUNJUNGAN (legacy) =====================
    case 'get_mapping':
        echo json_encode([
            "status" => "success",
            "data" => [
                ["id" => 1, "nama" => "Bapak Supriyadi", "jenis" => "Remedial"],
                ["id" => 2, "nama" => "Ibu Siti", "jenis" => "Kredit"]
            ]
        ]);
        break;

    case 'create_kunjungan':
        if ($request_method === 'POST') {
            $data = json_decode(file_get_contents("php://input"));
            echo json_encode(["status" => "success", "message" => "Data kunjungan berhasil disimpan!"]);
        } else {
            echo json_encode(["status" => "error", "message" => "Method harus POST"]);
        }
        break;

    // ===================== UPLOAD FOTO =====================
    case 'upload_foto':
        if ($request_method !== 'POST') {
            sendResponse(405, 'Method harus POST', null);
        }
        $token = AuthMiddleware::require();

        $body = readJsonBody();
        $base64 = $body['foto_base64'] ?? null;
        $prefix = $body['prefix'] ?? 'prospek';

        if (!$base64) {
            sendResponse(400, 'foto_base64 wajib diisi', null);
        }

        // Decode base64
        $imgData = base64_decode(preg_replace('#^data:image/\w+;base64,#i', '', $base64));
        if (!$imgData) {
            sendResponse(400, 'Format base64 tidak valid', null);
        }

        // Buat folder uploads
        $uploadDir = __DIR__ . '/../uploads/' . $prefix . '/';
        if (!is_dir($uploadDir)) {
            mkdir($uploadDir, 0755, true);
        }

        // Generate filename
        $filename = $prefix . '_' . date('Ymd_His') . '_' . uniqid() . '.jpg';
        $filepath = $uploadDir . $filename;

        if (file_put_contents($filepath, $imgData)) {
            $relativePath = 'uploads/' . $prefix . '/' . $filename;
            sendResponse(200, 'Foto berhasil diupload', ['path' => $relativePath, 'filename' => $filename]);
        } else {
            sendResponse(500, 'Gagal menyimpan file', null);
        }
        break;

    // ===================== DEFAULT =====================
    default:
        http_response_code(404);
        echo json_encode(["status" => "error", "message" => "Endpoint API tidak ditemukan: " . $action]);
        break;
}

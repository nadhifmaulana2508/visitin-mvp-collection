<?php
declare(strict_types=1);

if (!in_array($action, ['collection_segment_list', 'collection_segment_detail'], true)) {
    return false;
}

if ($request_method !== 'GET') {
    sendResponse(405, 'Method harus GET.', null);
}

$token = AuthMiddleware::require();
require_once __DIR__ . '/../helpers/rbac_menu.php';
$actor = is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : [];
$menuAccess = visitinRbacMenuAccess(
    Database::getVisitin(),
    (string) ($actor['job_position'] ?? ''),
    (string) ($actor['unit_kerja'] ?? ''),
    (string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''),
    $actor
);
$segment = strtoupper(trim((string) ($_GET['segment'] ?? '')));
$requiredAccess = match ($segment) {
    'BE' => 'can_access_be',
    'FE' => 'can_access_fe',
    'SC', 'ALL' => 'can_access_sc',
    default => null,
};
if ($requiredAccess === null) sendResponse(400, 'Segment harus ALL, SC, FE, atau BE.', null);
if (empty($menuAccess[$requiredAccess]) && (!visitinRbacIsAdmin($actor)
    || visitinRbacAccessKeyGloballyDenied(Database::getVisitin(), $requiredAccess))) {
    sendResponse(403, 'Akun ini belum memiliki akses ke segment ' . $segment . '.', null);
}

$controller = new CollectionSegmentController();
if ($action === 'collection_segment_list') {
    $controller->list($segment, $_GET, $token);
} else {
    $controller->detail(
        $segment,
        trim((string) ($_GET['kode_kantor'] ?? '')),
        trim((string) ($_GET['no_rekening'] ?? '')),
        $_GET,
        $token
    );
}

return true;

<?php
declare(strict_types=1);

$creditVisitActions = [
    'collection_credit_visit_list',
    'collection_credit_visit_detail',
    'collection_credit_visit_history',
    'collection_credit_visit_action_catalog',
    'collection_credit_visit_create',
];
if (!in_array($action, $creditVisitActions, true)) {
    return false;
}
if ($action === 'collection_credit_visit_create' ? $request_method !== 'POST' : $request_method !== 'GET') {
    sendResponse(405, $action === 'collection_credit_visit_create' ? 'Method harus POST.' : 'Method harus GET.', null);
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
$canAccessCreditCollection = !empty($menuAccess['can_access_be'])
    || !empty($menuAccess['can_access_fe'])
    || !empty($menuAccess['can_access_sc'])
    || visitinRbacIsAdmin($actor);
if (!$canAccessCreditCollection) sendResponse(403, 'Akun ini belum memiliki akses Collection Kredit.', null);

$input = $action === 'collection_credit_visit_create' ? readJsonBody() : [];
$segment = strtoupper(trim((string) ($_GET['segment'] ?? $input['segment'] ?? '')));
if (in_array($action, ['collection_credit_visit_history', 'collection_credit_visit_action_catalog', 'collection_credit_visit_create'], true)) {
    $requiredSegmentAccess = match ($segment) {
        'BE' => 'can_access_be',
        'FE' => 'can_access_fe',
        'SC' => 'can_access_sc',
        default => null,
    };
    if ($requiredSegmentAccess === null) sendResponse(400, 'Segment harus BE, FE, atau SC.', null);
    if (empty($menuAccess[$requiredSegmentAccess]) && !visitinRbacIsAdmin($actor)) {
        sendResponse(403, 'Akun ini belum memiliki akses ke segment ' . $segment . '.', null);
    }
}

$scope = CollectionPhController::resolveActorScope($actor);
$allowedCreditSegments = [];
foreach (['SC' => 'can_access_sc', 'FE' => 'can_access_fe', 'BE' => 'can_access_be'] as $creditSegment => $permissionKey) {
    if (!empty($menuAccess[$permissionKey]) || visitinRbacIsAdmin($actor)) $allowedCreditSegments[] = $creditSegment;
}
$controller = new CollectionCreditVisitController();
switch ($action) {
    case 'collection_credit_visit_list':
        $controller->list($_GET, $actor, $scope, $token, $allowedCreditSegments);
        break;
    case 'collection_credit_visit_detail':
        $controller->detail((string) ($_GET['id'] ?? ''), $actor, $scope);
        break;
    case 'collection_credit_visit_history':
        $controller->history($_GET, $actor, $scope, $token);
        break;
    case 'collection_credit_visit_action_catalog':
        $controller->actionCatalog();
        break;
    case 'collection_credit_visit_create':
        $controller->create($input, $actor, $scope, $token);
        break;
}

return true;

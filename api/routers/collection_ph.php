<?php
declare(strict_types=1);

$collectionPhActions = [
    'collection_ph_list',
    'collection_ph_list_export',
    'collection_ph_region_options',
    'collection_ph_detail',
    'collection_ph_my_accounts',
    'collection_ph_my_account_detail',
    'collection_ph_my_visit_list',
    'collection_ph_my_visit_action_catalog',
    'collection_ph_my_visit_history',
    'collection_ph_my_visit_detail',
    'collection_ph_my_visit_create',
    'collection_ph_my_visit_photo',
    'collection_visit_action_catalog',
    'collection_ph_visit_list',
    'collection_ph_visit_history',
    'collection_ph_visit_detail',
    'collection_ph_visit_create',
    'collection_ph_visit_photo',
    'collection_ph_pic_employees',
    'collection_ph_pic_assign',
    'collection_ph_pic_import',
    'collection_ph_dpk_import',
    'collection_ph_team_import',
    'collection_ph_pic_export',
    'collection_ph_pic_delete',
    'collection_ph_snapshot_export',
    'collection_ph_snapshot_import',
    'collection_ph_promise_notifications',
    'collection_ph_promise_list',
    'collection_ph_mapping_progress',
    'collection_ph_mapping_progress_export',
    'collection_ph_mapping_accounts',
    'collection_ph_report_docx',
];

if (!in_array($action, $collectionPhActions, true)) {
    return false;
}

$phDataEnabled = env_bool(
    'COLLECTION_PH_DATA_ENABLED',
    env_bool('COLLECTION_PH_LOCAL_DATA_ENABLED', false)
);
if (!$phDataEnabled) {
    sendResponse(404, 'Data PH lokal tidak tersedia di lingkungan ini.', null);
}

$allowedMethods = match ($action) {
    'collection_ph_list', 'collection_ph_list_export', 'collection_ph_region_options', 'collection_ph_detail', 'collection_ph_my_accounts', 'collection_ph_my_account_detail', 'collection_ph_my_visit_list', 'collection_ph_my_visit_action_catalog', 'collection_ph_my_visit_history',
    'collection_ph_my_visit_detail', 'collection_ph_my_visit_photo', 'collection_visit_action_catalog', 'collection_ph_visit_list', 'collection_ph_visit_history',
    'collection_ph_visit_detail', 'collection_ph_visit_photo', 'collection_ph_pic_employees',
<<<<<<< Updated upstream
    'collection_ph_mapping_progress', 'collection_ph_mapping_progress_export', 'collection_ph_mapping_accounts', 'collection_ph_pic_export', 'collection_ph_promise_notifications' => ['GET'],
    'collection_ph_snapshot_export' => ['GET'],
    'collection_ph_visit_create', 'collection_ph_my_visit_create', 'collection_ph_pic_assign', 'collection_ph_pic_import', 'collection_ph_dpk_import', 'collection_ph_team_import', 'collection_ph_pic_delete', 'collection_ph_snapshot_import', 'collection_ph_report_docx' => ['POST'],
=======
    'collection_ph_mapping_progress', 'collection_ph_mapping_progress_export', 'collection_ph_mapping_accounts', 'collection_ph_pic_export', 'collection_ph_promise_notifications', 'collection_ph_promise_list' => ['GET'],
    'collection_ph_visit_create', 'collection_ph_my_visit_create', 'collection_ph_pic_assign', 'collection_ph_pic_import', 'collection_ph_dpk_import', 'collection_ph_pic_delete', 'collection_ph_report_docx' => ['POST'],
>>>>>>> Stashed changes
    default => [],
};
if (!in_array($request_method, $allowedMethods, true)) {
    sendResponse(405, 'Method tidak sesuai untuk aksi ini.', null);
}

AuthMiddleware::require();
require_once __DIR__ . '/../helpers/rbac_menu.php';

$actor = is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : [];
$access = visitinRbacMenuAccess(
    Database::getVisitin(),
    (string) ($actor['job_position'] ?? ''),
    (string) ($actor['unit_kerja'] ?? ''),
    (string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''),
    $actor
);

$accountHandleActions = [
    'collection_ph_my_accounts',
    'collection_ph_my_account_detail',
    'collection_ph_my_visit_list',
    'collection_ph_my_visit_action_catalog',
    'collection_ph_my_visit_history',
    'collection_ph_my_visit_detail',
    'collection_ph_my_visit_create',
    'collection_ph_my_visit_photo',
];
$isAccountHandleAction = in_array($action, $accountHandleActions, true);
$actorEmployeeId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
$isPhClosingDataAction = in_array($action, ['collection_ph_snapshot_export', 'collection_ph_snapshot_import', 'collection_ph_team_import'], true);
$isAdmin = visitinRbacIsAdmin($actor);
$isPtpNotificationAction = $action === 'collection_ph_promise_notifications';
$isPromiseListAction = $action === 'collection_ph_promise_list';
$notificationAssignedEmployeeId = null;
if ($isAccountHandleAction && $actorEmployeeId === '') {
    sendResponse(401, 'Sesi pengguna tidak memiliki identitas pegawai.', null);
}
$requiredAccess = match ($action) {
<<<<<<< Updated upstream
    'collection_ph_snapshot_export', 'collection_ph_snapshot_import', 'collection_ph_team_import' => 'can_access_ph_closing_data',
=======
    'collection_ph_promise_list' => 'can_access_janji_bayar',
>>>>>>> Stashed changes
    'collection_ph_report_docx' => 'can_access_ph_report',
    'collection_ph_visit_list' => 'can_access_ph_visits',
    'collection_ph_mapping_progress', 'collection_ph_mapping_progress_export', 'collection_ph_mapping_accounts', 'collection_ph_pic_delete', 'collection_ph_dpk_import' => 'can_access_ph_mapping_progress',
    default => 'can_access_hapus_buku',
};
$isReportDataReadAction = match ($action) {
    'collection_ph_visit_list' => ($_GET['export_xlsx'] ?? '') !== '1',
    'collection_ph_list', 'collection_ph_mapping_progress' => ($_GET['export_xlsx'] ?? '') !== '1',
    default => false,
};
$requiredFeatureKey = null;
foreach (visitinRbacCatalog() as $menu) {
    if ($menu['access_key'] === $requiredAccess) {
        $requiredFeatureKey = $menu['feature_key'];
        break;
    }
}
$globallyDeniedFeatures = visitinRbacGloballyDeniedFeatures(Database::getVisitin());
$requiredFeatureGloballyDenied = $requiredFeatureKey !== null
    && in_array($requiredFeatureKey, $globallyDeniedFeatures, true);
<<<<<<< Updated upstream
if ($isPhClosingDataAction && empty($access['can_access_ph_closing_data'])) {
    sendResponse(403, 'Akun ini belum memiliki akses Data Hapus Buku.', null);
}
if ($isPtpNotificationAction && !$isAdmin
=======
if (($isPtpNotificationAction || $isPromiseListAction) && !$isAdmin
>>>>>>> Stashed changes
    && empty($access['can_access_hapus_buku'])) {
    if ($actorEmployeeId !== '') {
        try {
            $assigned = Database::getDpk()->prepare(
                'SELECT 1 FROM collection_ph_debtor_pic WHERE employee_id = :employee_id LIMIT 1'
            );
            $assigned->execute([':employee_id' => $actorEmployeeId]);
            if ($assigned->fetchColumn()) {
                $notificationAssignedEmployeeId = $actorEmployeeId;
            }
        } catch (Throwable $error) {
            error_log('Collection PH notification access lookup failed: ' . $error->getMessage());
        }
    }
    if ($notificationAssignedEmployeeId === null) {
        sendResponse(403, 'Akun ini belum memiliki akses ke janji bayar PH.', null);
    }
}
if (!$isAccountHandleAction && !$isPtpNotificationAction && !$isPromiseListAction && empty($access[$requiredAccess])
    && (!$isAdmin || $requiredFeatureGloballyDenied)
    && !($isReportDataReadAction && !empty($access['can_access_ph_report']))) {
    $message = match ($requiredAccess) {
        'can_access_ph_visits' => 'Akun ini belum memiliki akses Rekap Kunjungan PH.',
        'can_access_ph_mapping_progress' => 'Akun ini belum memiliki akses Progres Mapping PH.',
        default => 'Akun ini belum memiliki akses Hapus Buku.',
    };
    sendResponse(403, $message, null);
}

// The dashboard's expanded recap requests complete per-Korwil detail data.
// Keep it behind its dedicated permission even when the base PH pages are allowed.
$isCollectionSummaryDetailRequest = ($_GET['dashboard_detail'] ?? '') === '1';
if ($isCollectionSummaryDetailRequest && empty($access['can_access_collection_summary_detail'])) {
    sendResponse(403, 'Akun ini belum memiliki akses Detail Ringkasan Collection.', null);
}

$isPhPicMappingAction = in_array($action, ['collection_ph_pic_employees', 'collection_ph_pic_assign', 'collection_ph_pic_import', 'collection_ph_dpk_import'], true);
if ($isPhPicMappingAction && !$isAdmin && !visitinRbacCanManagePhMapping($actor)) {
    sendResponse(403, 'Mapping PIC PH hanya tersedia untuk Kepala Bidang Pemasaran atau Kepala Cabang.', null);
}
if ($action === 'collection_ph_pic_export' && empty($access['can_export_ph_mapping']) && !$isAdmin) {
    sendResponse(403, 'Akun ini belum memiliki hak ekspor mapping PH.', null);
}
if (in_array($action, ['collection_ph_mapping_progress', 'collection_ph_mapping_progress_export'], true)
    && ($action === 'collection_ph_mapping_progress_export' || ($_GET['export_xlsx'] ?? '') === '1')
    && empty($access['can_export_ph_mapping'])
    && !$isAdmin) {
    sendResponse(403, 'Akun ini belum memiliki hak ekspor progres mapping PH.', null);
}
if ($action === 'collection_ph_pic_delete' && empty($access['can_delete_ph_mapping'])) {
    sendResponse(403, 'Akun ini belum memiliki hak hapus mapping PH.', null);
}

$scope = CollectionPhController::resolveActorScope($actor);
if ($isPhPicMappingAction && !$isAdmin && ($scope['type'] ?? '') !== 'cabang') {
    sendResponse(403, 'Mapping PIC PH hanya dapat dilakukan untuk cabang akun sendiri.', null);
}
if ($action === 'collection_ph_dpk_import' && !$isAdmin) {
    sendResponse(403, 'Impor daftar DPK hanya tersedia untuk admin.', null);
}
$accountHandleEmployeeId = $isAdmin ? null : $actorEmployeeId;
$accountHandleVisitEmployeeId = $actorEmployeeId;
$controller = new CollectionPhController();

switch ($action) {
    case 'collection_ph_snapshot_export':
        $controller->exportSnapshot($_GET);
        break;
    case 'collection_ph_snapshot_import':
        $controller->importSnapshotRows(readJsonBody());
        break;
    case 'collection_ph_team_import':
        $controller->importTeamAccounts(readJsonBody(), $actor);
        break;
    case 'collection_ph_report_docx':
        require_once __DIR__ . '/../helpers/collection_ph_report_docx.php';
        collectionPhReportDocx(readJsonBody());
        break;
    case 'collection_ph_list':
        $controller->list($_GET, $scope);
        break;
    case 'collection_ph_list_export':
        $exportQuery = $_GET;
        $exportQuery['export_xlsx'] = '1';
        $controller->list($exportQuery, $scope);
        break;
    case 'collection_ph_region_options':
        $controller->regionOptions($_GET, $scope);
        break;
    case 'collection_ph_detail':
        $controller->debtorDetail($_GET, $scope);
        break;
    case 'collection_ph_my_accounts':
        $controller->myAccounts($_GET, $scope, $actor);
        break;
    case 'collection_ph_my_account_detail':
        $controller->debtorDetail($_GET, $scope, $accountHandleEmployeeId);
        break;
    case 'collection_ph_my_visit_list':
        $controller->listVisits($_GET, $scope, $accountHandleVisitEmployeeId);
        break;
    case 'collection_ph_my_visit_action_catalog':
        $controller->actionCatalog($accountHandleEmployeeId, $_GET['ph_account_id'] ?? null, $scope);
        break;
    case 'collection_ph_my_visit_history':
        $controller->visitHistory($_GET, $scope, $accountHandleVisitEmployeeId);
        break;
    case 'collection_ph_my_visit_detail':
        $controller->visitDetail($_GET['id'] ?? '', $scope, $accountHandleVisitEmployeeId);
        break;
    case 'collection_ph_my_visit_create':
        $controller->createVisit(readJsonBody(), $scope, $actor, $accountHandleEmployeeId);
        break;
    case 'collection_ph_my_visit_photo':
        $controller->streamVisitPhoto($_GET['id'] ?? '', $scope, $accountHandleVisitEmployeeId);
        break;
    case 'collection_ph_pic_employees':
        $controller->picEmployees($_GET, $scope);
        break;
    case 'collection_ph_pic_assign':
        $controller->assignPics(readJsonBody(), $scope, $actor);
        break;
    case 'collection_ph_pic_import':
        $controller->importPicMappings(readJsonBody(), $scope, $actor);
        break;
    case 'collection_ph_dpk_import':
        $controller->importDpkAccounts(readJsonBody(), $actor);
        break;
    case 'collection_ph_pic_export':
        $controller->exportPicMappings($_GET, $scope);
        break;
    case 'collection_ph_pic_delete':
        $controller->deletePicMappings(readJsonBody(), $scope, $actor);
        break;
    case 'collection_ph_mapping_progress':
        $controller->mappingProgress($_GET, $scope);
        break;
    case 'collection_ph_mapping_progress_export':
        $exportQuery = $_GET;
        $exportQuery['export_xlsx'] = '1';
        $controller->mappingProgress($exportQuery, $scope);
        break;
    case 'collection_ph_mapping_accounts':
        $controller->mappingAccounts($_GET, $scope);
        break;
    case 'collection_ph_promise_notifications':
        $controller->promiseNotifications($scope, $notificationAssignedEmployeeId);
        break;
    case 'collection_ph_promise_list':
        $controller->promiseList($_GET, $scope, $notificationAssignedEmployeeId);
        break;
    case 'collection_visit_action_catalog':
        $controller->actionCatalog(null, $_GET['ph_account_id'] ?? null, $scope);
        break;
    case 'collection_ph_visit_list':
        $controller->listVisits($_GET, $scope);
        break;
    case 'collection_ph_visit_history':
        $controller->visitHistory($_GET, $scope);
        break;
    case 'collection_ph_visit_detail':
        $controller->visitDetail($_GET['id'] ?? '', $scope);
        break;
    case 'collection_ph_visit_create':
        $controller->createVisit(readJsonBody(), $scope, $actor);
        break;
    case 'collection_ph_visit_photo':
        $controller->streamVisitPhoto($_GET['id'] ?? '', $scope);
        break;
}

return true;

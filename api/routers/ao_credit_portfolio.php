<?php

switch ($action) {
    case 'ao_credit_portfolio_list':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET', null);
        AuthMiddleware::require();
        require_once __DIR__ . '/../helpers/rbac_menu.php';
        $actor = is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : [];
        $menuAccess = visitinRbacMenuAccess(
            Database::getVisitin(),
            (string)($actor['job_position'] ?? ''),
            (string)($actor['unit_kerja'] ?? ''),
            (string)($actor['employee_id'] ?? $actor['id_peg'] ?? ''),
            $actor
        );
        if (empty($menuAccess['can_access_sc']) && (!visitinRbacIsAdmin($actor) || visitinRbacAccessKeyGloballyDenied(Database::getVisitin(), 'can_access_sc'))) sendResponse(403, 'Akun ini belum memiliki akses SC.', null);
        (new AoCreditPortfolioController())->list($_GET);
        break;

    case 'ao_credit_portfolio_detail':
        if ($request_method !== 'GET') sendResponse(405, 'Method harus GET', null);
        AuthMiddleware::require();
        require_once __DIR__ . '/../helpers/rbac_menu.php';
        $actor = is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : [];
        $menuAccess = visitinRbacMenuAccess(
            Database::getVisitin(),
            (string)($actor['job_position'] ?? ''),
            (string)($actor['unit_kerja'] ?? ''),
            (string)($actor['employee_id'] ?? $actor['id_peg'] ?? ''),
            $actor
        );
        if (empty($menuAccess['can_access_sc']) && (!visitinRbacIsAdmin($actor) || visitinRbacAccessKeyGloballyDenied(Database::getVisitin(), 'can_access_sc'))) sendResponse(403, 'Akun ini belum memiliki akses SC.', null);
        (new AoCreditPortfolioController())->detail($_GET);
        break;

    case 'ao_credit_portfolio_save_pipeline':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST', null);
        AuthMiddleware::require();
        require_once __DIR__ . '/../helpers/rbac_menu.php';
        $actor = is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : [];
        $menuAccess = visitinRbacMenuAccess(
            Database::getVisitin(),
            (string)($actor['job_position'] ?? ''),
            (string)($actor['unit_kerja'] ?? ''),
            (string)($actor['employee_id'] ?? $actor['id_peg'] ?? ''),
            $actor
        );
        if (empty($menuAccess['can_access_sc']) && (!visitinRbacIsAdmin($actor) || visitinRbacAccessKeyGloballyDenied(Database::getVisitin(), 'can_access_sc'))) sendResponse(403, 'Akun ini belum memiliki akses SC.', null);
        (new AoCreditPortfolioController())->savePipelineTarget(readJsonBody());
        break;

    case 'ao_credit_portfolio_save_activity':
        if ($request_method !== 'POST') sendResponse(405, 'Method harus POST', null);
        AuthMiddleware::require();
        require_once __DIR__ . '/../helpers/rbac_menu.php';
        $actor = is_array($_SESSION['user_data'] ?? null) ? $_SESSION['user_data'] : [];
        $menuAccess = visitinRbacMenuAccess(
            Database::getVisitin(),
            (string)($actor['job_position'] ?? ''),
            (string)($actor['unit_kerja'] ?? ''),
            (string)($actor['employee_id'] ?? $actor['id_peg'] ?? ''),
            $actor
        );
        if (empty($menuAccess['can_access_sc']) && (!visitinRbacIsAdmin($actor) || visitinRbacAccessKeyGloballyDenied(Database::getVisitin(), 'can_access_sc'))) sendResponse(403, 'Akun ini belum memiliki akses SC.', null);
        (new AoCreditPortfolioController())->saveActivity(readJsonBody());
        break;

    default:
        return false;
}

return true;

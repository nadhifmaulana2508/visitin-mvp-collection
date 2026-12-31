<?php
declare(strict_types=1);

/**
 * Visitin menu RBAC.
 *
 * RBAC data is stored in Visitin's own local application database. Feature
 * keys use the `visitin:` namespace so future API integrations can identify
 * Visitin menu entries without coupling this database to Monbis.
 */

function visitinRbacCatalog(): array
{
    return [
        ['feature_key' => 'visitin:page:home', 'feature_label' => 'Ringkasan Hapus Buku', 'page_slug' => 'home', 'module_name' => 'Hapus Buku', 'sort_order' => 10, 'access_key' => 'can_access_home', 'area_key' => 'collection', 'area_entry' => true],
        ['feature_key' => 'visitin:page:collection_summary_detail', 'feature_label' => 'Detail Ringkasan Hapus Buku', 'page_slug' => null, 'module_name' => 'Hapus Buku', 'sort_order' => 11, 'access_key' => 'can_access_collection_summary_detail', 'area_key' => 'collection', 'area_entry' => false],
        ['feature_key' => 'visitin:page:ph_visits', 'feature_label' => 'Rekap Kunjungan PH', 'page_slug' => 'hapus-buku/kunjungan', 'module_name' => 'Hapus Buku', 'sort_order' => 20, 'access_key' => 'can_access_ph_visits', 'area_key' => 'collection', 'area_entry' => true],
        ['feature_key' => 'visitin:page:ph_promises', 'feature_label' => 'Janji Bayar', 'page_slug' => 'hapus-buku/janji-bayar', 'module_name' => 'Hapus Buku', 'sort_order' => 21, 'access_key' => 'can_access_janji_bayar', 'area_key' => 'collection', 'area_entry' => true],
        ['feature_key' => 'visitin:page:ph_report', 'feature_label' => 'Laporan PH per KC', 'page_slug' => 'hapus-buku/laporan', 'module_name' => 'Hapus Buku', 'sort_order' => 22, 'access_key' => 'can_access_ph_report', 'area_key' => 'collection', 'area_entry' => true],
        ['feature_key' => 'visitin:page:ph_mapping_progress', 'feature_label' => 'Progres Mapping PH', 'page_slug' => 'hapus-buku/progres-mapping', 'module_name' => 'Hapus Buku', 'sort_order' => 25, 'access_key' => 'can_access_ph_mapping_progress', 'area_key' => 'collection', 'area_entry' => true],
        ['feature_key' => 'visitin:page:hapus_buku', 'feature_label' => 'Hapus Buku', 'page_slug' => 'hapus-buku', 'module_name' => 'Hapus Buku', 'sort_order' => 30, 'access_key' => 'can_access_hapus_buku', 'area_key' => 'collection', 'area_entry' => true],
        ['feature_key' => 'visitin:page:rbac_matrix', 'feature_label' => 'Matrix Akses Menu', 'page_slug' => 'setting_rbac', 'module_name' => 'Administrasi', 'sort_order' => 60, 'access_key' => 'can_access_rbac_matrix', 'area_key' => 'admin', 'area_entry' => true],
        ['feature_key' => 'visitin:page:ph_closing_data', 'feature_label' => 'Data Hapus Buku', 'page_slug' => 'admin/data-hapus-buku', 'module_name' => 'Administrasi', 'sort_order' => 70, 'access_key' => 'can_access_ph_closing_data', 'area_key' => 'admin', 'area_entry' => true],
        ['feature_key' => 'visitin:page:collection_be', 'feature_label' => 'BE · 180+ hari', 'page_slug' => 'kredit/be', 'module_name' => 'Kredit', 'sort_order' => 40, 'access_key' => 'can_access_be', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:page:collection_fe', 'feature_label' => 'FE · >30 hari', 'page_slug' => 'kredit/fe', 'module_name' => 'Kredit', 'sort_order' => 50, 'access_key' => 'can_access_fe', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:page:collection_sc', 'feature_label' => 'SC · 0–30 hari', 'page_slug' => 'kredit/sc', 'module_name' => 'Kredit', 'sort_order' => 60, 'access_key' => 'can_access_sc', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:page:credit_referrals', 'feature_label' => 'Referal Prospek', 'page_slug' => 'credit/referrals', 'module_name' => 'Kredit', 'sort_order' => 10, 'access_key' => 'can_view_credit_referrals', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:action:credit_referral_create', 'feature_label' => 'Input Prospek', 'page_slug' => null, 'module_name' => 'Kredit', 'sort_order' => 11, 'access_key' => 'can_input_credit_referral', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:action:credit_referral_assign', 'feature_label' => 'Menugaskan prospek ke AO Kredit', 'page_slug' => null, 'module_name' => 'Kredit', 'sort_order' => 12, 'access_key' => 'can_assign_credit_referral', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:action:credit_initial_follow_up', 'feature_label' => 'Mencatat follow-up awal', 'page_slug' => null, 'module_name' => 'Kredit', 'sort_order' => 13, 'access_key' => 'can_follow_up_credit_initial', 'area_key' => 'credit', 'area_entry' => false],
        ['feature_key' => 'visitin:action:credit_rac_decision', 'feature_label' => 'Memutuskan RAC singkat', 'page_slug' => null, 'module_name' => 'Kredit', 'sort_order' => 14, 'access_key' => 'can_decide_credit_rac', 'area_key' => 'credit', 'area_entry' => false],
        ['feature_key' => 'visitin:page:credit_pipeline', 'feature_label' => 'Pipeline Kredit', 'page_slug' => 'credit/pipeline', 'module_name' => 'Kredit', 'sort_order' => 15, 'access_key' => 'can_view_credit_pipeline', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:page:credit_pipeline_recommendations', 'feature_label' => 'Rekomendasi Pipeline', 'page_slug' => 'credit/pipeline-recommendations', 'module_name' => 'Kredit', 'sort_order' => 16, 'access_key' => 'can_view_credit_pipeline_recommendations', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:page:credit_agenda', 'feature_label' => 'Agenda AO', 'page_slug' => 'credit/agenda', 'module_name' => 'Kredit', 'sort_order' => 17, 'access_key' => 'can_view_credit_agenda', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:page:credit_products', 'feature_label' => 'Master Produk', 'page_slug' => 'credit/products', 'module_name' => 'Kredit', 'sort_order' => 18, 'access_key' => 'can_manage_credit_products', 'area_key' => 'credit', 'area_entry' => true],
        ['feature_key' => 'visitin:action:credit_pipeline_follow_up', 'feature_label' => 'Mencatat follow-up pipeline', 'page_slug' => null, 'module_name' => 'Kredit', 'sort_order' => 16, 'access_key' => 'can_follow_up_credit_pipeline', 'area_key' => 'credit', 'area_entry' => false],
        ['feature_key' => 'visitin:action:credit_pipeline_finalize', 'feature_label' => 'Mencatat hasil akhir pipeline', 'page_slug' => null, 'module_name' => 'Kredit', 'sort_order' => 17, 'access_key' => 'can_finalize_credit_pipeline', 'area_key' => 'credit', 'area_entry' => false],
        ['feature_key' => 'visitin:action:credit_pipeline_documents_upload', 'feature_label' => 'Mengunggah hasil analisis dan komite pipeline', 'page_slug' => null, 'module_name' => 'Kredit', 'sort_order' => 18, 'access_key' => 'can_upload_credit_pipeline_documents', 'area_key' => 'credit', 'area_entry' => false],
    ];
}

function visitinRbacIsAdmin(array $user): bool
{
    $permissions = $user['permissions'] ?? [];
    if (!is_array($permissions)) {
        $permissions = [];
    }

    return ($user['role'] ?? '') === 'developer' || in_array('DEV', $permissions, true);
}

function visitinRbacGrantAllMenuAccess(array $access): array
{
    foreach (visitinRbacCatalog() as $menu) {
        $access[$menu['access_key']] = true;
    }

    $access['can_export_ph_mapping'] = true;

    return visitinRbacDerivedMenuAccess($access);
}

function visitinRbacCanManagePhMapping(array $user): bool
{
    // Administrator access keeps the mapping flow testable for the local admin account.
    if (visitinRbacIsAdmin($user)) {
        return true;
    }

    $normalize = static function ($value): string {
        $text = trim((string) $value);
        $text = function_exists('mb_strtolower') ? mb_strtolower($text, 'UTF-8') : strtolower($text);
        return trim(preg_replace('/\s+/u', ' ', $text) ?? $text);
    };

    $jobPosition = $normalize($user['job_position'] ?? '');
    $level = $normalize($user['level'] ?? '');
    $isMarketingHead = preg_match('/^kepala bidang pemasaran(?:\b|$)/u', $jobPosition) === 1
        || $level === 'kepala bidang pemasaran';
    $isBranchHead = preg_match('/^kepala cabang(?:\b|$)/u', $jobPosition) === 1
        || $level === 'kepala cabang';

    return $isMarketingHead || $isBranchHead;
}

function visitinRbacIsCreditAo(string $jobPosition, array $profile = []): bool
{
    $job = function_exists('mb_strtolower') ? mb_strtolower(trim($jobPosition), 'UTF-8') : strtolower(trim($jobPosition));
    $group = function_exists('mb_strtolower') ? mb_strtolower(trim((string)($profile['group_jabatan'] ?? '')), 'UTF-8') : strtolower(trim((string)($profile['group_jabatan'] ?? '')));
    return str_contains($job, 'account officer kredit') || str_contains($job, 'ao kredit') || str_contains($group, 'ao kredit');
}

function visitinRbacIsCreditMarketingHead(string $jobPosition, array $profile = []): bool
{
    $values = [$jobPosition, $profile['level'] ?? '', $profile['group_jabatan'] ?? ''];
    $text = implode(' ', array_map(static function ($value): string {
        $value = trim((string)$value);
        return function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
    }, $values));
    return str_contains($text, 'kepala bidang') && str_contains($text, 'pemasaran');
}

function visitinRbacDefaultAccess(string $jobPosition, array $profile = []): array
{
    $job = function_exists('mb_strtolower')
        ? mb_strtolower(trim($jobPosition), 'UTF-8')
        : strtolower(trim($jobPosition));

    $isDeveloper = str_contains($job, 'staf sistem dan jaringan ti')
        || str_contains($job, 'kepala divisi operasional');
    $isAoKredit = str_contains($job, 'account officer kredit') || str_contains($job, 'ao kredit');
    $isAoDana = str_contains($job, 'account officer dana') || str_contains($job, 'ao dana');
    $isAoRemedial = str_contains($job, 'account officer remedial') || str_contains($job, 'ao remedial');
    $isCreditAo = visitinRbacIsCreditAo($jobPosition, $profile);
    $isCreditMarketingHead = visitinRbacIsCreditMarketingHead($jobPosition, $profile);
    $isLeader = str_contains($job, 'kepala kantor wilayah')
        || str_contains($job, 'kepala cabang')
        || str_contains($job, 'kepala bidang pemasaran')
        || str_contains($job, 'kepala divisi pemasaran')
        || str_contains($job, 'direksi')
        || str_contains($job, 'dewan komisaris');
    $profileText = function (array $keys) use ($profile): string {
        $parts = [];
        foreach ($keys as $key) {
            $value = trim((string) ($profile[$key] ?? ''));
            if ($value !== '') $parts[] = function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
        }
        return implode(' ', $parts);
    };
    $officeCode = trim((string) ($profile['kode_kantor'] ?? $profile['office_code'] ?? ''));
    $scopeText = $profileText(['unit_kerja', 'branch', 'branch_name', 'access_korwil']);
    $isHeadOfficeScope = $officeCode === '000'
        || str_contains($scopeText, 'kantor pusat')
        || str_contains($scopeText, 'direksi')
        || str_contains($scopeText, 'dewan komisaris');
    $isKorwilScope = trim((string) ($profile['access_korwil'] ?? '')) !== ''
        || str_contains($scopeText, 'area kantor wilayah')
        || str_contains($job, 'kepala kantor wilayah');
    $isAo = $isAoKredit || $isAoDana || $isAoRemedial;
    $hasMapping = $isDeveloper || $isLeader || $isAoKredit || $isAoRemedial;

    return [
        'can_access_home' => true,
        'can_access_collection_summary_detail' => false,
        'can_input_prospek' => true,
        'can_view_daftar_prospek' => $isDeveloper || $isLeader || $isAo,
        'can_access_pipeline_kredit' => $isDeveloper || $isLeader || $isAoKredit,
        'can_view_report_prospek' => $isDeveloper || $isLeader || $isAo,
        'can_access_mapping_bulanan' => $isDeveloper || $isAoRemedial,
        'can_access_janji_bayar' => $isDeveloper || $isAoRemedial,
        // Collection PH is visible to branch and regional leaders as well as
        // AO Remedial. CollectionPhController still enforces each leader's
        // office or Korwil scope server-side.
        'can_access_hapus_buku' => $isDeveloper || $isLeader || $isAoRemedial,
        'can_access_rbac_matrix' => visitinRbacIsAdmin($profile),
        'can_access_ph_closing_data' => false,
        'can_access_ph_visits' => $isDeveloper || $isLeader || $isAoRemedial,
        'can_access_ph_report' => $isDeveloper || $isLeader || $isAoRemedial,
        'can_access_ph_mapping_progress' => $isDeveloper || $isLeader || $isHeadOfficeScope || $isKorwilScope,
        'can_delete_ph_mapping' => false,
        'can_export_ph_mapping' => false,
        'can_access_be' => $isDeveloper || $isLeader || $isAoRemedial,
        'can_access_fe' => $isDeveloper || $isLeader || $isAoRemedial,
        'can_access_sc' => $isDeveloper || $isLeader || $isAoKredit,
        'can_access_mapping_existing' => $isDeveloper || $isLeader || $isAoKredit,
        'can_access_nominatif' => $isDeveloper || $isLeader || $isAoKredit || $isAoRemedial,
        'can_access_kelolaan_ao_kredit' => $isDeveloper || $isLeader || $isAoKredit,
        'can_access_monitoring_mapping' => $isDeveloper || $isLeader,
        'can_access_history' => $isDeveloper || $isLeader || $isAo,
        'can_access_ao_performance' => $hasMapping,
        'can_access_profile' => true,
        // Semua pegawai dapat mengajukan prospek, tetapi daftar referral
        // hanya tersedia secara default untuk pengguna workflow Kredit.
        'can_view_credit_referrals' => $isDeveloper || $isCreditAo || $isCreditMarketingHead,
        'can_input_credit_referral' => true,
        'can_assign_credit_referral' => $isDeveloper || $isCreditMarketingHead,
        'can_follow_up_credit_initial' => $isDeveloper || $isCreditAo,
        'can_decide_credit_rac' => $isDeveloper || $isCreditAo,
        'can_view_credit_pipeline' => $isDeveloper || $isCreditAo || $isCreditMarketingHead,
        'can_view_credit_pipeline_recommendations' => $isDeveloper || $isCreditMarketingHead,
        'can_view_credit_agenda' => $isDeveloper || $isCreditAo,
        'can_manage_credit_products' => $isDeveloper || $isCreditMarketingHead,
        'can_follow_up_credit_pipeline' => $isDeveloper || $isCreditAo,
        'can_finalize_credit_pipeline' => $isDeveloper || $isCreditAo,
        'can_upload_credit_pipeline_documents' => $isDeveloper || $isCreditMarketingHead,
    ];
}

function visitinRbacDerivedMenuAccess(array $access): array
{
    $access['can_access_prospek'] = !empty($access['can_input_prospek'])
        || !empty($access['can_view_daftar_prospek'])
        || !empty($access['can_access_pipeline_kredit'])
        || !empty($access['can_view_report_prospek']);
    $access['can_access_mapping'] = !empty($access['can_access_mapping_bulanan'])
        || !empty($access['can_access_mapping_existing'])
        || !empty($access['can_access_nominatif'])
        || !empty($access['can_access_kelolaan_ao_kredit'])
        || !empty($access['can_access_monitoring_mapping']);

    $areaAccess = ['collection' => false, 'credit' => false, 'admin' => false];
    foreach (visitinRbacCatalog() as $menu) {
        $areaKey = (string)($menu['area_key'] ?? '');
        $accessKey = (string)($menu['access_key'] ?? '');
        if (!empty($menu['area_entry']) && isset($areaAccess[$areaKey]) && !empty($access[$accessKey])) {
            $areaAccess[$areaKey] = true;
        }
    }
    $areaAccess['collection'] = $areaAccess['collection'] || !empty($access['can_access_account_handle']);
    $areaAccess['admin'] = $areaAccess['admin'] || !empty($access['can_view_audit_log']);
    $access['can_access_collection_workspace'] = $areaAccess['collection'];
    $access['can_access_credit_workspace'] = $areaAccess['credit'];
    $access['can_access_admin_workspace'] = $areaAccess['admin'];

    return $access;
}

function visitinRbacLegacyAccess(array $row): array
{
    $job = (string)($row['job_position'] ?? '');
    $access = visitinRbacDefaultAccess($job);
    $canAccessProspek = (int)($row['can_access_prospek'] ?? 0) === 1;
    $canAccessMapping = (int)($row['can_access_mapping'] ?? 0) === 1;
    $canAccessNominatif = (int)($row['can_access_nominatif'] ?? 0) === 1;

    $access['can_access_home'] = true;
    $access['can_input_prospek'] = $canAccessProspek && (int)($row['can_input_prospek'] ?? 0) === 1;
    $access['can_view_daftar_prospek'] = $canAccessProspek && !empty($access['can_view_daftar_prospek']);
    $access['can_access_pipeline_kredit'] = $canAccessProspek && !empty($access['can_access_pipeline_kredit']);
    $access['can_view_report_prospek'] = $canAccessProspek && (int)($row['can_view_report_prospek'] ?? 0) === 1;
    $access['can_access_mapping_bulanan'] = $canAccessMapping && !empty($access['can_access_mapping_bulanan']);
    $access['can_access_janji_bayar'] = $canAccessMapping && !empty($access['can_access_janji_bayar']);
    $access['can_access_hapus_buku'] = $canAccessMapping && !empty($access['can_access_hapus_buku']);
    $access['can_access_mapping_existing'] = $canAccessMapping && !empty($access['can_access_mapping_existing']);
    $access['can_access_nominatif'] = $canAccessNominatif;
    $access['can_access_kelolaan_ao_kredit'] = $canAccessNominatif && !empty($access['can_access_kelolaan_ao_kredit']);
    $access['can_access_monitoring_mapping'] = $canAccessMapping && !empty($access['can_access_monitoring_mapping']);
    $access['can_access_history'] = (int)($row['can_access_history'] ?? 0) === 1;
    $access['can_access_ao_performance'] = $canAccessMapping && !empty($access['can_access_ao_performance']);
    $access['can_access_profile'] = (int)($row['can_access_profile'] ?? 0) === 1;

    return visitinRbacDerivedMenuAccess($access);
}

function visitinRbacEnsureSchema(PDO $pdo): void
{
    $tableNames = ['rbac_menu', 'rbac_jabatan_permission', 'rbac_user_permission', 'rbac_permission_global_deny', 'rbac_permission_global_allow', 'rbac_permission_global_action', 'visitin_rbac_migration'];
    $tableParameters = [];
    $tableBindings = [];
    foreach ($tableNames as $index => $tableName) {
        $parameter = ':rbac_table_' . $index;
        $tableParameters[] = $parameter;
        $tableBindings[$parameter] = $tableName;
    }
    $tableCheck = $pdo->prepare(
        'SELECT COUNT(DISTINCT TABLE_NAME) FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (' . implode(', ', $tableParameters) . ')'
    );
    $tableCheck->execute($tableBindings);

    if ((int) $tableCheck->fetchColumn() !== count($tableNames)) {
        $pdo->exec("CREATE TABLE IF NOT EXISTS rbac_menu (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        feature_key VARCHAR(120) NOT NULL,
        feature_label VARCHAR(180) NOT NULL,
        page_slug VARCHAR(120) NULL,
        module_name VARCHAR(100) NOT NULL DEFAULT 'Lainnya',
        sort_order INT NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_rbac_menu_feature (feature_key),
        KEY idx_rbac_menu_page (page_slug),
        KEY idx_rbac_menu_active (is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS rbac_jabatan_permission (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        unit_kerja VARCHAR(150) NOT NULL DEFAULT '',
        job_position VARCHAR(150) NOT NULL,
        group_jabatan VARCHAR(80) NOT NULL DEFAULT '',
        kode_kantor VARCHAR(5) NOT NULL DEFAULT '*',
        menu_id BIGINT UNSIGNED NOT NULL,
        can_view TINYINT(1) NOT NULL DEFAULT 0,
        can_create TINYINT(1) NOT NULL DEFAULT 0,
        can_update TINYINT(1) NOT NULL DEFAULT 0,
        can_delete TINYINT(1) NOT NULL DEFAULT 0,
        can_export TINYINT(1) NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        updated_by VARCHAR(50) NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_rbac_jabatan_menu (unit_kerja, job_position, group_jabatan, kode_kantor, menu_id),
        KEY idx_rbac_jabatan_lookup (unit_kerja, job_position, group_jabatan, kode_kantor, is_active),
        KEY idx_rbac_jabatan_menu (menu_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS rbac_user_permission (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        employee_id VARCHAR(50) NOT NULL,
        menu_id BIGINT UNSIGNED NOT NULL,
        can_view TINYINT(1) NOT NULL DEFAULT 0,
        can_create TINYINT(1) NOT NULL DEFAULT 0,
        can_update TINYINT(1) NOT NULL DEFAULT 0,
        can_delete TINYINT(1) NOT NULL DEFAULT 0,
        can_export TINYINT(1) NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        updated_by VARCHAR(50) NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_rbac_user_menu (employee_id, menu_id),
        KEY idx_rbac_user_lookup (employee_id, is_active),
        KEY idx_rbac_user_menu (menu_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS rbac_permission_global_deny (
        feature_key VARCHAR(120) NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        updated_by VARCHAR(50) NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (feature_key),
        KEY idx_rbac_global_deny_active (is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS rbac_permission_global_allow (
        feature_key VARCHAR(120) NOT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        updated_by VARCHAR(50) NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (feature_key),
        KEY idx_rbac_global_allow_active (is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS rbac_permission_global_action (
        feature_key VARCHAR(120) NOT NULL,
        action_key VARCHAR(30) NOT NULL,
        is_allowed TINYINT(1) NOT NULL DEFAULT 0,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        updated_by VARCHAR(50) NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (feature_key, action_key),
        KEY idx_rbac_global_action_active (is_active)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        $pdo->exec("CREATE TABLE IF NOT EXISTS visitin_rbac_migration (
        migration_key VARCHAR(100) NOT NULL PRIMARY KEY,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    }

    // Keep installations created before delete/export permissions compatible.
    // CREATE TABLE IF NOT EXISTS does not add fields to an existing schema.
    $permissionColumns = $pdo->prepare(
        'SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME = :column_name'
    );
    foreach (['rbac_jabatan_permission', 'rbac_user_permission'] as $tableName) {
        foreach (['can_delete', 'can_export'] as $columnName) {
            $permissionColumns->execute([':table_name' => $tableName, ':column_name' => $columnName]);
            if ((int) $permissionColumns->fetchColumn() === 0) {
                $pdo->exec("ALTER TABLE `{$tableName}` ADD COLUMN `{$columnName}` TINYINT(1) NOT NULL DEFAULT 0 AFTER `can_update`");
            }
        }
    }

    // Bump this key when the static menu catalog changes; syncing it on every
    // API request creates needless writes and serializes otherwise independent reads.
    $catalogVersion = 'visitin_menu_catalog_v13';
    $catalogCheck = $pdo->prepare(
        'SELECT 1 FROM visitin_rbac_migration WHERE migration_key = :migration_key LIMIT 1'
    );
    $catalogCheck->execute([':migration_key' => $catalogVersion]);
    if (!$catalogCheck->fetchColumn()) {
        $pdo->beginTransaction();
        try {
            $claimCatalog = $pdo->prepare(
                'INSERT IGNORE INTO visitin_rbac_migration (migration_key) VALUES (:migration_key)'
            );
            $claimCatalog->execute([':migration_key' => $catalogVersion]);
            if ($claimCatalog->rowCount() === 1) {
                $insertMenu = $pdo->prepare("INSERT INTO rbac_menu
                    (feature_key, feature_label, page_slug, module_name, sort_order, is_active)
                    VALUES (:feature_key, :feature_label, :page_slug, :module_name, :sort_order, 1)
                    ON DUPLICATE KEY UPDATE feature_label = VALUES(feature_label), page_slug = VALUES(page_slug),
                        module_name = VALUES(module_name), sort_order = VALUES(sort_order), is_active = 1");
                $pdo->exec("UPDATE rbac_menu SET is_active = 0 WHERE feature_key LIKE 'visitin:%'");
                $retiredAreaKeys = "'visitin:workspace:collection', 'visitin:workspace:credit'";
                $pdo->exec("UPDATE rbac_jabatan_permission jp
                    INNER JOIN rbac_menu m ON m.id = jp.menu_id
                    SET jp.is_active = 0
                    WHERE m.feature_key IN ({$retiredAreaKeys})");
                $pdo->exec("UPDATE rbac_user_permission up
                    INNER JOIN rbac_menu m ON m.id = up.menu_id
                    SET up.is_active = 0
                    WHERE m.feature_key IN ({$retiredAreaKeys})");
                $pdo->exec("UPDATE rbac_permission_global_deny SET is_active = 0 WHERE feature_key IN ({$retiredAreaKeys})");
                $pdo->exec("UPDATE rbac_permission_global_allow SET is_active = 0 WHERE feature_key IN ({$retiredAreaKeys})");
                foreach (visitinRbacCatalog() as $menu) {
                    $insertMenu->execute([
                        'feature_key' => $menu['feature_key'],
                        'feature_label' => $menu['feature_label'],
                        'page_slug' => $menu['page_slug'],
                        'module_name' => $menu['module_name'],
                        'sort_order' => $menu['sort_order'],
                    ]);
                }
            }
            $pdo->commit();
        } catch (Throwable $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $error;
        }
    }

    visitinRbacMigrateLegacyMenuAccess($pdo);
    visitinRbacMigratePhReportPermissions($pdo);
    visitinRbacMigratePhClosingDataAccess($pdo);
}

function visitinRbacMigratePhClosingDataAccess(PDO $pdo): void
{
    $migrationKey = 'ph_closing_data_user_102119_v1';
    $check = $pdo->prepare('SELECT 1 FROM visitin_rbac_migration WHERE migration_key = :migration_key LIMIT 1');
    $check->execute(['migration_key' => $migrationKey]);
    if ($check->fetchColumn()) return;

    $pdo->beginTransaction();
    try {
        $claim = $pdo->prepare('INSERT IGNORE INTO visitin_rbac_migration (migration_key) VALUES (:migration_key)');
        $claim->execute(['migration_key' => $migrationKey]);
        if ($claim->rowCount() === 1) {
            $menuId = $pdo->prepare('SELECT id FROM rbac_menu WHERE feature_key = :feature_key AND is_active = 1 LIMIT 1');
            $menuId->execute(['feature_key' => 'visitin:page:ph_closing_data']);
            $id = $menuId->fetchColumn();
            if ($id !== false) {
                $grant = $pdo->prepare('INSERT IGNORE INTO rbac_user_permission
                    (employee_id, menu_id, can_view, can_create, can_update, can_delete, can_export, is_active, updated_by)
                    VALUES (:employee_id, :menu_id, 1, 0, 0, 0, 0, 1, :updated_by)
                    ON DUPLICATE KEY UPDATE can_view = 1, is_active = 1, updated_by = VALUES(updated_by)');
                $grant->execute([
                    'employee_id' => '102-119',
                    'menu_id' => (int)$id,
                    'updated_by' => 'system:rbac-initial-access',
                ]);
            }
        }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

function visitinRbacMigratePhReportPermissions(PDO $pdo): void
{
    $migrationKey = 'ph_report_permissions_v1';
    $check = $pdo->prepare('SELECT 1 FROM visitin_rbac_migration WHERE migration_key = :migration_key LIMIT 1');
    $check->execute(['migration_key' => $migrationKey]);
    if ($check->fetchColumn()) return;

    $pdo->beginTransaction();
    try {
        $claim = $pdo->prepare('INSERT IGNORE INTO visitin_rbac_migration (migration_key) VALUES (:migration_key)');
        $claim->execute(['migration_key' => $migrationKey]);
        if ($claim->rowCount() === 1) {
            $menuIds = $pdo->prepare('SELECT id FROM rbac_menu WHERE feature_key = :feature_key LIMIT 1');
            $menuIds->execute(['feature_key' => 'visitin:page:ph_visits']);
            $visitsMenuId = $menuIds->fetchColumn();
            $menuIds->execute(['feature_key' => 'visitin:page:ph_report']);
            $reportMenuId = $menuIds->fetchColumn();
            if ($visitsMenuId !== false && $reportMenuId !== false) {
                $copyRolePermissions = $pdo->prepare('INSERT IGNORE INTO rbac_jabatan_permission
                    (unit_kerja, job_position, group_jabatan, kode_kantor, menu_id, can_view, can_create, can_update, can_delete, can_export, is_active, updated_by)
                    SELECT source.unit_kerja, source.job_position, source.group_jabatan, source.kode_kantor, :report_menu_id,
                        source.can_view, 0, 0, 0, 0, source.is_active, source.updated_by
                    FROM rbac_jabatan_permission source WHERE source.menu_id = :visits_menu_id');
                $copyRolePermissions->execute(['report_menu_id' => $reportMenuId, 'visits_menu_id' => $visitsMenuId]);

                $copyUserPermissions = $pdo->prepare('INSERT IGNORE INTO rbac_user_permission
                    (employee_id, menu_id, can_view, can_create, can_update, can_delete, can_export, is_active, updated_by)
                    SELECT source.employee_id, :report_menu_id, source.can_view, 0, 0, 0, 0, source.is_active, source.updated_by
                    FROM rbac_user_permission source WHERE source.menu_id = :visits_menu_id');
                $copyUserPermissions->execute(['report_menu_id' => $reportMenuId, 'visits_menu_id' => $visitsMenuId]);
            }
        }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

function visitinRbacMigrateLegacyMenuAccess(PDO $pdo): void
{
    $migrationKey = 'legacy_menu_access_by_jabatan_v1';
    $check = $pdo->prepare('SELECT 1 FROM visitin_rbac_migration WHERE migration_key = :migration_key LIMIT 1');
    $check->execute(['migration_key' => $migrationKey]);
    if ($check->fetchColumn()) {
        return;
    }

    if (!$pdo->query("SHOW TABLES LIKE 'menu_access_by_jabatan'")->fetchColumn()) {
        return;
    }

    $pdo->beginTransaction();
    try {
        $claimMigration = $pdo->prepare(
            'INSERT IGNORE INTO visitin_rbac_migration (migration_key) VALUES (:migration_key)'
        );
        $claimMigration->execute([':migration_key' => $migrationKey]);
        if ($claimMigration->rowCount() !== 1) {
            $pdo->commit();
            return;
        }

        $rows = $pdo->query("SELECT job_position, can_access_prospek, can_input_prospek,
                can_delegate_prospek, can_view_report_prospek, can_access_mapping,
                can_access_nominatif, can_access_history, can_access_profile
            FROM menu_access_by_jabatan
            WHERE kode_kantor IN ('all', '*') AND TRIM(job_position) <> ''
            ORDER BY job_position")->fetchAll(PDO::FETCH_ASSOC);
        $insertPermission = $pdo->prepare("INSERT IGNORE INTO rbac_jabatan_permission
            (unit_kerja, job_position, group_jabatan, kode_kantor, menu_id, can_view, is_active)
            VALUES ('', :job_position, '', '*', :menu_id, :can_view, 1)");
        $menuId = $pdo->prepare('SELECT id FROM rbac_menu WHERE feature_key = :feature_key LIMIT 1');

        foreach ($rows as $row) {
            $access = visitinRbacLegacyAccess($row);
            foreach (visitinRbacCatalog() as $menu) {
                $menuId->execute(['feature_key' => $menu['feature_key']]);
                $id = $menuId->fetchColumn();
                if ($id === false) {
                    continue;
                }
                $insertPermission->execute([
                    'job_position' => trim((string)$row['job_position']),
                    'menu_id' => (int)$id,
                    'can_view' => !empty($access[$menu['access_key']]) ? 1 : 0,
                ]);
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

function visitinRbacReadScopeAccess(PDO $pdo, string $unitKerja, string $jobPosition): ?array
{
    $unitKerja = trim($unitKerja);
    $jobPosition = trim($jobPosition);
    if (($unitKerja === '') === ($jobPosition === '')) {
        return null;
    }

    $stmt = $pdo->prepare("SELECT m.feature_key, jp.can_view, jp.can_delete, jp.can_export
        FROM rbac_jabatan_permission jp
        INNER JOIN rbac_menu m ON m.id = jp.menu_id
        WHERE jp.unit_kerja = :unit_kerja AND jp.job_position = :job_position
          AND jp.group_jabatan = '' AND jp.kode_kantor = '*'
          AND jp.is_active = 1 AND m.is_active = 1
          AND m.feature_key LIKE 'visitin:%'");
    $stmt->execute(['unit_kerja' => $unitKerja, 'job_position' => $jobPosition]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) {
        return null;
    }

    $accessByFeature = [];
    foreach (visitinRbacCatalog() as $menu) {
        $accessByFeature[$menu['feature_key']] = $menu['access_key'];
    }
    $access = [];
    foreach ($rows as $row) {
        $key = $accessByFeature[$row['feature_key']] ?? null;
        if ($key !== null) {
            $access[$key] = (int)$row['can_view'] === 1;
            if ($row['feature_key'] === 'visitin:page:ph_mapping_progress') {
                $access['can_delete_ph_mapping'] = (int)($row['can_delete'] ?? 0) === 1;
                $access['can_export_ph_mapping'] = (int)($row['can_export'] ?? 0) === 1;
            }
        }
    }
    return $access;
}

function visitinRbacReadUserAccess(PDO $pdo, string $employeeId): ?array
{
    $employeeId = trim($employeeId);
    if ($employeeId === '') {
        return null;
    }

    $stmt = $pdo->prepare("SELECT m.feature_key, up.can_view, up.can_delete, up.can_export
        FROM rbac_user_permission up
        INNER JOIN rbac_menu m ON m.id = up.menu_id
        WHERE up.employee_id = :employee_id AND up.is_active = 1 AND m.is_active = 1
          AND m.feature_key LIKE 'visitin:%'");
    $stmt->execute(['employee_id' => $employeeId]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) {
        return null;
    }

    $accessByFeature = [];
    foreach (visitinRbacCatalog() as $menu) {
        $accessByFeature[$menu['feature_key']] = $menu['access_key'];
    }
    $access = [];
    foreach ($rows as $row) {
        $key = $accessByFeature[$row['feature_key']] ?? null;
        if ($key !== null) {
            $access[$key] = (int)$row['can_view'] === 1;
            if ($row['feature_key'] === 'visitin:page:ph_mapping_progress') {
                $access['can_delete_ph_mapping'] = (int)($row['can_delete'] ?? 0) === 1;
                $access['can_export_ph_mapping'] = (int)($row['can_export'] ?? 0) === 1;
            }
        }
    }
    return $access;
}

function visitinRbacGloballyDeniedFeatures(PDO $pdo): array
{
    $stmt = $pdo->query('SELECT feature_key FROM rbac_permission_global_deny WHERE is_active = 1');
    return array_values(array_unique(array_map('strval', $stmt->fetchAll(PDO::FETCH_COLUMN))));
}

function visitinRbacGloballyAllowedFeatures(PDO $pdo): array
{
    $stmt = $pdo->query('SELECT feature_key FROM rbac_permission_global_allow WHERE is_active = 1');
    return array_values(array_unique(array_map('strval', $stmt->fetchAll(PDO::FETCH_COLUMN))));
}

function visitinRbacAccessKeyGloballyDenied(PDO $pdo, string $accessKey): bool
{
    foreach (visitinRbacCatalog() as $menu) {
        if ($menu['access_key'] === $accessKey) {
            return in_array($menu['feature_key'], visitinRbacGloballyDeniedFeatures($pdo), true);
        }
    }
    return false;
}

function visitinRbacApplyGlobalPermissionDenies(PDO $pdo, array $access): array
{
    $deniedFeatures = array_fill_keys(visitinRbacGloballyDeniedFeatures($pdo), true);
    foreach (visitinRbacCatalog() as $menu) {
        if (isset($deniedFeatures[$menu['feature_key']])) $access[$menu['access_key']] = false;
    }
    $allowedFeatures = array_fill_keys(visitinRbacGloballyAllowedFeatures($pdo), true);
    foreach (visitinRbacCatalog() as $menu) {
        if (isset($allowedFeatures[$menu['feature_key']])) $access[$menu['access_key']] = true;
    }
    try {
        $stmt = $pdo->query("SELECT feature_key, action_key, is_allowed FROM rbac_permission_global_action WHERE is_active = 1");
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            if ($row['feature_key'] !== 'visitin:page:ph_mapping_progress') continue;
            if ($row['action_key'] === 'can_delete') $access['can_delete_ph_mapping'] = (int)$row['is_allowed'] === 1;
            if ($row['action_key'] === 'can_export') $access['can_export_ph_mapping'] = (int)$row['is_allowed'] === 1;
        }
    } catch (Throwable $error) {
        // Older installations may not have the global action table yet.
    }
    return $access;
}

function visitinRbacAllBranchScopeUnit(): string
{
    return '__visitin_all_branches__';
}

function visitinRbacIsBranchOfficeProfile(array $profile): bool
{
    $officeCode = trim((string)($profile['kode_kantor'] ?? $profile['kode'] ?? $profile['office_code'] ?? ''));
    if ($officeCode === '' || $officeCode === '000') {
        return false;
    }

    $branchName = function_exists('mb_strtolower')
        ? mb_strtolower(trim((string)($profile['branch_name'] ?? $profile['branch'] ?? '')), 'UTF-8')
        : strtolower(trim((string)($profile['branch_name'] ?? $profile['branch'] ?? '')));
    return !str_contains($branchName, 'wilayah');
}

function visitinRbacMenuAccess(PDO $pdo, string $jobPosition, string $unitKerja = '', string $employeeId = '', array $profile = []): array
{
    visitinRbacEnsureSchema($pdo);
    $jobPosition = trim($jobPosition);
    $profile += ['unit_kerja' => $unitKerja];
    $access = visitinRbacDefaultAccess($jobPosition, $profile);

    // Nilai diterapkan dari baseline Global ke scope yang semakin spesifik.
    // Reset massal menonaktifkan baseline; Divisi/Jabatan/Pegawai tetap bisa override.
    $access = visitinRbacApplyGlobalPermissionDenies($pdo, $access);
    if (trim($unitKerja) !== '') {
        $access = array_merge($access, visitinRbacReadScopeAccess($pdo, $unitKerja, '') ?? []);
    }
    if (visitinRbacIsBranchOfficeProfile($profile)) {
        $access = array_merge($access, visitinRbacReadScopeAccess($pdo, visitinRbacAllBranchScopeUnit(), '') ?? []);
    }
    if ($jobPosition !== '') {
        $access = array_merge($access, visitinRbacReadScopeAccess($pdo, '', $jobPosition) ?? []);
    }
    $access = array_merge($access, visitinRbacReadUserAccess($pdo, $employeeId) ?? []);

    return visitinRbacDerivedMenuAccess($access);
}


<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/rbac_menu.php';
require_once __DIR__ . '/../helpers/response.php';
require_once __DIR__ . '/../helpers/audit_log.php';

class RbacController
{
    private PDO $pdo;
    private array $actor;

    public function __construct(PDO $pdo, array $actor)
    {
        $this->pdo = $pdo;
        $this->actor = $actor;
    }

    private function requireMatrixAccess(): void
    {
        if (empty($this->actor['employee_id']) && empty($this->actor['id_peg'])) {
            sendResponse(401, 'Sesi pengguna tidak valid. Silakan login kembali.');
        }
        $employeeId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
        $access = visitinRbacMenuAccess(
            $this->pdo,
            (string)($this->actor['job_position'] ?? ''),
            (string)($this->actor['unit_kerja'] ?? ''),
            $employeeId,
            $this->actor
        );
        if (empty($access['can_access_rbac_matrix'])) {
            sendResponse(403, 'Akun ini belum memiliki akses Matrix Akses Menu.');
        }
    }

    private function selectedValue(array $input, string $key, string $label, int $maxLength = 150): string
    {
        $value = trim((string)($input[$key] ?? ''));
        if ($value === '' || strlen($value) > $maxLength || preg_match('/[\x00-\x1F\x7F]/', $value)) {
            sendResponse(422, $label . ' belum dipilih atau formatnya tidak valid.');
        }
        return $value;
    }

    private function featureKeys(array $input): array
    {
        if (!is_array($input['feature_keys'] ?? [])) {
            sendResponse(422, 'Daftar akses menu tidak valid.');
        }
        return array_fill_keys(array_intersect(
            array_values(array_unique(array_map('strval', $input['feature_keys'] ?? []))),
            array_column(visitinRbacCatalog(), 'feature_key')
        ), true);
    }

    private function permissionList(array $access): array
    {
        $permissions = [];
        foreach (visitinRbacCatalog() as $menu) {
            $permission = [
                'feature_key' => $menu['feature_key'],
                'can_view' => !empty($access[$menu['access_key']]),
            ];
            if ($menu['feature_key'] === 'visitin:page:ph_mapping_progress') {
                $permission['can_delete'] = !empty($access['can_delete_ph_mapping']);
                $permission['can_export'] = !empty($access['can_export_ph_mapping']);
            }
            $permissions[] = $permission;
        }
        return $permissions;
    }

    private function effectivePermissionCounts(array $users): array
    {
        $catalog = visitinRbacCatalog();
        $counts = array_fill_keys(array_column($catalog, 'feature_key'), 0);
        if (!$users) return $counts;

        $accessKeysByFeature = [];
        foreach ($catalog as $menu) $accessKeysByFeature[$menu['feature_key']] = $menu['access_key'];

        // Load shared rules once. Calling visitinRbacMenuAccess for every
        // employee repeats schema checks and the same global/scope queries.
        $globalDenied = array_fill_keys(visitinRbacGloballyDeniedFeatures($this->pdo), true);
        $globalAllowed = array_fill_keys(visitinRbacGloballyAllowedFeatures($this->pdo), true);
        $scopeAccess = ['unit' => [], 'job' => []];
        $normalizeScope = static function (string $value): string {
            $value = trim($value);
            return function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
        };
        $scopeStmt = $this->pdo->query("SELECT jp.unit_kerja, jp.job_position, m.feature_key,
                jp.can_view, jp.can_delete, jp.can_export
            FROM rbac_jabatan_permission jp
            INNER JOIN rbac_menu m ON m.id = jp.menu_id
            WHERE jp.is_active = 1 AND m.is_active = 1
              AND jp.group_jabatan = '' AND jp.kode_kantor = '*'
              AND m.feature_key LIKE 'visitin:%'
              AND ((jp.unit_kerja <> '' AND jp.job_position = '')
                OR (jp.unit_kerja = '' AND jp.job_position <> ''))");
        foreach ($scopeStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $feature = (string)$row['feature_key'];
            $accessKey = $accessKeysByFeature[$feature] ?? null;
            if ($accessKey === null) continue;

            $access = [$accessKey => (int)$row['can_view'] === 1];
            if ($feature === 'visitin:page:ph_mapping_progress') {
                $access['can_delete_ph_mapping'] = (int)($row['can_delete'] ?? 0) === 1;
                $access['can_export_ph_mapping'] = (int)($row['can_export'] ?? 0) === 1;
            }
            $unitKey = $normalizeScope((string)$row['unit_kerja']);
            $jobKey = $normalizeScope((string)$row['job_position']);
            if ($unitKey !== '') {
                $scopeAccess['unit'][$unitKey] = array_merge(
                    $scopeAccess['unit'][$unitKey] ?? [],
                    $access
                );
            } else {
                $scopeAccess['job'][$jobKey] = array_merge(
                    $scopeAccess['job'][$jobKey] ?? [],
                    $access
                );
            }
        }

        $userOverrides = [];
        $stmt = $this->pdo->query("SELECT up.employee_id, m.feature_key, up.can_view
            FROM rbac_user_permission up
            INNER JOIN rbac_menu m ON m.id = up.menu_id
            WHERE up.is_active = 1 AND m.is_active = 1 AND m.feature_key LIKE 'visitin:%'");
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $feature = (string)$row['feature_key'];
            $accessKey = $accessKeysByFeature[$feature] ?? null;
            if ($accessKey !== null) $userOverrides[(string)$row['employee_id']][$accessKey] = (int)$row['can_view'] === 1;
        }

        $applyGlobalRules = static function (array $access) use ($catalog, $globalDenied, $globalAllowed): array {
            foreach ($catalog as $menu) {
                $feature = $menu['feature_key'];
                $key = $menu['access_key'];
                if (isset($globalDenied[$feature])) $access[$key] = false;
            }
            foreach ($catalog as $menu) {
                $feature = $menu['feature_key'];
                $key = $menu['access_key'];
                if (isset($globalAllowed[$feature])) $access[$key] = true;
            }
            return $access;
        };

        $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
        $allBranchScopeKey = $normalizeScope(visitinRbacAllBranchScopeUnit());
        foreach ($users as $user) {
            $employeeId = trim((string)($user['employee_id'] ?? ''));
            if ($employeeId === '') continue;
            $jobPosition = trim((string)($user['job_position'] ?? ''));
            $unitKerja = trim((string)($user['unit_kerja'] ?? ''));
            $jobKey = $normalizeScope($jobPosition);
            $unitKey = $normalizeScope($unitKerja);
            $access = $applyGlobalRules(visitinRbacDefaultAccess($jobPosition, $user));
            if ($unitKey !== '' && isset($scopeAccess['unit'][$unitKey])) {
                $access = array_merge($access, $scopeAccess['unit'][$unitKey]);
            }
            if (visitinRbacIsBranchOfficeProfile($user) && isset($scopeAccess['unit'][$allBranchScopeKey])) {
                $access = array_merge($access, $scopeAccess['unit'][$allBranchScopeKey]);
            }
            if ($jobKey !== '' && isset($scopeAccess['job'][$jobKey])) {
                $access = array_merge($access, $scopeAccess['job'][$jobKey]);
            }

            $override = $userOverrides[$employeeId] ?? [];
            if ($employeeId === $actorId && visitinRbacIsAdmin($this->actor) && !$override) {
                $access = visitinRbacGrantAllMenuAccess($access);
                $access = $applyGlobalRules($access);
                if ($unitKey !== '' && isset($scopeAccess['unit'][$unitKey])) {
                    $access = array_merge($access, $scopeAccess['unit'][$unitKey]);
                }
                if (visitinRbacIsBranchOfficeProfile($user) && isset($scopeAccess['unit'][$allBranchScopeKey])) {
                    $access = array_merge($access, $scopeAccess['unit'][$allBranchScopeKey]);
                }
                if ($jobKey !== '' && isset($scopeAccess['job'][$jobKey])) {
                    $access = array_merge($access, $scopeAccess['job'][$jobKey]);
                }
            }
            $access = visitinRbacDerivedMenuAccess(array_merge($access, $override));
            foreach ($catalog as $menu) {
                if (!empty($access[$menu['access_key']])) $counts[$menu['feature_key']]++;
            }
        }
        return $counts;
    }

    private function mappingActionPermissions(array $input): array
    {
        $all = $input['action_permissions'] ?? [];
        if (!is_array($all)) {
            sendResponse(422, 'Hak akses aksi tidak valid.');
        }
        $selected = $all['visitin:page:ph_mapping_progress'] ?? [];
        if (!is_array($selected)) {
            sendResponse(422, 'Hak aksi Progres Mapping PH tidak valid.');
        }

        $permissions = [];
        foreach (['can_delete', 'can_export'] as $key) {
            $value = $selected[$key] ?? false;
            if (!in_array($value, [true, false, 1, 0, '1', '0'], true)) {
                sendResponse(422, 'Hak aksi Progres Mapping PH tidak valid.');
            }
            $permissions[$key] = in_array($value, [true, 1, '1'], true) ? 1 : 0;
        }
        return $permissions;
    }

    private function globalMappingActionPermissions(array $input): array
    {
        $selected = $input['global_action_permissions'] ?? [];
        if (!is_array($selected)) sendResponse(422, 'Hak akses global aksi tidak valid.');
        $actions = $selected['visitin:page:ph_mapping_progress'] ?? [];
        if (!is_array($actions)) sendResponse(422, 'Hak akses global mapping tidak valid.');
        $permissions = [];
        foreach (['can_delete', 'can_export'] as $key) {
            if (!array_key_exists($key, $actions)) continue;
            $value = $actions[$key];
            if ($value === null) {
                $permissions[$key] = null;
                continue;
            }
            if (!in_array($value, [true, false, 1, 0, '1', '0'], true)) sendResponse(422, 'Hak akses global mapping tidak valid.');
            $permissions[$key] = in_array($value, [true, 1, '1'], true) ? 1 : 0;
        }
        return $permissions;
    }

    private function globalMappingActionState(): array
    {
        $state = ['can_delete' => null, 'can_export' => null];
        $stmt = $this->pdo->query("SELECT action_key, is_allowed FROM rbac_permission_global_action WHERE feature_key = 'visitin:page:ph_mapping_progress' AND is_active = 1");
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            if (array_key_exists((string)$row['action_key'], $state)) $state[$row['action_key']] = (int)$row['is_allowed'] === 1;
        }
        return $state;
    }

    private function findEmployee(string $employeeId): ?array
    {
        try {
            $simpeg = Database::getSimpeg();
            $stmt = $simpeg->prepare("SELECT
                    j.id_peg AS employee_id,
                    COALESCE(p.nama, '') AS full_name,
                    COALESCE(k.kode_cabang, '') AS kode_kantor,
                    COALESCE(mj.nama_jabatan, '') AS job_position,
                    COALESCE(mj.group_jabatan, '') AS group_jabatan,
                    COALESCE(mj.nama_unit_kerja, '') AS unit_kerja,
                    COALESCE(k.nama_kantor, '') AS branch_name
                FROM tb_jabatan j
                INNER JOIN tb_pegawai p ON j.id_peg = p.id_peg
                INNER JOIN tb_master_jabatan mj
                    ON CAST(j.kode_jabatan AS CHAR) = CAST(mj.kode_jabatan AS CHAR)
                LEFT JOIN tb_kantor k ON j.unit_kerja = k.kode_kantor_detail
                WHERE j.status_jab = 'Aktif' AND p.status_aktif = '1'
                  AND j.id_peg = :employee_id
                ORDER BY j.tmt_jabatan DESC, j.id_jab DESC
                LIMIT 1");
            $stmt->execute(['employee_id' => $employeeId]);
            $employee = $stmt->fetch(PDO::FETCH_ASSOC);
            return $employee ?: null;
        } catch (Throwable $e) {
            error_log('Visitin RBAC employee lookup: ' . $e->getMessage());
            return null;
        }
    }

    public function bootstrap(): void
    {
        $this->requireMatrixAccess();
        $jobs = [];
        $divisions = [];
        $users = [];

        try {
            $simpeg = Database::getSimpeg();
            $users = $simpeg->query("SELECT DISTINCT
                    j.id_peg AS employee_id,
                    p.nama AS full_name,
                    COALESCE(mj.nama_jabatan, '') AS job_position,
                    COALESCE(mj.group_jabatan, '') AS group_jabatan,
                    COALESCE(mj.nama_unit_kerja, '') AS unit_kerja,
                    COALESCE(k.nama_kantor, '') AS branch_name
                FROM tb_jabatan j
                INNER JOIN tb_pegawai p ON j.id_peg = p.id_peg
                INNER JOIN tb_master_jabatan mj
                    ON CAST(j.kode_jabatan AS CHAR) = CAST(mj.kode_jabatan AS CHAR)
                LEFT JOIN tb_kantor k ON j.unit_kerja = k.kode_kantor_detail
                WHERE j.status_jab = 'Aktif' AND p.status_aktif = '1'
                  AND j.id_peg IS NOT NULL AND TRIM(j.id_peg) <> ''
                ORDER BY full_name, employee_id")->fetchAll(PDO::FETCH_ASSOC);

            $jobs = array_values(array_unique(array_filter(array_map(
                'trim',
                array_column($users, 'job_position')
            ))));
            $divisions = array_values(array_unique(array_filter(array_map(
                'trim',
                array_column($users, 'unit_kerja')
            ))));
        } catch (Throwable $e) {
            error_log('Visitin RBAC SIMPEG bootstrap fallback: ' . $e->getMessage());
        }

        $savedJobs = $this->pdo->query("SELECT DISTINCT jp.job_position
            FROM rbac_jabatan_permission jp
            INNER JOIN rbac_menu m ON m.id = jp.menu_id
            WHERE jp.unit_kerja = '' AND jp.group_jabatan = '' AND jp.kode_kantor = '*'
              AND m.feature_key LIKE 'visitin:%' AND TRIM(jp.job_position) <> ''
            ORDER BY jp.job_position")->fetchAll(PDO::FETCH_COLUMN);
        $jobs = array_values(array_unique(array_filter(array_map('trim', array_merge($jobs, $savedJobs)))));
        usort($jobs, static fn(string $left, string $right): int => strnatcasecmp($left, $right));

        $savedDivisions = $this->pdo->query("SELECT DISTINCT jp.unit_kerja
            FROM rbac_jabatan_permission jp
            INNER JOIN rbac_menu m ON m.id = jp.menu_id
            WHERE jp.unit_kerja <> '' AND jp.job_position = '' AND jp.group_jabatan = ''
              AND jp.kode_kantor = '*' AND m.feature_key LIKE 'visitin:%'
            ORDER BY jp.unit_kerja")->fetchAll(PDO::FETCH_COLUMN);
        $divisions = array_values(array_unique(array_filter(array_map('trim', array_merge(
            $divisions,
            $savedDivisions,
            [visitinRbacAllBranchScopeUnit()]
        )))));
        $allBranchScopeUnit = visitinRbacAllBranchScopeUnit();
        usort($divisions, static function (string $left, string $right) use ($allBranchScopeUnit): int {
            if ($left === $allBranchScopeUnit) return 1;
            if ($right === $allBranchScopeUnit) return -1;
            return strnatcasecmp($left, $right);
        });

        $usersById = [];
        foreach ($users as $user) {
            $id = trim((string)($user['employee_id'] ?? ''));
            if ($id !== '') {
                $usersById[$id] = $user;
            }
        }
        $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
        if ($actorId !== '' && isset($usersById[$actorId])) {
            $usersById[$actorId]['role'] = $this->actor['role'] ?? '';
            $usersById[$actorId]['permissions'] = is_array($this->actor['permissions'] ?? null) ? $this->actor['permissions'] : [];
        }
        if ($actorId !== '' && !isset($usersById[$actorId])) {
            $usersById[$actorId] = [
                'employee_id' => $actorId,
                'full_name' => (string)($this->actor['full_name'] ?? ''),
                'kode_kantor' => (string)($this->actor['kode_kantor'] ?? $this->actor['kode'] ?? ''),
                'job_position' => (string)($this->actor['job_position'] ?? ''),
                'group_jabatan' => (string)($this->actor['group_jabatan'] ?? ''),
                'unit_kerja' => (string)($this->actor['unit_kerja'] ?? ''),
                'branch_name' => (string)($this->actor['branch'] ?? ''),
            ];
        }
        $users = array_values($usersById);

        $menus = array_map(static function (array $menu): array {
            return [
                'feature_key' => $menu['feature_key'],
                'feature_label' => $menu['feature_label'],
                'module_name' => $menu['module_name'],
                'sort_order' => $menu['sort_order'],
            ];
        }, visitinRbacCatalog());
        $permissionCounts = $this->effectivePermissionCounts($users);

        sendResponse(200, 'Matrix akses menu berhasil dimuat.', [
            'menus' => $menus,
            'jobs' => $jobs,
            'divisions' => $divisions,
            'users' => $users,
            'permission_counts' => $permissionCounts,
        ]);
    }

    public function matrix(array $input): void
    {
        $this->requireMatrixAccess();
        $scope = strtolower(trim((string)($input['scope'] ?? 'role')));
        $source = 'default';

        if ($scope === 'global') {
            $access = array_fill_keys(array_column(visitinRbacCatalog(), 'access_key'), false);
            sendResponse(200, 'Pengaturan global berhasil dimuat.', [
                'permissions' => $this->permissionList($access),
                'source' => 'global',
                'global_denied_feature_keys' => visitinRbacGloballyDeniedFeatures($this->pdo),
                'global_allowed_feature_keys' => visitinRbacGloballyAllowedFeatures($this->pdo),
                'global_mapping_actions' => $this->globalMappingActionState(),
            ]);
        }

        if ($scope === 'user' || $scope === 'pegawai') {
            $employeeId = $this->selectedValue($input, 'employee_id', 'Pegawai', 50);
            $employee = $this->findEmployee($employeeId);
            $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
            if ($employeeId === $actorId && $employee) {
                $employee['role'] = $this->actor['role'] ?? '';
                $employee['permissions'] = is_array($this->actor['permissions'] ?? null) ? $this->actor['permissions'] : [];
            }
            if (!$employee && $employeeId === $actorId) {
                $employee = $this->actor;
            }
            if (!$employee) {
                sendResponse(404, 'Data pegawai aktif tidak ditemukan.');
            }
            $access = visitinRbacMenuAccess(
                $this->pdo,
                (string)($employee['job_position'] ?? ''),
                (string)($employee['unit_kerja'] ?? ''),
                $employeeId,
                $employee
            );
            $userOverride = visitinRbacReadUserAccess($this->pdo, $employeeId);
            $source = $userOverride === null ? 'effective' : 'override';
            $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
            if ($source === 'effective' && $employeeId === $actorId && visitinRbacIsAdmin($this->actor)) {
                $access = visitinRbacGrantAllMenuAccess($access);
                $access = visitinRbacApplyGlobalPermissionDenies($this->pdo, $access);
                if (trim((string)($employee['unit_kerja'] ?? '')) !== '') {
                    $access = array_merge($access, visitinRbacReadScopeAccess($this->pdo, (string)$employee['unit_kerja'], '') ?? []);
                }
                if (visitinRbacIsBranchOfficeProfile($employee)) {
                    $access = array_merge($access, visitinRbacReadScopeAccess($this->pdo, visitinRbacAllBranchScopeUnit(), '') ?? []);
                }
                if (trim((string)($employee['job_position'] ?? '')) !== '') {
                    $access = array_merge($access, visitinRbacReadScopeAccess($this->pdo, '', (string)$employee['job_position']) ?? []);
                }
            }
            sendResponse(200, 'Akses efektif pegawai berhasil dimuat.', [
                'employee_id' => $employeeId,
                'permissions' => $this->permissionList($access),
                'source' => $source,
                'global_denied_feature_keys' => visitinRbacGloballyDeniedFeatures($this->pdo),
                'global_allowed_feature_keys' => visitinRbacGloballyAllowedFeatures($this->pdo),
                'global_mapping_actions' => $this->globalMappingActionState(),
            ]);
        }

        if ($scope === 'division' || $scope === 'divisi') {
            $unit = $this->selectedValue($input, 'unit_kerja', 'Divisi');
            $access = array_fill_keys(array_column(visitinRbacCatalog(), 'access_key'), false);
            $access = visitinRbacApplyGlobalPermissionDenies($this->pdo, $access);
            $scopeAccess = visitinRbacReadScopeAccess($this->pdo, $unit, '') ?? [];
            $access = array_merge($access, $scopeAccess);
            $source = $scopeAccess ? 'divisi' : 'empty';
            sendResponse(200, 'Matrix divisi berhasil dimuat.', [
                'unit_kerja' => $unit,
                'permissions' => $this->permissionList($access),
                'source' => $source,
                'global_denied_feature_keys' => visitinRbacGloballyDeniedFeatures($this->pdo),
                'global_allowed_feature_keys' => visitinRbacGloballyAllowedFeatures($this->pdo),
                'global_mapping_actions' => $this->globalMappingActionState(),
            ]);
        }

        $job = $this->selectedValue($input, 'job_position', 'Jabatan');
        $access = visitinRbacDefaultAccess($job);
        $access = visitinRbacApplyGlobalPermissionDenies($this->pdo, $access);
        $scopeAccess = visitinRbacReadScopeAccess($this->pdo, '', $job);
        if ($scopeAccess !== null) {
            $access = array_merge($access, $scopeAccess);
            $source = 'jabatan';
        }
        sendResponse(200, 'Hak akses jabatan berhasil dimuat.', [
            'job_position' => $job,
            'permissions' => $this->permissionList($access),
            'source' => $source,
            'global_denied_feature_keys' => visitinRbacGloballyDeniedFeatures($this->pdo),
            'global_allowed_feature_keys' => visitinRbacGloballyAllowedFeatures($this->pdo),
            'global_mapping_actions' => $this->globalMappingActionState(),
        ]);
    }

    private function saveScopedMatrix(string $unit, string $job, array $selected, array $mappingActions): void
    {
        if ($unit !== '') {
            $delete = $this->pdo->prepare("DELETE FROM rbac_jabatan_permission
                WHERE unit_kerja = :unit_kerja AND job_position = ''
                  AND group_jabatan = '' AND kode_kantor = '*'
                  AND menu_id IN (SELECT id FROM rbac_menu WHERE feature_key LIKE 'visitin:%')");
            $delete->execute(['unit_kerja' => $unit]);
        } else {
            $delete = $this->pdo->prepare("DELETE FROM rbac_jabatan_permission
                WHERE unit_kerja = '' AND job_position = :job_position
                  AND group_jabatan = '' AND kode_kantor = '*'
                  AND menu_id IN (SELECT id FROM rbac_menu WHERE feature_key LIKE 'visitin:%')");
            $delete->execute(['job_position' => $job]);
        }

        $insert = $this->pdo->prepare("INSERT INTO rbac_jabatan_permission
            (unit_kerja, job_position, group_jabatan, kode_kantor, menu_id, can_view,
             can_create, can_update, can_delete, can_export, is_active, updated_by)
            VALUES (:unit_kerja, :job_position, '', '*', :menu_id, :can_view, 0, 0, :can_delete, :can_export, 1, :updated_by)");
        $menuId = $this->pdo->prepare('SELECT id FROM rbac_menu WHERE feature_key = :feature_key AND is_active = 1 LIMIT 1');
        $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
        foreach (visitinRbacCatalog() as $menu) {
            $menuId->execute(['feature_key' => $menu['feature_key']]);
            $id = $menuId->fetchColumn();
            if ($id === false) {
                continue;
            }
            $insert->execute([
                'unit_kerja' => $unit,
                'job_position' => $job,
                'menu_id' => (int)$id,
                'can_view' => isset($selected[$menu['feature_key']]) ? 1 : 0,
                'can_delete' => $menu['feature_key'] === 'visitin:page:ph_mapping_progress' ? $mappingActions['can_delete'] : 0,
                'can_export' => $menu['feature_key'] === 'visitin:page:ph_mapping_progress' ? $mappingActions['can_export'] : 0,
                'updated_by' => $actorId,
            ]);
        }
    }

    private function selectedEmployeeIds(array $input): array
    {
        $rawIds = $input['employee_ids'] ?? [];
        if (!is_array($rawIds)) {
            $rawIds = [$rawIds];
        }
        $ids = array_values(array_unique(array_filter(array_map(static fn($id): string => trim((string)$id), $rawIds))));
        foreach ($ids as $id) {
            if (strlen($id) > 50 || preg_match('/[\x00-\x1F\x7F]/', $id)) {
                sendResponse(422, 'ID pegawai tidak valid.');
            }
        }
        if (!$ids) {
            sendResponse(422, 'Pilih minimal satu pegawai.');
        }
        return $ids;
    }

    public function save(array $input): void
    {
        $this->requireMatrixAccess();
        $scope = strtolower(trim((string)($input['scope'] ?? 'role')));
        if ($scope === 'global') {
            $actions = $this->globalMappingActionPermissions($input);
            if (!$actions) sendResponse(422, 'Tidak ada perubahan hak aksi global.');
            $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
            $stmt = $this->pdo->prepare("INSERT INTO rbac_permission_global_action (feature_key, action_key, is_allowed, is_active, updated_by)
                VALUES ('visitin:page:ph_mapping_progress', :action_key, :is_allowed, :is_active, :updated_by)
                ON DUPLICATE KEY UPDATE is_allowed = VALUES(is_allowed), is_active = VALUES(is_active), updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP");
            foreach ($actions as $key => $allowed) $stmt->execute(['action_key' => $key, 'is_allowed' => $allowed ?? 0, 'is_active' => $allowed === null ? 0 : 1, 'updated_by' => $actorId]);
            visitinAuditLogWrite($this->actor, 'rbac.permissions_saved', 'rbac_permissions', 'global', 'Akses aksi mapping PH global diperbarui', ['scope' => 'global', 'actions' => $actions]);
            sendResponse(200, 'Akses aksi mapping global berhasil disimpan.', ['global_mapping_actions' => $this->globalMappingActionState()]);
        }
        $selected = $this->featureKeys($input);
        $mappingActions = $this->mappingActionPermissions($input);

        if ($scope === 'user' || $scope === 'pegawai') {
            $ids = $this->selectedEmployeeIds($input);
            $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
            $this->pdo->beginTransaction();
            try {
                $delete = $this->pdo->prepare("DELETE FROM rbac_user_permission
                    WHERE employee_id = :employee_id
                      AND menu_id IN (SELECT id FROM rbac_menu WHERE feature_key LIKE 'visitin:%')");
                $insert = $this->pdo->prepare("INSERT INTO rbac_user_permission
                    (employee_id, menu_id, can_view, can_create, can_update, can_delete, can_export, is_active, updated_by)
                    VALUES (:employee_id, :menu_id, :can_view, 0, 0, :can_delete, :can_export, 1, :updated_by)");
                $menuId = $this->pdo->prepare('SELECT id FROM rbac_menu WHERE feature_key = :feature_key AND is_active = 1 LIMIT 1');
                foreach ($ids as $employeeId) {
                    $delete->execute(['employee_id' => $employeeId]);
                    foreach (visitinRbacCatalog() as $menu) {
                        $menuId->execute(['feature_key' => $menu['feature_key']]);
                        $id = $menuId->fetchColumn();
                        if ($id === false) {
                            continue;
                        }
                        $insert->execute([
                            'employee_id' => $employeeId,
                            'menu_id' => (int)$id,
                            'can_view' => isset($selected[$menu['feature_key']]) ? 1 : 0,
                            'can_delete' => $menu['feature_key'] === 'visitin:page:ph_mapping_progress' ? $mappingActions['can_delete'] : 0,
                            'can_export' => $menu['feature_key'] === 'visitin:page:ph_mapping_progress' ? $mappingActions['can_export'] : 0,
                            'updated_by' => $actorId,
                        ]);
                    }
                }
                $this->pdo->commit();
            } catch (Throwable $e) {
                if ($this->pdo->inTransaction()) {
                    $this->pdo->rollBack();
                }
                throw $e;
            }
            visitinAuditLogWrite($this->actor, 'rbac.permissions_saved', 'rbac_permissions', 'user', 'Akses menu pegawai diperbarui', [
                'scope' => 'user',
                'target_count' => count($ids),
                'feature_keys' => array_values(array_keys($selected)),
            ]);
            sendResponse(200, 'Override menu pegawai berhasil disimpan.');
        }

        if ($scope === 'division' || $scope === 'divisi') {
            $unit = $this->selectedValue($input, 'unit_kerja', 'Divisi');
            $job = '';
            $successMessage = 'Akses menu divisi berhasil disimpan.';
        } else {
            $unit = '';
            $job = $this->selectedValue($input, 'job_position', 'Jabatan');
            $successMessage = 'Akses menu jabatan berhasil disimpan.';
        }

        $this->pdo->beginTransaction();
        try {
            $this->saveScopedMatrix($unit, $job, $selected, $mappingActions);
            $this->pdo->commit();
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
        visitinAuditLogWrite($this->actor, 'rbac.permissions_saved', 'rbac_permissions', $scope, $successMessage, [
            'scope' => $scope,
            'target' => $scope === 'division' || $scope === 'divisi' ? $unit : $job,
            'feature_keys' => array_values(array_keys($selected)),
        ]);
        sendResponse(200, $successMessage);
    }

    public function resetUsers(array $input): void
    {
        $this->requireMatrixAccess();
        $ids = $this->selectedEmployeeIds($input);
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $stmt = $this->pdo->prepare("DELETE FROM rbac_user_permission
            WHERE employee_id IN ({$placeholders})
              AND menu_id IN (SELECT id FROM rbac_menu WHERE feature_key LIKE 'visitin:%')");
        $stmt->execute($ids);
        visitinAuditLogWrite($this->actor, 'rbac.user_permissions_reset', 'rbac_permissions', 'user', 'Override akses pegawai direset', [
            'scope' => 'user',
            'target_count' => count($ids),
        ]);
        sendResponse(200, 'Override dihapus; akses pegawai kembali mengikuti jabatan dan divisi.');
    }

    public function bulkDenyPermission(array $input): void
    {
        $this->requireMatrixAccess();
        $featureKey = trim((string)($input['feature_key'] ?? ''));
        $catalogKeys = array_column(visitinRbacCatalog(), 'feature_key');
        if (!in_array($featureKey, $catalogKeys, true)) {
            sendResponse(422, 'Permission yang dipilih tidak valid.');
        }
        $menu = $this->pdo->prepare('SELECT id FROM rbac_menu WHERE feature_key = :feature_key LIMIT 1');
        $menu->execute(['feature_key' => $featureKey]);
        $menuId = $menu->fetchColumn();
        if ($menuId === false) {
            sendResponse(404, 'Permission tidak ditemukan.');
        }

        $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
        $this->pdo->beginTransaction();
        try {
            // Clear this one permission from every saved employee, job, and division
            // mapping. Other permissions on the same menu row remain untouched.
            $clearView = $this->pdo->prepare('UPDATE rbac_jabatan_permission
                SET can_view = 0, updated_by = :updated_by
                WHERE menu_id = :menu_id AND can_view <> 0');
            $clearView->execute(['updated_by' => $actorId, 'menu_id' => (int)$menuId]);
            $clearView = $this->pdo->prepare('UPDATE rbac_user_permission
                SET can_view = 0, updated_by = :updated_by
                WHERE menu_id = :menu_id AND can_view <> 0');
            $clearView->execute(['updated_by' => $actorId, 'menu_id' => (int)$menuId]);

            $deny = $this->pdo->prepare('INSERT INTO rbac_permission_global_deny (feature_key, is_active, updated_by)
                VALUES (:feature_key, 1, :updated_by)
                ON DUPLICATE KEY UPDATE is_active = 1, updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP');
            $deny->execute(['feature_key' => $featureKey, 'updated_by' => $actorId]);
            $clearAllow = $this->pdo->prepare('UPDATE rbac_permission_global_allow SET is_active = 0, updated_by = :updated_by WHERE feature_key = :feature_key');
            $clearAllow->execute(['updated_by' => $actorId, 'feature_key' => $featureKey]);
            $this->pdo->commit();
        } catch (Throwable $error) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $error;
        }

        visitinAuditLogWrite($this->actor, 'rbac.permission_revoked_bulk', 'rbac_permissions', 'all_employees', 'Permission dicabut massal untuk semua pegawai', [
            'feature_key' => $featureKey,
        ]);
        sendResponse(200, 'Permission dihapus massal untuk semua pegawai.', ['feature_key' => $featureKey]);
    }

    public function bulkGrantPermission(array $input): void
    {
        $this->requireMatrixAccess();
        $featureKey = trim((string)($input['feature_key'] ?? ''));
        $catalogKeys = array_column(visitinRbacCatalog(), 'feature_key');
        if (!in_array($featureKey, $catalogKeys, true)) {
            sendResponse(422, 'Permission yang dipilih tidak valid.');
        }
        $menu = $this->pdo->prepare('SELECT id FROM rbac_menu WHERE feature_key = :feature_key LIMIT 1');
        $menu->execute(['feature_key' => $featureKey]);
        $menuId = $menu->fetchColumn();
        if ($menuId === false) {
            sendResponse(404, 'Permission tidak ditemukan.');
        }

        $actorId = trim((string)($this->actor['employee_id'] ?? $this->actor['id_peg'] ?? ''));
        $this->pdo->beginTransaction();
        try {
            $grantRole = $this->pdo->prepare('UPDATE rbac_jabatan_permission
                SET can_view = 1, updated_by = :updated_by
                WHERE menu_id = :menu_id');
            $grantRole->execute(['updated_by' => $actorId, 'menu_id' => (int)$menuId]);
            $grantUser = $this->pdo->prepare('UPDATE rbac_user_permission
                SET can_view = 1, updated_by = :updated_by
                WHERE menu_id = :menu_id');
            $grantUser->execute(['updated_by' => $actorId, 'menu_id' => (int)$menuId]);

            $deny = $this->pdo->prepare('UPDATE rbac_permission_global_deny SET is_active = 0, updated_by = :updated_by WHERE feature_key = :feature_key');
            $deny->execute(['updated_by' => $actorId, 'feature_key' => $featureKey]);
            $allow = $this->pdo->prepare('INSERT INTO rbac_permission_global_allow (feature_key, is_active, updated_by)
                VALUES (:feature_key, 1, :updated_by)
                ON DUPLICATE KEY UPDATE is_active = 1, updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP');
            $allow->execute(['feature_key' => $featureKey, 'updated_by' => $actorId]);
            $this->pdo->commit();
        } catch (Throwable $error) {
            if ($this->pdo->inTransaction()) $this->pdo->rollBack();
            throw $error;
        }

        visitinAuditLogWrite($this->actor, 'rbac.permission_granted_bulk', 'rbac_permissions', 'all_employees', 'Permission diberikan massal untuk semua pegawai', [
            'feature_key' => $featureKey,
        ]);
        sendResponse(200, 'Permission ditetapkan massal untuk semua pegawai.', ['feature_key' => $featureKey]);
    }

}


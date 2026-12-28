<?php

require_once __DIR__ . '/../helpers/rbac_menu.php';

/**
 * Credit referral workflow kept separate from the legacy prospect workflow.
 * The current SSO mapped roles determine who can assign and manage referrals.
 */
class CreditWorkflowController
{
    private PDO $db;

    public function __construct()
    {
        $this->db = Database::getVisitin();
    }

    private function actor(): array
    {
        if (session_status() === PHP_SESSION_NONE) session_start();
        $user = $_SESSION['user_data'] ?? [];
        if (empty($user['employee_id'])) sendResponse(401, 'Sesi pegawai tidak ditemukan.', null);
        return $user;
    }

    private function isDeveloper(array $user): bool
    {
        return ($user['role'] ?? '') === 'developer' || in_array('DEV', $user['permissions'] ?? [], true);
    }

    private function isCreditAo(array $user): bool
    {
        // Developer accounts may carry broad AO permissions for diagnostics.
        // They must not be treated as the assigned AO when creating referrals.
        return !$this->isDeveloper($user)
            && (($user['role'] ?? '') === 'ao_kredit' || in_array('AO_KREDIT', $user['permissions'] ?? [], true));
    }

    private function canAssign(array $user): bool
    {
        return $this->hasAccess($user, 'can_assign_credit_referral');
    }

    private function accessFor(array $user): array
    {
        $employeeId = (string)($user['employee_id'] ?? $user['id_peg'] ?? '');
        $access = visitinRbacMenuAccess(
            $this->db,
            (string)($user['job_position'] ?? ''),
            (string)($user['unit_kerja'] ?? ''),
            $employeeId,
            $user
        );
        if (visitinRbacIsAdmin($user) && visitinRbacReadUserAccess($this->db, $employeeId) === null) {
            $access = visitinRbacGrantAllMenuAccess($access);
            $access = visitinRbacApplyGlobalPermissionDenies($this->db, $access);
            $unitKerja = trim((string)($user['unit_kerja'] ?? ''));
            $jobPosition = trim((string)($user['job_position'] ?? ''));
            if ($unitKerja !== '') {
                $access = array_merge($access, visitinRbacReadScopeAccess($this->db, $unitKerja, '') ?? []);
            }
            if (visitinRbacIsBranchOfficeProfile($user)) {
                $access = array_merge($access, visitinRbacReadScopeAccess($this->db, visitinRbacAllBranchScopeUnit(), '') ?? []);
            }
            if ($jobPosition !== '') {
                $access = array_merge($access, visitinRbacReadScopeAccess($this->db, '', $jobPosition) ?? []);
            }
        }
        return $access;
    }

    private function hasAccess(array $user, string $accessKey): bool
    {
        return !empty($this->accessFor($user)[$accessKey]);
    }

    private function canSeeBranch(array $user, string $officeCode): bool
    {
        if ($this->isDeveloper($user)) return true;
        if (($user['role'] ?? '') === 'superuser') {
            $korwil = trim((string)($user['access_korwil'] ?? ''));
            if ($korwil !== '') {
                return in_array($officeCode, Database::getKodeKantorCodesByKorwilName($korwil), true);
            }
            $actorOffice = trim((string)($user['kode_kantor'] ?? '000'));
            return $actorOffice === '000' || $actorOffice === $officeCode;
        }
        return $this->isCreditAo($user)
            ? true
            : trim((string)($user['kode_kantor'] ?? '')) === $officeCode;
    }

    private function canSeeReferral(array $referral, array $user): bool
    {
        if ($this->isDeveloper($user)) return true;
        if (($user['role'] ?? '') === 'superuser') {
            return $this->canSeeBranch($user, (string)$referral['kode_kantor']);
        }
        $employeeId = (string)$user['employee_id'];
        if ($this->isCreditAo($user)) {
            return ($referral['assigned_to'] ?? '') === $employeeId
                || ($referral['referrer_id'] ?? '') === $employeeId;
        }
        return ($referral['referrer_id'] ?? '') === $employeeId;
    }

    private function getReferral(int $id): array
    {
        $stmt = $this->db->prepare('SELECT r.*, k.nama_kantor, rk.nama_kantor AS referrer_branch_name FROM credit_referrals r LEFT JOIN kode_kantor k ON k.kode_kantor COLLATE utf8mb4_unicode_ci = r.kode_kantor COLLATE utf8mb4_unicode_ci LEFT JOIN kode_kantor rk ON rk.kode_kantor COLLATE utf8mb4_unicode_ci = r.referrer_office_code COLLATE utf8mb4_unicode_ci WHERE r.id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $referral = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$referral) sendResponse(404, 'Referal kredit tidak ditemukan.', null);
        return $referral;
    }

    private function requireReferralAccess(int $id, array $user): array
    {
        $referral = $this->getReferral($id);
        if (!$this->canSeeReferral($referral, $user)) sendResponse(403, 'Anda tidak memiliki akses ke referal ini.', null);
        return $referral;
    }

    private function requireAssignedAo(array $referral, array $user, string $accessKey): void
    {
        $employeeId = (string)($user['employee_id'] ?? $user['id_peg'] ?? '');
        if (!$this->hasAccess($user, $accessKey)) {
            sendResponse(403, 'Akun ini tidak memiliki izin untuk melakukan tindakan tersebut.', null);
        }
        if (!$this->isDeveloper($user) && (!$this->isCreditAo($user) || ($referral['assigned_to'] ?? '') !== $employeeId)) {
            sendResponse(403, 'Tindak lanjut hanya dapat dicatat oleh AO Kredit yang mengelola prospek.', null);
        }
    }

    private function namesFor(array &$rows): void
    {
        $ids = [];
        foreach ($rows as $row) {
            foreach (['referrer_id', 'assigned_to', 'assigned_by'] as $field) {
                $id = trim((string)($row[$field] ?? ''));
                if ($id !== '') $ids[$id] = true;
            }
            foreach ($row['follow_ups'] ?? [] as $followUp) {
                $id = trim((string)($followUp['created_by'] ?? ''));
                if ($id !== '') $ids[$id] = true;
            }
        }
        $names = [];
        if ($ids) {
            try {
                $host = (string)env('SIMPEG_DB_HOST', env('DB_HOST', 'localhost'));
                $port = (string)env('SIMPEG_DB_PORT', env('DB_PORT', '3306'));
                $database = (string)env('SIMPEG_DB_NAME', 'masq2971_simpeg_dummy');
                $user = (string)env('SIMPEG_DB_USER', env('DB_USER', 'root'));
                $password = (string)env('SIMPEG_DB_PASS', env('DB_PASS', ''));
                $simpeg = new PDO("mysql:host={$host};port={$port};dbname={$database};charset=utf8mb4", $user, $password, [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_TIMEOUT => 2,
                ]);
                $placeholders = implode(',', array_fill(0, count($ids), '?'));
                $stmt = $simpeg->prepare("SELECT p.id_peg, p.nama FROM tb_pegawai p WHERE p.id_peg IN ({$placeholders})");
                $stmt->execute(array_keys($ids));
                foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $employee) {
                    $id = (string)$employee['id_peg'];
                    $name = trim((string)$employee['nama']);
                    if ($name !== '') $names[$id] = $name;
                }
            } catch (Throwable $error) {
                error_log('Visitin credit employee names unavailable: ' . $error->getMessage());
            }
        }
        $actor = $_SESSION['user_data'] ?? [];
        $actorId = (string)($actor['employee_id'] ?? $actor['id_peg'] ?? '');
        $actorName = trim((string)($actor['full_name'] ?? $actor['name'] ?? ''));
        if ($actorId !== '' && $actorName !== '') $names[$actorId] = $actorName;
        foreach ($rows as &$row) {
            $row['referrer_name'] = $names[$row['referrer_id'] ?? ''] ?? ($row['referrer_id'] ?? '');
            $row['assigned_name'] = $names[$row['assigned_to'] ?? ''] ?? null;
            $row['assigned_by_name'] = $names[$row['assigned_by'] ?? ''] ?? null;
            if (isset($row['follow_ups'])) {
                foreach ($row['follow_ups'] as &$followUp) {
                    $followUp['created_by_name'] = $names[$followUp['created_by'] ?? ''] ?? null;
                }
                unset($followUp);
            }
        }
        unset($row);
    }

    public function bootstrap(): void
    {
        $user = $this->actor();
        $access = $this->accessFor($user);
        sendResponse(200, 'Data referal kredit berhasil dimuat.', [
            'permissions' => [
                'can_view_referrals' => !empty($access['can_view_credit_referrals']),
                'can_input' => !empty($access['can_input_credit_referral']),
                'can_view_pipeline' => !empty($access['can_view_credit_pipeline']),
                'can_view_agenda' => !empty($access['can_view_credit_agenda']),
                'can_assign' => !empty($access['can_assign_credit_referral']),
                'can_manage_products' => !empty($access['can_manage_credit_products']),
                'can_initial_follow_up' => !empty($access['can_follow_up_credit_initial']),
                'can_decide_rac' => !empty($access['can_decide_credit_rac']),
                'can_pipeline_follow_up' => !empty($access['can_follow_up_credit_pipeline']),
                'can_finalize_pipeline' => !empty($access['can_finalize_credit_pipeline']),
                'is_credit_ao' => $this->isCreditAo($user),
            ],
        ]);
    }

    public function products(): void
    {
        $this->actor();
        $stmt = $this->db->query('SELECT id, product_code, product_name, description, is_active, created_at, updated_at FROM credit_products ORDER BY is_active DESC, product_name ASC');
        sendResponse(200, 'Master produk berhasil dimuat.', $stmt->fetchAll(PDO::FETCH_ASSOC));
    }

    public function saveProduct(array $input): void
    {
        $user = $this->actor();
        if (!$this->hasAccess($user, 'can_manage_credit_products')) sendResponse(403, 'Anda tidak memiliki izin mengelola master produk.', null);
        $id = filter_var($input['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: null;
        $code = strtoupper(trim((string)($input['product_code'] ?? '')));
        $name = trim((string)($input['product_name'] ?? ''));
        $description = trim((string)($input['description'] ?? ''));
        if ($code === '' || strlen($code) > 40) sendResponse(400, 'Kode produk wajib diisi dan maksimal 40 karakter.', null);
        if ($name === '' || (function_exists('mb_strlen') ? mb_strlen($name, 'UTF-8') : strlen($name)) > 150) sendResponse(400, 'Nama produk wajib diisi dan maksimal 150 karakter.', null);
        if ((function_exists('mb_strlen') ? mb_strlen($description, 'UTF-8') : strlen($description)) > 500) sendResponse(400, 'Keterangan produk maksimal 500 karakter.', null);
        $active = !empty($input['is_active']) ? 1 : 0;
        try {
            if ($id) {
                $stmt = $this->db->prepare('UPDATE credit_products SET product_code = :code, product_name = :name, description = :description, is_active = :active, updated_at = NOW() WHERE id = :id');
                $stmt->execute([':code' => $code, ':name' => $name, ':description' => $description !== '' ? $description : null, ':active' => $active, ':id' => $id]);
                if ($stmt->rowCount() === 0) {
                    $exists = $this->db->prepare('SELECT id FROM credit_products WHERE id = :id');
                    $exists->execute([':id' => $id]);
                    if (!$exists->fetchColumn()) sendResponse(404, 'Produk tidak ditemukan.', null);
                }
            } else {
                $stmt = $this->db->prepare('INSERT INTO credit_products (product_code, product_name, description, is_active, created_by) VALUES (:code, :name, :description, :active, :by)');
                $stmt->execute([':code' => $code, ':name' => $name, ':description' => $description !== '' ? $description : null, ':active' => $active, ':by' => (string)$user['employee_id']]);
                $id = (int)$this->db->lastInsertId();
            }
        } catch (PDOException $error) {
            if ((string)$error->getCode() === '23000') sendResponse(409, 'Kode produk sudah digunakan.', null);
            throw $error;
        }
        $stmt = $this->db->prepare('SELECT id, product_code, product_name, description, is_active, created_at, updated_at FROM credit_products WHERE id = :id');
        $stmt->execute([':id' => $id]);
        sendResponse(200, 'Produk berhasil disimpan.', $stmt->fetch(PDO::FETCH_ASSOC));
    }

    public function create(array $input): void
    {
        $user = $this->actor();
        if (!$this->hasAccess($user, 'can_input_credit_referral')) sendResponse(403, 'Akun ini tidak memiliki izin input referal prospek.', null);
        $name = trim((string)($input['customer_name'] ?? ''));
        $phone = trim((string)($input['phone_number'] ?? ''));
        $officeCode = trim((string)($input['kode_kantor'] ?? ''));
        $reason = trim((string)($input['referral_reason'] ?? ''));
        $amountInput = trim((string)($input['estimated_loan_amount'] ?? ''));
        if ($name === '' || $phone === '' || $officeCode === '' || $reason === '') sendResponse(400, 'Nama calon nasabah, nomor kontak, cabang prospek, dan kebutuhan kredit wajib diisi.', null);
        if (strlen($reason) > 500) sendResponse(400, 'Kebutuhan atau alasan referal maksimal 500 karakter.', null);
        $estimatedAmount = null;
        if ($amountInput !== '') {
            $normalizedAmount = preg_replace('/\D/', '', $amountInput) ?? '';
            if ($normalizedAmount === '' || strlen($normalizedAmount) > 18) sendResponse(400, 'Perkiraan kebutuhan kredit tidak valid.', null);
            $estimatedAmount = $normalizedAmount . '.00';
        }

        $officeStmt = $this->db->prepare('SELECT kode_kantor FROM kode_kantor WHERE kode_kantor = :office LIMIT 1');
        $officeStmt->execute([':office' => $officeCode]);
        if (!$officeStmt->fetchColumn()) sendResponse(400, 'Cabang prospek tidak valid.', null);

        $employeeId = (string)$user['employee_id'];
        $autoAssign = $this->isCreditAo($user);
        $assignedTo = $autoAssign ? $employeeId : null;
        $stmt = $this->db->prepare('INSERT INTO credit_referrals
            (customer_name, phone_number, business_summary, location_note, referral_reason, estimated_loan_amount, kode_kantor, referrer_id, referrer_office_code,
             assigned_to, assigned_by, assigned_at)
            VALUES (:name, :phone, :business, :location, :reason, :estimated_amount, :office, :referrer, :referrer_office, :assignee, :assigned_by, :assigned_at)');
        $stmt->execute([
            ':name' => $name,
            ':phone' => $phone,
            ':business' => trim((string)($input['business_summary'] ?? '')) ?: null,
            ':location' => trim((string)($input['location_note'] ?? '')) ?: null,
            ':reason' => $reason,
            ':estimated_amount' => $estimatedAmount,
            ':office' => $officeCode,
            ':referrer' => $employeeId,
            ':referrer_office' => trim((string)($user['kode_kantor'] ?? '')) ?: null,
            ':assignee' => $assignedTo,
            ':assigned_by' => $autoAssign ? $employeeId : null,
            ':assigned_at' => $autoAssign ? date('Y-m-d H:i:s') : null,
        ]);

        sendResponse(201, 'Referal prospek kredit berhasil dicatat.', [
            'id' => (int)$this->db->lastInsertId(),
            'assigned_to' => $assignedTo,
        ]);
    }

    public function list(array $params): void
    {
        $user = $this->actor();
        $includeNamesInput = $params['include_names'] ?? '1';
        if (!is_string($includeNamesInput) || !in_array($includeNamesInput, ['0', '1'], true)) {
            sendResponse(422, 'Parameter include_names tidak valid.', null);
        }
        $includeNames = $includeNamesInput === '1';
        $view = ($params['view'] ?? 'referrals') === 'pipeline' ? 'pipeline' : 'referrals';
        $viewPermission = $view === 'pipeline' ? 'can_view_credit_pipeline' : 'can_view_credit_referrals';
        if (!$this->hasAccess($user, $viewPermission)) {
            sendResponse(403, 'Pipeline kredit belum tersedia untuk akun ini.', null);
        }

        $sql = 'SELECT r.*, k.nama_kantor, rk.nama_kantor AS referrer_branch_name FROM credit_referrals r LEFT JOIN kode_kantor k ON k.kode_kantor COLLATE utf8mb4_unicode_ci = r.kode_kantor COLLATE utf8mb4_unicode_ci LEFT JOIN kode_kantor rk ON rk.kode_kantor COLLATE utf8mb4_unicode_ci = r.referrer_office_code COLLATE utf8mb4_unicode_ci WHERE 1=1';
        $bind = [];
        if ($view === 'pipeline') $sql .= " AND r.rac_result = 'LOLOS'";
        else $sql .= " AND (r.rac_result IS NULL OR r.rac_result <> 'LOLOS')";

        if ($this->isDeveloper($user)) {
            // Developer can review all branches.
        } elseif (($user['role'] ?? '') === 'superuser') {
            $korwil = trim((string)($user['access_korwil'] ?? ''));
            if ($korwil !== '') {
                $codes = Database::getKodeKantorCodesByKorwilName($korwil);
                if (!$codes) $sql .= ' AND 1=0';
                else {
                    $keys = [];
                    foreach ($codes as $i => $code) { $key = ':korwil_' . $i; $keys[] = $key; $bind[$key] = $code; }
                    $sql .= ' AND r.kode_kantor IN (' . implode(',', $keys) . ')';
                }
            } else {
                $officeCode = trim((string)($user['kode_kantor'] ?? '000'));
                if ($officeCode !== '000') { $sql .= ' AND r.kode_kantor = :office'; $bind[':office'] = $officeCode; }
            }
        } elseif ($this->isCreditAo($user)) {
            $sql .= ' AND (r.assigned_to = :employee OR r.referrer_id = :employee_referrer)';
            $bind[':employee'] = $user['employee_id'];
            $bind[':employee_referrer'] = $user['employee_id'];
        } else {
            $sql .= ' AND r.referrer_id = :employee';
            $bind[':employee'] = $user['employee_id'];
        }

        $search = trim((string)($params['search'] ?? ''));
        if ($search !== '') {
            $sql .= ' AND (r.customer_name LIKE :search OR r.phone_number LIKE :search_phone OR r.business_summary LIKE :search_business OR r.referral_reason LIKE :search_reason)';
            $bind[':search'] = '%' . $search . '%';
            $bind[':search_phone'] = '%' . $search . '%';
            $bind[':search_business'] = '%' . $search . '%';
            $bind[':search_reason'] = '%' . $search . '%';
        }
        $sql .= ' ORDER BY r.updated_at DESC, r.created_at DESC LIMIT 200';
        $stmt = $this->db->prepare($sql);
        $stmt->execute($bind);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        if ($includeNames) {
            $this->namesFor($rows);
        } else {
            foreach ($rows as &$row) {
                $row['referrer_name'] = (string) ($row['referrer_id'] ?? '');
                $row['assigned_name'] = $row['assigned_to'] ?? null;
                $row['assigned_by_name'] = $row['assigned_by'] ?? null;
            }
            unset($row);
        }
        foreach ($rows as &$row) {
            $row['workflow_status'] = $this->statusLabel($row);
        }
        unset($row);
        sendResponse(200, 'Daftar referal berhasil dimuat.', ['items' => $rows]);
    }

    public function agenda(): void
    {
        $user = $this->actor();
        if (!$this->hasAccess($user, 'can_view_credit_agenda')) {
            sendResponse(403, 'Akun ini tidak memiliki akses ke Agenda AO.', null);
        }
        $stmt = $this->db->prepare(
            'SELECT r.*, k.nama_kantor, rk.nama_kantor AS referrer_branch_name,
                    f.next_follow_up_date AS agenda_date, f.next_step AS agenda_step, f.method AS agenda_method
             FROM credit_referrals r
             INNER JOIN credit_referral_followups f ON f.referral_id = r.id
             LEFT JOIN kode_kantor k ON k.kode_kantor COLLATE utf8mb4_unicode_ci = r.kode_kantor COLLATE utf8mb4_unicode_ci
             LEFT JOIN kode_kantor rk ON rk.kode_kantor COLLATE utf8mb4_unicode_ci = r.referrer_office_code COLLATE utf8mb4_unicode_ci
             WHERE r.assigned_to = :employee AND f.next_follow_up_date IS NOT NULL
               AND r.final_outcome IS NULL AND (r.rac_result IS NULL OR r.rac_result <> :rac_failed)
               AND NOT EXISTS (
                   SELECT 1 FROM credit_referral_followups newer
                   WHERE newer.referral_id = f.referral_id AND newer.id > f.id
               )
             ORDER BY f.next_follow_up_date ASC, r.customer_name ASC LIMIT 200'
        );
        $stmt->execute([':employee' => (string)$user['employee_id'], ':rac_failed' => 'TIDAK_LOLOS']);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $this->namesFor($rows);
        foreach ($rows as &$row) $row['workflow_status'] = $this->statusLabel($row);
        unset($row);
        sendResponse(200, 'Agenda AO berhasil dimuat.', ['items' => $rows]);
    }

    private function statusLabel(array $referral): string
    {
        if (($referral['final_outcome'] ?? '') === 'KREDIT_TERJADI') return 'KREDIT_TERJADI';
        if (($referral['final_outcome'] ?? '') === 'TIDAK_MENJADI_KREDIT') return 'TIDAK_MENJADI_KREDIT';
        if (($referral['rac_result'] ?? '') === 'TIDAK_LOLOS') return 'RAC_TIDAK_LOLOS';
        if (($referral['rac_result'] ?? '') === 'LOLOS') return 'PIPELINE';
        return empty($referral['assigned_to']) ? 'MENUNGGU_PENUGASAN' : 'FOLLOW_UP_AWAL';
    }

    public function detail(array $params): void
    {
        $user = $this->actor();
        $id = max(0, (int)($params['id'] ?? 0));
        if ($id < 1) sendResponse(400, 'ID referal tidak valid.', null);
        $referral = $this->getReferral($id);
        $viewPermission = ($referral['rac_result'] ?? '') === 'LOLOS' ? 'can_view_credit_pipeline' : 'can_view_credit_referrals';
        if (!$this->hasAccess($user, $viewPermission)) sendResponse(403, 'Akun ini tidak memiliki izin melihat prospek pada tahap tersebut.', null);
        if (!$this->canSeeReferral($referral, $user)) sendResponse(403, 'Anda tidak memiliki akses ke referal ini.', null);
        $followups = $this->db->prepare('SELECT * FROM credit_referral_followups WHERE referral_id = :id ORDER BY follow_up_date DESC, id DESC');
        $followups->execute([':id' => $id]);
        $referral['follow_ups'] = $followups->fetchAll(PDO::FETCH_ASSOC);
        $rows = [$referral];
        $this->namesFor($rows);
        $referral = $rows[0];
        $referral['workflow_status'] = $this->statusLabel($referral);
        sendResponse(200, 'Detail referal berhasil dimuat.', $referral);
    }

    public function assign(array $input): void
    {
        $user = $this->actor();
        if (!$this->canAssign($user)) sendResponse(403, 'Penugasan AO hanya dapat dilakukan pejabat cabang yang berwenang.', null);
        $id = (int)($input['referral_id'] ?? 0);
        $assignedTo = trim((string)($input['assigned_to'] ?? ''));
        if ($id < 1 || $assignedTo === '') sendResponse(400, 'Referal dan AO tujuan wajib dipilih.', null);
        $referral = $this->requireReferralAccess($id, $user);
        if (!$this->canSeeBranch($user, (string)$referral['kode_kantor'])) sendResponse(403, 'Referal berada di luar cakupan cabang Anda.', null);
        if (!empty($referral['rac_result']) || !empty($referral['final_outcome'])) sendResponse(400, 'Penugasan tidak dapat diubah setelah RAC diputuskan.', null);

        $candidates = Database::getPegawaiAo((string)$referral['kode_kantor'], 'AO Kredit', 'kredit');
        $candidateIds = array_column($candidates, 'employee_id');
        if (!in_array($assignedTo, $candidateIds, true)) sendResponse(400, 'AO tujuan harus AO Kredit aktif di cabang prospek.', null);
        $stmt = $this->db->prepare('UPDATE credit_referrals SET assigned_to = :to, assigned_by = :by, assigned_at = NOW(), updated_at = NOW() WHERE id = :id');
        $stmt->execute([':to' => $assignedTo, ':by' => $user['employee_id'], ':id' => $id]);
        sendResponse(200, 'Prospek berhasil diteruskan ke AO Kredit.', null);
    }

    public function followUp(array $input): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        $phase = ($referral['rac_result'] ?? '') === 'LOLOS' ? 'PIPELINE' : 'SEBELUM_RAC';
        $followUpPermission = $phase === 'PIPELINE' ? 'can_follow_up_credit_pipeline' : 'can_follow_up_credit_initial';
        $this->requireAssignedAo($referral, $user, $followUpPermission);
        if (($referral['rac_result'] ?? '') === 'TIDAK_LOLOS' || !empty($referral['final_outcome'])) sendResponse(400, 'Referal ini sudah selesai dan tidak menerima follow-up baru.', null);
        $method = strtoupper(trim((string)($input['method'] ?? '')));
        $allowedMethods = ['TELEPON', 'WHATSAPP', 'KUNJUNGAN', 'LAINNYA'];
        $result = trim((string)($input['result'] ?? ''));
        $interestStatus = strtoupper(trim((string)($input['interest_status'] ?? '')));
        $agreementStatus = strtoupper(trim((string)($input['agreement_status'] ?? '')));
        $allowedInterestStatuses = ['BERMINAT', 'MEMPERTIMBANGKAN', 'TIDAK_BERMINAT', 'BELUM_DIKETAHUI'];
        $allowedAgreementStatuses = ['BELUM_DIPUTUSKAN', 'SEPAKAT', 'TIDAK_SEPAKAT'];
        if (!in_array($method, $allowedMethods, true) || $result === '') sendResponse(400, 'Metode dan hasil follow-up wajib diisi.', null);
        if (!in_array($interestStatus, $allowedInterestStatuses, true) || !in_array($agreementStatus, $allowedAgreementStatuses, true)) {
            sendResponse(400, 'Pilih status minat dan keputusan calon debitur.', null);
        }
        $productName = trim((string)($input['product_name'] ?? ''));
        $productNameLength = function_exists('mb_strlen') ? mb_strlen($productName, 'UTF-8') : strlen($productName);
        if ($productNameLength > 150) sendResponse(400, 'Nama produk maksimal 150 karakter.', null);
        $stmt = $this->db->prepare('INSERT INTO credit_referral_followups
            (referral_id, follow_up_date, method, phase, result, interest_status, product_name, agreement_status, next_step, next_follow_up_date, created_by)
            VALUES (:id, :date, :method, :phase, :result, :interest_status, :product_name, :agreement_status, :step, :next_date, :by)');
        $stmt->execute([
            ':id' => $id,
            ':date' => $input['follow_up_date'] ?? date('Y-m-d'),
            ':method' => $method,
            ':phase' => $phase,
            ':result' => $result,
            ':interest_status' => $interestStatus,
            ':product_name' => $productName !== '' ? $productName : null,
            ':agreement_status' => $agreementStatus,
            ':step' => trim((string)($input['next_step'] ?? '')) ?: null,
            ':next_date' => trim((string)($input['next_follow_up_date'] ?? '')) ?: null,
            ':by' => $user['employee_id'],
        ]);
        sendResponse(201, 'Follow-up berhasil disimpan.', ['id' => (int)$this->db->lastInsertId()]);
    }

    public function saveRac(array $input): void
    {
        $user = $this->actor();
        if ($this->isCreditAo($user)) sendResponse(403, 'Keputusan RAC belum dapat dilakukan oleh AO Kredit. Menunggu arahan berikutnya.', null);
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        $this->requireAssignedAo($referral, $user, 'can_decide_credit_rac');
        if (empty($referral['assigned_to'])) sendResponse(400, 'Prospek harus diteruskan ke AO terlebih dahulu.', null);
        if (!empty($referral['final_outcome'])) sendResponse(400, 'Penilaian RAC tidak dapat diubah setelah hasil akhir dicatat.', null);
        $result = strtoupper(trim((string)($input['rac_result'] ?? '')));
        $note = trim((string)($input['rac_note'] ?? ''));
        if (!in_array($result, ['LOLOS', 'TIDAK_LOLOS'], true)) sendResponse(400, 'Pilih hasil RAC.', null);
        if ($result === 'TIDAK_LOLOS' && $note === '') sendResponse(400, 'Catatan alasan tidak lolos RAC wajib diisi.', null);
        if (!empty($referral['rac_result'])) sendResponse(409, 'Hasil RAC sudah dicatat.', null);
        $followUpCount = $this->db->prepare("SELECT COUNT(*) FROM credit_referral_followups WHERE referral_id = :id AND phase = 'SEBELUM_RAC'");
        $followUpCount->execute([':id' => $id]);
        if ((int)$followUpCount->fetchColumn() < 1) sendResponse(400, 'Catat minimal satu follow-up awal sebelum menilai RAC.', null);
        $stmt = $this->db->prepare('UPDATE credit_referrals SET rac_result = :result, rac_note = :note, rac_at = NOW(), updated_at = NOW() WHERE id = :id AND rac_result IS NULL');
        $stmt->execute([':result' => $result, ':note' => $note ?: null, ':id' => $id]);
        if ($stmt->rowCount() !== 1) sendResponse(409, 'Hasil RAC sudah diperbarui oleh pengguna lain.', null);
        sendResponse(200, $result === 'LOLOS' ? 'RAC lolos. Prospek masuk pipeline AO.' : 'RAC tidak lolos. Prospek tidak masuk pipeline.', null);
    }

    public function finalize(array $input): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        $this->requireAssignedAo($referral, $user, 'can_finalize_credit_pipeline');
        if (($referral['rac_result'] ?? '') !== 'LOLOS') sendResponse(400, 'Hasil akhir hanya dapat dicatat untuk prospek yang lolos RAC.', null);
        if (!empty($referral['final_outcome'])) sendResponse(409, 'Hasil akhir sudah dicatat.', null);
        $followUpCount = $this->db->prepare("SELECT COUNT(*) FROM credit_referral_followups WHERE referral_id = :id AND phase = 'PIPELINE'");
        $followUpCount->execute([':id' => $id]);
        if ((int)$followUpCount->fetchColumn() < 1) sendResponse(400, 'Catat minimal satu follow-up pipeline sebelum mengisi hasil akhir.', null);
        $outcome = strtoupper(trim((string)($input['final_outcome'] ?? '')));
        $note = trim((string)($input['final_note'] ?? ''));
        if (!in_array($outcome, ['KREDIT_TERJADI', 'TIDAK_MENJADI_KREDIT'], true)) sendResponse(400, 'Pilih hasil akhir prospek.', null);
        if ($outcome === 'TIDAK_MENJADI_KREDIT' && $note === '') sendResponse(400, 'Catatan alasan prospek tidak menjadi kredit wajib diisi.', null);
        $stmt = $this->db->prepare('UPDATE credit_referrals SET final_outcome = :outcome, final_note = :note, finalized_at = NOW(), updated_at = NOW() WHERE id = :id AND final_outcome IS NULL');
        $stmt->execute([':outcome' => $outcome, ':note' => $note ?: null, ':id' => $id]);
        if ($stmt->rowCount() !== 1) sendResponse(409, 'Hasil akhir sudah diperbarui oleh pengguna lain.', null);
        sendResponse(200, 'Hasil akhir prospek berhasil dicatat.', null);
    }
}

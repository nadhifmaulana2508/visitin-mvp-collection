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
        return ($referral['referrer_id'] ?? '') === $employeeId
            || (($this->hasAccess($user, 'can_assign_credit_referral') || $this->hasAccess($user, 'can_decide_credit_rac') || $this->hasAccess($user, 'can_upload_credit_pipeline_documents'))
                && $this->canSeeBranch($user, (string)$referral['kode_kantor']));
    }

    private function normalizeCreditAmount(string $amountInput): ?string
    {
        $amountInput = trim($amountInput);
        if ($amountInput === '') return null;
        // PDO returns whole-rupiah DECIMAL values with a trailing .00. Remove
        // that decimal suffix before stripping Indonesian grouping separators.
        $amountInput = preg_replace('/\.00$/', '', $amountInput) ?? $amountInput;
        $digits = preg_replace('/\D/', '', $amountInput) ?? '';
        return $digits !== '' && strlen($digits) <= 18 ? $digits : null;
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

    private function getRealizationMatch(int $referralId): ?array
    {
        $stmt = $this->db->prepare('SELECT kode_kantor, no_rekening, kode_trans, tanggal_realisasi, tgl_trans, realisasi_pokok, kode_produk, nama_produk, nama_ao, id_peg, matched_at FROM credit_referral_realization_matches WHERE referral_id = :id LIMIT 1');
        $stmt->execute([':id' => $referralId]);
        $match = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$match) return null;
        if ($match['realisasi_pokok'] !== null) $match['realisasi_pokok'] = (string)$match['realisasi_pokok'];
        return $match;
    }

    private function creditRealizationMode(): string
    {
        if (function_exists('env_bool') && env_bool('CREDIT_REALIZATION_FORCE_OFF', false)) return 'NONAKTIF';
        try {
            $mode = (string)$this->db->query('SELECT mode FROM credit_realization_settings WHERE id = 1')->fetchColumn();
            return in_array($mode, ['NONAKTIF', 'UJI_COBA', 'AKTIF'], true) ? $mode : 'UJI_COBA';
        } catch (Throwable $error) {
            // A missing migration must never enable live API closing.
            error_log('Visitin credit realization setting unavailable: ' . $error->getMessage());
            return 'UJI_COBA';
        }
    }

    private function requireRealizationSettingsAdmin(): array
    {
        $user = $this->actor();
        $employeeId = (string)($user['employee_id'] ?? $user['id_peg'] ?? '');
        $access = visitinRbacMenuAccess($this->db, (string)($user['job_position'] ?? ''), (string)($user['unit_kerja'] ?? ''), $employeeId, $user);
        if (empty($access['can_access_rbac_matrix'])) sendResponse(403, 'Pengaturan integrasi hanya dapat diubah admin.', null);
        return $user;
    }

    public function realizationModeSettings(): void
    {
        $this->requireRealizationSettingsAdmin();
        $setting = $this->db->query('SELECT mode, updated_by, updated_at FROM credit_realization_settings WHERE id = 1')->fetch(PDO::FETCH_ASSOC) ?: [];
        $history = $this->db->query('SELECT mode, changed_by, changed_at FROM credit_realization_mode_audit ORDER BY id DESC LIMIT 20')->fetchAll(PDO::FETCH_ASSOC);
        $baseUrl = trim((string)env('BANK_API_BASE_URL', env('SSO_API_BASE', '')));
        $app = trim((string)env('BANK_API_APP', env('SSO_APP_CODE', '')));
        $appToken = trim((string)env('BANK_API_APP_TOKEN', env('SSO_APP_TOKEN', '')));
        $forcedOff = function_exists('env_bool') && env_bool('CREDIT_REALIZATION_FORCE_OFF', false);
        sendResponse(200, 'Pengaturan realisasi kredit berhasil dimuat.', [
            'mode' => $forcedOff ? 'NONAKTIF' : ((string)($setting['mode'] ?? 'UJI_COBA')),
            'updated_by' => $setting['updated_by'] ?? null,
            'updated_at' => $setting['updated_at'] ?? null,
            'api_configured' => $baseUrl !== '' && filter_var($baseUrl, FILTER_VALIDATE_URL) !== false && $app !== '' && $appToken !== '',
            'forced_off' => $forcedOff,
            'history' => $history,
        ]);
    }

    public function saveRealizationMode(array $input): void
    {
        $user = $this->requireRealizationSettingsAdmin();
        $mode = trim((string)($input['mode'] ?? ''));
        if (!in_array($mode, ['NONAKTIF', 'UJI_COBA', 'AKTIF'], true)) sendResponse(422, 'Mode integrasi tidak valid.', null);
        $baseUrl = trim((string)env('BANK_API_BASE_URL', env('SSO_API_BASE', '')));
        $apiConfigured = $baseUrl !== '' && filter_var($baseUrl, FILTER_VALIDATE_URL) !== false
            && trim((string)env('BANK_API_APP', env('SSO_APP_CODE', ''))) !== ''
            && trim((string)env('BANK_API_APP_TOKEN', env('SSO_APP_TOKEN', ''))) !== '';
        if ($mode === 'AKTIF' && !$apiConfigured) sendResponse(409, 'Mode Aktif belum bisa dipilih karena konfigurasi Bank API di server belum lengkap.', null);
        if (function_exists('env_bool') && env_bool('CREDIT_REALIZATION_FORCE_OFF', false) && $mode === 'AKTIF') {
            sendResponse(409, 'Integrasi dipaksa nonaktif melalui konfigurasi server.', null);
        }
        $employeeId = (string)($user['employee_id'] ?? $user['id_peg'] ?? '');
        $this->db->beginTransaction();
        try {
            $save = $this->db->prepare('UPDATE credit_realization_settings SET mode = :mode, updated_by = :employee_id, updated_at = NOW() WHERE id = 1');
            $save->execute([':mode' => $mode, ':employee_id' => $employeeId]);
            $history = $this->db->prepare('INSERT INTO credit_realization_mode_audit (mode, changed_by, changed_at) VALUES (:mode, :employee_id, NOW())');
            $history->execute([':mode' => $mode, ':employee_id' => $employeeId]);
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
        sendResponse(200, 'Mode integrasi realisasi kredit diperbarui.', ['mode' => $mode]);
    }

    /** Check the current AO's saved account against the read-only Bank API contract. */
    private function checkCreditRealization(int $referralId, string $token, bool $force): array
    {
        if ($this->creditRealizationMode() !== 'AKTIF') return ['status' => 'DISABLED', 'message' => 'Pengecekan API belum aktif.', 'match' => null];
        $referral = $this->getReferral($referralId);
        $accountNo = trim((string)($referral['realization_account_no'] ?? ''));
        if ($accountNo === '') return ['status' => 'NO_ACCOUNT', 'message' => 'Nomor rekening belum diisi.', 'match' => null];
        if (!empty($referral['final_outcome'])) return ['status' => 'FINALIZED', 'message' => 'Prospek sudah ditutup.', 'match' => $this->getRealizationMatch($referralId)];

        $committeeQuery = $this->db->prepare("SELECT decision, decided_at FROM credit_referral_pipeline_decisions WHERE referral_id = :id AND phase = 'KOMITE' LIMIT 1");
        $committeeQuery->execute([':id' => $referralId]);
        $committee = $committeeQuery->fetch(PDO::FETCH_ASSOC);
        if (!$committee || $committee['decision'] !== 'LOLOS') {
            return ['status' => 'WAITING_COMMITTEE', 'message' => 'Pengecekan dimulai setelah hasil komite lolos.', 'match' => null];
        }

        $checkedAt = trim((string)($referral['realization_checked_at'] ?? ''));
        if (!$force && $checkedAt !== '' && strtotime($checkedAt) !== false && strtotime($checkedAt) > time() - 86400) {
            return ['status' => 'RECENTLY_CHECKED', 'message' => 'Pengecekan terakhir masih dalam 24 jam.', 'match' => $this->getRealizationMatch($referralId)];
        }

        $baseUrl = rtrim(trim((string)env('BANK_API_BASE_URL', env('SSO_API_BASE', ''))), '/');
        $app = trim((string)env('BANK_API_APP', env('SSO_APP_CODE', '')));
        $appToken = trim((string)env('BANK_API_APP_TOKEN', env('SSO_APP_TOKEN', '')));
        if ($baseUrl === '' || !filter_var($baseUrl, FILTER_VALIDATE_URL) || $app === '' || $appToken === '') {
            return ['status' => 'ERROR', 'message' => 'Koneksi Bank API belum dikonfigurasi di server Visitin.', 'match' => null];
        }
        if ($token === '' || $token === 'session-authenticated') {
            return ['status' => 'ERROR', 'message' => 'Token pegawai tidak tersedia untuk Bank API.', 'match' => null];
        }

        $url = $baseUrl . '/api/v1/visitin/check-realisasi-kredit?' . http_build_query([
            'no_rekening' => $accountNo,
            'page' => '1',
            'limit' => '20',
        ], '', '&', PHP_QUERY_RFC3986);
        try {
            $response = httpRequest('GET', $url, null, [
                'App: ' . $app,
                'X-App-Token: ' . $appToken,
                'Authorization: Bearer ' . $token,
            ]);
        } catch (Throwable $error) {
            error_log('Visitin credit realization check failed for referral ' . $referralId . ': ' . $error->getMessage());
            return ['status' => 'ERROR', 'message' => 'Bank API belum dapat dihubungi. Pengecekan akan dicoba lagi.', 'match' => null];
        }

        $httpStatus = (int)($response['status'] ?? 0);
        $body = is_array($response['body'] ?? null) ? $response['body'] : [];
        $bodyStatus = is_numeric($body['status'] ?? null) ? (int)$body['status'] : 0;
        if ($httpStatus !== 200 || $bodyStatus !== 200 || !is_array($body['data']['items'] ?? null)) {
            $message = trim((string)($body['message'] ?? ''));
            error_log('Visitin credit realization check returned HTTP ' . $httpStatus . ' / API ' . $bodyStatus . ' for referral ' . $referralId . ($message !== '' ? ': ' . $message : ''));
            return ['status' => 'ERROR', 'message' => 'Pengecekan ke Bank API gagal. Sistem akan mencoba lagi saat prospek dibuka kembali.', 'match' => null];
        }

        $events = [];
        $committeeTimestamp = strtotime((string)$committee['decided_at']);
        foreach ($body['data']['items'] as $item) {
            if (!is_array($item)) continue;
            $returnedAccount = trim((string)($item['no_rekening'] ?? ''));
            $returnedOffice = trim((string)($item['kode_kantor'] ?? ''));
            $code = trim((string)($item['kode_trans'] ?? ''));
            if ($returnedAccount !== $accountNo || $returnedOffice !== (string)$referral['kode_kantor']) continue;
            if (!in_array($code, ['110', '080'], true)) continue;
            $transactionValue = trim((string)($item['tgl_trans'] ?? ''));
            $transactionTimestamp = $transactionValue !== '' ? strtotime($transactionValue) : false;
            if ($transactionTimestamp === false || $committeeTimestamp === false || $transactionTimestamp <= $committeeTimestamp) continue;
            $events[] = $item;
        }
        usort($events, static fn(array $a, array $b): int => strcmp((string)($b['tgl_trans'] ?? ''), (string)($a['tgl_trans'] ?? '')));
        $matchedEvent = $events[0] ?? null;

        if ($matchedEvent === null) {
            $markChecked = $this->db->prepare('UPDATE credit_referrals SET realization_checked_at = NOW(), updated_at = NOW() WHERE id = :id AND realization_account_no = :account_no AND final_outcome IS NULL');
            $markChecked->execute([':id' => $referralId, ':account_no' => $accountNo]);
            return ['status' => 'NOT_FOUND', 'message' => 'Realisasi belum ditemukan. Sistem akan mengecek lagi setelah 24 jam.', 'match' => null];
        }

        $eventOffice = trim((string)($matchedEvent['kode_kantor'] ?? ''));
        $eventAccount = trim((string)($matchedEvent['no_rekening'] ?? ''));
        $eventCode = trim((string)($matchedEvent['kode_trans'] ?? ''));
        $eventAt = trim((string)($matchedEvent['tgl_trans'] ?? ''));
        $eventDate = trim((string)($matchedEvent['tanggal_realisasi'] ?? ''));
        $amount = $matchedEvent['realisasi_pokok'] ?? null;
        $amount = is_scalar($amount) && is_numeric((string)$amount) ? (string)$amount : null;
        $productCode = trim((string)($matchedEvent['kode_produk'] ?? '')) ?: null;
        $productName = trim((string)($matchedEvent['nama_produk'] ?? '')) ?: null;
        $aoName = trim((string)($matchedEvent['nama_ao'] ?? '')) ?: null;
        $aoId = trim((string)($matchedEvent['id_peg'] ?? '')) ?: null;

        try {
            $this->db->beginTransaction();
            $finalize = $this->db->prepare("UPDATE credit_referrals SET realization_checked_at = NOW(), final_outcome = 'KREDIT_TERJADI', final_note = NULL, finalized_at = NOW(), updated_at = NOW() WHERE id = :id AND realization_account_no = :account_no AND final_outcome IS NULL");
            $finalize->execute([':id' => $referralId, ':account_no' => $accountNo]);
            if ($finalize->rowCount() !== 1) {
                $this->db->rollBack();
                $latest = $this->getReferral($referralId);
                return ['status' => !empty($latest['final_outcome']) ? 'FINALIZED' : 'ERROR', 'message' => !empty($latest['final_outcome']) ? 'Prospek sudah ditutup.' : 'Data prospek berubah saat pengecekan.', 'match' => $this->getRealizationMatch($referralId)];
            }
            $saveMatch = $this->db->prepare('INSERT INTO credit_referral_realization_matches
                (referral_id, kode_kantor, no_rekening, kode_trans, tanggal_realisasi, tgl_trans, realisasi_pokok, kode_produk, nama_produk, nama_ao, id_peg, matched_at)
                VALUES (:referral_id, :kode_kantor, :no_rekening, :kode_trans, :tanggal_realisasi, :tgl_trans, :realisasi_pokok, :kode_produk, :nama_produk, :nama_ao, :id_peg, NOW())
                ON DUPLICATE KEY UPDATE kode_kantor = VALUES(kode_kantor), no_rekening = VALUES(no_rekening), kode_trans = VALUES(kode_trans), tanggal_realisasi = VALUES(tanggal_realisasi), tgl_trans = VALUES(tgl_trans), realisasi_pokok = VALUES(realisasi_pokok), kode_produk = VALUES(kode_produk), nama_produk = VALUES(nama_produk), nama_ao = VALUES(nama_ao), id_peg = VALUES(id_peg), matched_at = NOW()');
            $saveMatch->execute([
                ':referral_id' => $referralId,
                ':kode_kantor' => $eventOffice,
                ':no_rekening' => $eventAccount,
                ':kode_trans' => $eventCode,
                ':tanggal_realisasi' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $eventDate) ? $eventDate : null,
                ':tgl_trans' => date('Y-m-d H:i:s', (int)strtotime($eventAt)),
                ':realisasi_pokok' => $amount,
                ':kode_produk' => $productCode,
                ':nama_produk' => $productName,
                ':nama_ao' => $aoName,
                ':id_peg' => $aoId,
            ]);
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            error_log('Visitin credit realization finalize failed for referral ' . $referralId . ': ' . $error->getMessage());
            return ['status' => 'ERROR', 'message' => 'Realisasi ditemukan, tetapi closing otomatis gagal disimpan.', 'match' => null];
        }

        return ['status' => 'MATCHED', 'message' => 'Realisasi cocok. Prospek ditutup otomatis sebagai Kredit terjadi.', 'match' => $this->getRealizationMatch($referralId)];
    }

    public function saveRealizationAccount(array $input, string $token): void
    {
        $user = $this->actor();
        $referralId = (int)($input['referral_id'] ?? 0);
        if ($referralId < 1) sendResponse(400, 'ID referal tidak valid.', null);
        $referral = $this->requireReferralAccess($referralId, $user);
        $this->requireAssignedAo($referral, $user, 'can_follow_up_credit_pipeline');
        if (($referral['rac_result'] ?? '') !== 'LOLOS' || !empty($referral['final_outcome'])) {
            sendResponse(400, 'Nomor rekening hanya dapat dicatat pada prospek pipeline yang masih aktif.', null);
        }
        $committee = $this->db->prepare("SELECT decision FROM credit_referral_pipeline_decisions WHERE referral_id = :id AND phase = 'KOMITE' LIMIT 1");
        $committee->execute([':id' => $referralId]);
        if ($committee->fetchColumn() !== 'LOLOS') sendResponse(400, 'Hasil komite harus lolos sebelum nomor rekening dicatat.', null);
        $accountNo = trim((string)($input['no_rekening'] ?? ''));
        if ($accountNo === '' || strlen($accountNo) > 50 || preg_match('/[\x00-\x20]/', $accountNo)) {
            sendResponse(400, 'Nomor rekening wajib diisi tanpa spasi dan maksimal 50 karakter.', null);
        }
        $mode = $this->creditRealizationMode();
        if ($mode === 'NONAKTIF') sendResponse(409, 'Pengecekan realisasi kredit sedang nonaktif.', null);
        if ($mode === 'UJI_COBA') {
            $scenario = trim((string)($input['simulation_scenario'] ?? 'MATCH_110'));
            $simulation = match ($scenario) {
                'MATCH_110' => ['status' => 'SIMULATED_MATCH', 'match' => ['kode_kantor' => (string)$referral['kode_kantor'], 'no_rekening' => $accountNo, 'kode_trans' => '110', 'tanggal_realisasi' => date('Y-m-d'), 'tgl_trans' => date('Y-m-d H:i:s'), 'realisasi_pokok' => '125000000.00', 'kode_produk' => 'SIM-110', 'nama_produk' => 'Produk simulasi', 'nama_ao' => (string)($user['full_name'] ?? 'AO simulasi'), 'id_peg' => (string)($user['employee_id'] ?? ''), 'matched_at' => date('Y-m-d H:i:s')]],
                'MATCH_080' => ['status' => 'SIMULATED_MATCH', 'match' => ['kode_kantor' => (string)$referral['kode_kantor'], 'no_rekening' => $accountNo, 'kode_trans' => '080', 'tanggal_realisasi' => date('Y-m-d'), 'tgl_trans' => date('Y-m-d H:i:s'), 'realisasi_pokok' => '75000000.00', 'kode_produk' => 'SIM-080', 'nama_produk' => 'Produk simulasi', 'nama_ao' => (string)($user['full_name'] ?? 'AO simulasi'), 'id_peg' => (string)($user['employee_id'] ?? ''), 'matched_at' => date('Y-m-d H:i:s')]],
                'API_ERROR' => ['status' => 'SIMULATED_ERROR', 'match' => null],
                'NO_MATCH' => ['status' => 'SIMULATED_NOT_FOUND', 'match' => null],
                default => null,
            };
            if ($simulation === null) sendResponse(422, 'Skenario simulasi tidak valid.', null);
            sendResponse(200, 'Hasil simulasi. Tidak ada data prospek yang diubah.', [
                'no_rekening' => $accountNo,
                'realization_checked_at' => null,
                'realization_match' => $simulation['match'],
                'check_status' => $simulation['status'],
                'simulation' => true,
            ]);
        }
        $duplicate = $this->db->prepare('SELECT id FROM credit_referrals WHERE kode_kantor = :office AND realization_account_no = :account_no AND id <> :id AND final_outcome IS NULL LIMIT 1');
        $duplicate->execute([':office' => (string)$referral['kode_kantor'], ':account_no' => $accountNo, ':id' => $referralId]);
        if ($duplicate->fetchColumn()) sendResponse(409, 'Nomor rekening sudah tertaut ke prospek aktif lain di kantor ini.', null);

        $save = $this->db->prepare('UPDATE credit_referrals SET realization_account_no = :account_no, realization_checked_at = NULL, updated_at = NOW() WHERE id = :id AND final_outcome IS NULL');
        $save->execute([':account_no' => $accountNo, ':id' => $referralId]);
        $check = $this->checkCreditRealization($referralId, $token, true);
        $referral = $this->getReferral($referralId);
        sendResponse(200, $check['message'], [
            'no_rekening' => (string)($referral['realization_account_no'] ?? ''),
            'realization_checked_at' => $referral['realization_checked_at'] ?? null,
            'realization_match' => $check['match'],
            'check_status' => $check['status'],
        ]);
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
            foreach (['submitted_by', 'approved_by'] as $field) {
                $id = trim((string)($row['collection_package'][$field] ?? ''));
                if ($id !== '') $ids[$id] = true;
            }
            foreach ($row['collection_items'] ?? [] as $item) {
                foreach (['updated_by', 'reviewed_by'] as $field) {
                    $id = trim((string)($item[$field] ?? ''));
                    if ($id !== '') $ids[$id] = true;
                }
            }
            foreach (['pipeline_analysis', 'pipeline_committee'] as $documentKey) {
                $id = trim((string)($row[$documentKey]['decided_by'] ?? $row[$documentKey]['uploaded_by'] ?? ''));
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
            if (isset($row['collection_package'])) {
                $row['collection_package']['submitted_by_name'] = $names[$row['collection_package']['submitted_by'] ?? ''] ?? null;
                $row['collection_package']['approved_by_name'] = $names[$row['collection_package']['approved_by'] ?? ''] ?? null;
            }
            if (isset($row['collection_items'])) {
                foreach ($row['collection_items'] as &$item) {
                    $item['updated_by_name'] = $names[$item['updated_by'] ?? ''] ?? null;
                    $item['reviewed_by_name'] = $names[$item['reviewed_by'] ?? ''] ?? null;
                }
                unset($item);
            }
            foreach (['pipeline_analysis', 'pipeline_committee'] as $documentKey) {
                if (isset($row[$documentKey])) $row[$documentKey]['decided_by_name'] = $names[$row[$documentKey]['decided_by'] ?? $row[$documentKey]['uploaded_by'] ?? ''] ?? null;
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
                'can_view_pipeline_recommendations' => !empty($access['can_view_credit_pipeline_recommendations']),
                'can_view_agenda' => !empty($access['can_view_credit_agenda']),
                'can_assign' => !empty($access['can_assign_credit_referral']),
                'can_manage_products' => !empty($access['can_manage_credit_products']),
                'can_initial_follow_up' => !empty($access['can_follow_up_credit_initial']),
                'can_decide_rac' => !empty($access['can_decide_credit_rac']),
                'can_pipeline_follow_up' => !empty($access['can_follow_up_credit_pipeline']),
                'can_finalize_pipeline' => !empty($access['can_finalize_credit_pipeline']),
                'can_decide_pipeline' => !empty($access['can_upload_credit_pipeline_documents']),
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

    public function productRequirements(array $params): void
    {
        $this->actor();
        $productId = max(0, (int)($params['product_id'] ?? 0));
        if ($productId < 1) sendResponse(400, 'Produk tidak valid.', null);
        $stmt = $this->db->prepare('SELECT id, product_id, requirement_name, requirement_type, guidance, is_required, sort_order, is_active FROM credit_product_requirements WHERE product_id = :id ORDER BY sort_order, id');
        $stmt->execute([':id' => $productId]);
        sendResponse(200, 'Persyaratan produk berhasil dimuat.', $stmt->fetchAll(PDO::FETCH_ASSOC));
    }

    public function saveProductRequirement(array $input): void
    {
        $user = $this->actor();
        if (!$this->hasAccess($user, 'can_manage_credit_products')) sendResponse(403, 'Anda tidak memiliki izin mengelola persyaratan produk.', null);
        $id = filter_var($input['id'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: null;
        $productId = max(0, (int)($input['product_id'] ?? 0));
        $name = trim((string)($input['requirement_name'] ?? ''));
        $type = strtoupper(trim((string)($input['requirement_type'] ?? 'BERKAS')));
        $guidance = trim((string)($input['guidance'] ?? ''));
        if ($productId < 1 || $name === '' || strlen($name) > 150 || !in_array($type, ['BERKAS', 'DATA'], true)) sendResponse(400, 'Nama, jenis, dan produk persyaratan wajib valid.', null);
        $product = $this->db->prepare('SELECT id FROM credit_products WHERE id = :id');
        $product->execute([':id' => $productId]);
        if (!$product->fetchColumn()) sendResponse(404, 'Produk tidak ditemukan.', null);
        $required = empty($input['is_required']) ? 0 : 1;
        $active = empty($input['is_active']) ? 0 : 1;
        if ($id) {
            $stmt = $this->db->prepare('UPDATE credit_product_requirements SET requirement_name = :name, requirement_type = :type, guidance = :guidance, is_required = :required, is_active = :active, updated_at = NOW() WHERE id = :id AND product_id = :product');
            $stmt->execute([':name' => $name, ':type' => $type, ':guidance' => $guidance ?: null, ':required' => $required, ':active' => $active, ':id' => $id, ':product' => $productId]);
        } else {
            $orderStmt = $this->db->prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 FROM credit_product_requirements WHERE product_id = :product');
            $orderStmt->execute([':product' => $productId]);
            $sortOrder = (int)$orderStmt->fetchColumn();
            $stmt = $this->db->prepare('INSERT INTO credit_product_requirements (product_id, requirement_name, requirement_type, guidance, is_required, sort_order, is_active, created_by) VALUES (:product, :name, :type, :guidance, :required, :sort, :active, :by)');
            $stmt->execute([':product' => $productId, ':name' => $name, ':type' => $type, ':guidance' => $guidance ?: null, ':required' => $required, ':sort' => $sortOrder, ':active' => $active, ':by' => (string)$user['employee_id']]);
            $id = (int)$this->db->lastInsertId();
        }
        $stmt = $this->db->prepare('SELECT id, product_id, requirement_name, requirement_type, guidance, is_required, sort_order, is_active FROM credit_product_requirements WHERE id = :id');
        $stmt->execute([':id' => $id]);
        sendResponse(200, 'Persyaratan produk disimpan.', $stmt->fetch(PDO::FETCH_ASSOC));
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
            $normalizedAmount = $this->normalizeCreditAmount($amountInput);
            if ($normalizedAmount === null) sendResponse(400, 'Perkiraan kebutuhan kredit tidak valid.', null);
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

        $sql = 'SELECT r.*, k.nama_kantor, rk.nama_kantor AS referrer_branch_name, cp.product_name AS collection_product_name, cp.submitted_at AS collection_submitted_at, cp.approved_at AS collection_approved_at, (SELECT COUNT(*) FROM credit_referral_collection_items ci WHERE ci.referral_id = r.id) AS collection_item_count FROM credit_referrals r LEFT JOIN credit_referral_collection_packages cp ON cp.referral_id = r.id LEFT JOIN kode_kantor k ON k.kode_kantor COLLATE utf8mb4_unicode_ci = r.kode_kantor COLLATE utf8mb4_unicode_ci LEFT JOIN kode_kantor rk ON rk.kode_kantor COLLATE utf8mb4_unicode_ci = r.referrer_office_code COLLATE utf8mb4_unicode_ci WHERE 1=1';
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
        } elseif ($this->hasAccess($user, 'can_assign_credit_referral') || $this->hasAccess($user, 'can_decide_credit_rac')) {
            $officeCode = trim((string)($user['kode_kantor'] ?? ''));
            if ($officeCode !== '' && $officeCode !== '000') {
                $sql .= ' AND r.kode_kantor = :review_office';
                $bind[':review_office'] = $officeCode;
            } else {
                $sql .= ' AND r.referrer_id = :review_referrer';
                $bind[':review_referrer'] = $user['employee_id'];
            }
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

    public function pipelineRecommendations(array $query, string $token): void
    {
        $user = $this->actor();
        if (!$this->hasAccess($user, 'can_view_credit_pipeline_recommendations')) sendResponse(403, 'Akun ini belum memiliki akses ke Rekomendasi Pipeline.', null);
        $closingDate = trim((string)($query['closing_date'] ?? ''));
        $actualDate = trim((string)($query['actual_date'] ?? ''));
        $dateIsValid = static function (string $value): bool {
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) return false;
            $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
            $errors = DateTimeImmutable::getLastErrors();
            return $date instanceof DateTimeImmutable
                && ($errors === false || ($errors['warning_count'] === 0 && $errors['error_count'] === 0))
                && $date->format('Y-m-d') === $value;
        };
        if (!$dateIsValid($closingDate) || substr($closingDate, 5) !== '12-31') sendResponse(400, 'Tanggal closing wajib 31 Desember dalam format YYYY-MM-DD.', null);
        if ($actualDate !== '' && (!$dateIsValid($actualDate) || $actualDate < $closingDate)) sendResponse(400, 'Tanggal actual tidak valid atau lebih awal dari closing.', null);
        $breakdownBy = strtoupper(trim((string)($query['breakdown_by'] ?? 'CABANG')));
        if (!in_array($breakdownBy, ['CABANG', 'KANKAS', 'AO'], true)) sendResponse(400, 'Breakdown harus CABANG, KANKAS, atau AO.', null);
        $collectibility = strtoupper(str_replace(' ', '', trim((string)($query['kolektibilitas'] ?? 'L,DP'))));
        $collectibilityParts = array_values(array_unique(array_filter(explode(',', $collectibility))));
        if (!$collectibilityParts || array_diff($collectibilityParts, ['L', 'DP'])) sendResponse(400, 'Kolektibilitas hanya boleh L dan/atau DP.', null);
        $officeCode = trim((string)($query['kode_kantor'] ?? ''));
        if ($officeCode !== '' && !preg_match('/^(000|00[1-9]|01[0-9]|02[0-8])$/', $officeCode)) sendResponse(400, 'Kode kantor harus 000 atau kode kantor 001–028.', null);
        if ($token === '' || $token === 'session-authenticated') sendResponse(401, 'Token pegawai tidak tersedia untuk Bank API.', null);

        $baseUrl = rtrim(trim((string)env('BANK_API_BASE_URL', env('SSO_API_BASE', ''))), '/');
        $app = trim((string)env('BANK_API_APP', env('SSO_APP_CODE', '')));
        $appToken = trim((string)env('BANK_API_APP_TOKEN', env('SSO_APP_TOKEN', '')));
        if ($baseUrl === '' || !filter_var($baseUrl, FILTER_VALIDATE_URL) || $app === '' || $appToken === '') {
            sendResponse(503, 'Koneksi Bank API belum dikonfigurasi di server Visitin.', null);
        }
        $params = [
            'closing_date' => $closingDate,
            'breakdown_by' => $breakdownBy,
            'kolektibilitas' => implode(',', $collectibilityParts),
        ];
        if ($actualDate !== '') $params['actual_date'] = $actualDate;
        if ($officeCode !== '') $params['kode_kantor'] = $officeCode;
        try {
            $response = httpRequest('GET', $baseUrl . '/api/v1/visitin/pipeline/rekomendasi?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986), null, [
                'App: ' . $app,
                'X-App-Token: ' . $appToken,
                'Authorization: Bearer ' . $token,
                'Accept: application/json',
            ]);
        } catch (Throwable $error) {
            error_log('Visitin pipeline recommendation API failed: ' . $error->getMessage());
            sendResponse(503, 'Bank API rekomendasi pipeline belum dapat dihubungi.', null);
        }
        $httpStatus = (int)($response['status'] ?? 0);
        $body = is_array($response['body'] ?? null) ? $response['body'] : [];
        $bodyStatus = is_numeric($body['status'] ?? null) ? (int)$body['status'] : 0;
        if ($httpStatus < 200 || $httpStatus >= 300 || $bodyStatus < 200 || $bodyStatus >= 300 || !is_array($body['data'] ?? null)) {
            $message = trim((string)($body['message'] ?? ''));
            error_log('Visitin pipeline recommendation API returned HTTP ' . $httpStatus . ' / API ' . $bodyStatus . ($message !== '' ? ': ' . $message : ''));
            $effectiveStatus = $bodyStatus >= 400 ? $bodyStatus : $httpStatus;
            $status = in_array($effectiveStatus, [400, 401, 403, 404], true) ? $effectiveStatus : ($effectiveStatus >= 500 || $effectiveStatus === 0 ? 503 : 502);
            sendResponse($status, $message !== '' ? $message : 'Data rekomendasi pipeline gagal dimuat dari Bank API.', null);
        }
        sendResponse(200, trim((string)($body['message'] ?? 'Data rekomendasi pipeline berhasil dimuat.')), $body['data']);
    }

    private function statusLabel(array $referral): string
    {
        if (($referral['final_outcome'] ?? '') === 'KREDIT_TERJADI') return 'KREDIT_TERJADI';
        if (($referral['final_outcome'] ?? '') === 'TIDAK_MENJADI_KREDIT') return 'TIDAK_MENJADI_KREDIT';
        if (($referral['rac_result'] ?? '') === 'TIDAK_LOLOS') return 'RAC_TIDAK_LOLOS';
        if (($referral['rac_result'] ?? '') === 'LOLOS') return 'PIPELINE';
        if (!empty($referral['collection_approved_at'])) return 'SIAP_RAC';
        if (!empty($referral['collection_submitted_at'])) return 'BERKAS_DIREVIEW';
        if (!empty($referral['collection_product_name']) || !empty($referral['collection_item_count'])) return 'PENGUMPULAN_BERKAS';
        return empty($referral['assigned_to']) ? 'MENUNGGU_PENUGASAN' : 'FOLLOW_UP_AWAL';
    }

    public function detail(array $params, string $token = ''): void
    {
        $user = $this->actor();
        $id = max(0, (int)($params['id'] ?? 0));
        if ($id < 1) sendResponse(400, 'ID referal tidak valid.', null);
        $referral = $this->getReferral($id);
        $viewPermission = ($referral['rac_result'] ?? '') === 'LOLOS' ? 'can_view_credit_pipeline' : 'can_view_credit_referrals';
        if (!$this->hasAccess($user, $viewPermission)) sendResponse(403, 'Akun ini tidak memiliki izin melihat prospek pada tahap tersebut.', null);
        if (!$this->canSeeReferral($referral, $user)) sendResponse(403, 'Anda tidak memiliki akses ke referal ini.', null);
        if ($this->isCreditAo($user)
            && (string)($referral['assigned_to'] ?? '') === (string)$user['employee_id']
            && ($referral['rac_result'] ?? '') === 'LOLOS'
            && empty($referral['final_outcome'])
            && trim((string)($referral['realization_account_no'] ?? '')) !== ''
            && $this->creditRealizationMode() === 'AKTIF') {
            $this->checkCreditRealization($id, $token, false);
            $referral = $this->getReferral($id);
        }
        $followups = $this->db->prepare('SELECT * FROM credit_referral_followups WHERE referral_id = :id ORDER BY follow_up_date DESC, id DESC');
        $followups->execute([':id' => $id]);
        $referral['follow_ups'] = $followups->fetchAll(PDO::FETCH_ASSOC);
        $photos = $this->db->prepare('SELECT id, follow_up_id, file_name FROM credit_referral_followup_photos WHERE referral_id = :id ORDER BY id');
        $photos->execute([':id' => $id]);
        $photosByFollowUp = [];
        foreach ($photos->fetchAll(PDO::FETCH_ASSOC) as $photo) $photosByFollowUp[(string)$photo['follow_up_id']][] = ['id' => (int)$photo['id'], 'file_name' => (string)$photo['file_name']];
        foreach ($referral['follow_ups'] as &$followUp) $followUp['photos'] = $photosByFollowUp[(string)$followUp['id']] ?? [];
        unset($followUp);
        $decisions = $this->db->prepare('SELECT phase, decision, decided_by, decided_at FROM credit_referral_pipeline_decisions WHERE referral_id = :id');
        $decisions->execute([':id' => $id]);
        $referral['pipeline_analysis'] = null;
        $referral['pipeline_committee'] = null;
        foreach ($decisions->fetchAll(PDO::FETCH_ASSOC) as $decision) {
            if ($decision['phase'] === 'ANALISIS') $referral['pipeline_analysis'] = $decision;
            if ($decision['phase'] === 'KOMITE') $referral['pipeline_committee'] = $decision;
        }
        $package = $this->db->prepare('SELECT p.* FROM credit_referral_collection_packages p WHERE p.referral_id = :id LIMIT 1');
        $package->execute([':id' => $id]);
        $collection = $package->fetch(PDO::FETCH_ASSOC) ?: null;
        if ($collection) {
            $items = $this->db->prepare('SELECT * FROM credit_referral_collection_items WHERE referral_id = :id ORDER BY id');
            $items->execute([':id' => $id]);
            $referral['collection_items'] = $items->fetchAll(PDO::FETCH_ASSOC);
            $referral['collection_package'] = $collection;
            $referral['collection_item_count'] = count($referral['collection_items']);
            $referral['collection_submitted_at'] = $collection['submitted_at'];
            $referral['collection_approved_at'] = $collection['approved_at'];
            $referral['collection_product_name'] = $collection['product_name'];
        } else {
            $referral['collection_items'] = [];
            $referral['collection_package'] = null;
        }
        $referral['realization_match'] = $this->getRealizationMatch($id);
        $referral['realization_mode'] = $this->creditRealizationMode();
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
        $interestStatus = $phase === 'PIPELINE' ? '' : strtoupper(trim((string)($input['interest_status'] ?? '')));
        $agreementStatus = $phase === 'PIPELINE' ? '' : strtoupper(trim((string)($input['agreement_status'] ?? '')));
        $allowedInterestStatuses = ['BERMINAT', 'MEMPERTIMBANGKAN', 'TIDAK_BERMINAT', 'BELUM_DIKETAHUI'];
        $allowedAgreementStatuses = ['BELUM_DIPUTUSKAN', 'SEPAKAT', 'TIDAK_SEPAKAT'];
        if (!in_array($method, $allowedMethods, true) || $result === '') sendResponse(400, 'Metode dan hasil follow-up wajib diisi.', null);
        if ($phase !== 'PIPELINE' && (!in_array($interestStatus, $allowedInterestStatuses, true) || !in_array($agreementStatus, $allowedAgreementStatuses, true))) {
            sendResponse(400, 'Pilih status minat dan keputusan calon debitur.', null);
        }
        $productName = trim((string)($input['product_name'] ?? ''));
        $productNameLength = function_exists('mb_strlen') ? mb_strlen($productName, 'UTF-8') : strlen($productName);
        if ($productNameLength > 150) sendResponse(400, 'Nama produk maksimal 150 karakter.', null);
        $amountInput = trim((string)($input['requested_amount'] ?? ''));
        $requestedAmount = null;
        if ($amountInput !== '') {
            $normalizedAmount = $this->normalizeCreditAmount($amountInput);
            if ($normalizedAmount === null) sendResponse(400, 'Plafond kebutuhan tidak valid.', null);
            $requestedAmount = $normalizedAmount . '.00';
        }
        $pipelineIssue = trim((string)($input['pipeline_issue'] ?? ''));
        if (strlen($pipelineIssue) > 2000) sendResponse(400, 'Catatan kendala maksimal 2000 karakter.', null);
        $photos = $input['photos'] ?? [];
        if (!is_array($photos) || count($photos) > 3) sendResponse(400, 'Maksimal 3 foto survey untuk satu follow-up.', null);
        if ($photos && ($phase !== 'PIPELINE' || $method !== 'KUNJUNGAN')) sendResponse(400, 'Foto hanya dapat dilampirkan pada kunjungan di fase pipeline.', null);
        $validatedPhotos = [];
        $totalPhotoBytes = 0;
        foreach ($photos as $photo) {
            if (!is_array($photo)) sendResponse(400, 'Format foto survey tidak valid.', null);
            $mime = strtolower(trim((string)($photo['mime_type'] ?? '')));
            if (!in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) sendResponse(400, 'Foto survey harus berupa JPG, PNG, atau WebP.', null);
            $encoded = (string)($photo['data_url'] ?? '');
            $payload = preg_replace('/^data:[^;]+;base64,/', '', $encoded) ?? '';
            $binary = base64_decode($payload, true);
            if (!is_string($binary) || strlen($binary) > 1300000) sendResponse(400, 'Ukuran foto survey melebihi batas setelah dikompresi.', null);
            $actualMime = (new finfo(FILEINFO_MIME_TYPE))->buffer($binary);
            if ($actualMime !== $mime) sendResponse(400, 'Jenis file foto tidak cocok dengan isi file.', null);
            $totalPhotoBytes += strlen($binary);
            if ($totalPhotoBytes > 3900000) sendResponse(400, 'Total ukuran foto survey terlalu besar.', null);
            $name = trim((string)($photo['file_name'] ?? 'Foto survey.jpg'));
            $name = preg_replace('/[\x00-\x1F\x7F]/u', '', $name) ?: 'Foto survey.jpg';
            $validatedPhotos[] = ['binary' => $binary, 'mime' => $mime, 'name' => function_exists('mb_substr') ? mb_substr($name, 0, 200, 'UTF-8') : substr($name, 0, 200)];
        }
        $stmt = $this->db->prepare('INSERT INTO credit_referral_followups
            (referral_id, follow_up_date, method, phase, result, interest_status, product_name, agreement_status, requested_amount, next_step, next_follow_up_date, pipeline_issue, created_by)
            VALUES (:id, :date, :method, :phase, :result, :interest_status, :product_name, :agreement_status, :requested_amount, :step, :next_date, :pipeline_issue, :by)');
        $savedFiles = [];
        $followUpId = 0;
        try {
            $this->db->beginTransaction();
            $stmt->execute([
                ':id' => $id,
                ':date' => $input['follow_up_date'] ?? date('Y-m-d'),
                ':method' => $method,
                ':phase' => $phase,
                ':result' => $result,
                ':interest_status' => $phase === 'PIPELINE' ? null : $interestStatus,
                ':product_name' => $phase === 'PIPELINE' ? null : ($productName !== '' ? $productName : null),
                ':agreement_status' => $phase === 'PIPELINE' ? null : $agreementStatus,
                ':requested_amount' => $phase === 'PIPELINE' ? null : $requestedAmount,
                ':step' => trim((string)($input['next_step'] ?? '')) ?: null,
                ':next_date' => trim((string)($input['next_follow_up_date'] ?? '')) ?: null,
                ':pipeline_issue' => $phase === 'PIPELINE' && $pipelineIssue !== '' ? $pipelineIssue : null,
                ':by' => $user['employee_id'],
            ]);
            $followUpId = (int)$this->db->lastInsertId();
            if ($validatedPhotos) {
                $folder = __DIR__ . '/../../uploads/credit_followup';
                if (!is_dir($folder) && !mkdir($folder, 0755, true) && !is_dir($folder)) throw new RuntimeException('Folder foto survey tidak dapat dibuat.');
                $photoInsert = $this->db->prepare('INSERT INTO credit_referral_followup_photos (referral_id, follow_up_id, file_path, file_name, created_by) VALUES (:referral_id, :follow_up_id, :path, :name, :by)');
                foreach ($validatedPhotos as $photo) {
                    $extension = match ($photo['mime']) { 'image/jpeg' => 'jpg', 'image/png' => 'png', default => 'webp' };
                    $storedName = 'followup_' . $id . '_' . $followUpId . '_' . bin2hex(random_bytes(8)) . '.' . $extension;
                    $absolutePath = $folder . '/' . $storedName;
                    if (file_put_contents($absolutePath, $photo['binary']) === false) throw new RuntimeException('Foto survey gagal disimpan.');
                    $savedFiles[] = $absolutePath;
                    $photoInsert->execute([':referral_id' => $id, ':follow_up_id' => $followUpId, ':path' => 'uploads/credit_followup/' . $storedName, ':name' => $photo['name'], ':by' => $user['employee_id']]);
                }
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            foreach ($savedFiles as $file) if (is_file($file)) @unlink($file);
            error_log('Credit pipeline follow-up save failed: ' . $error->getMessage());
            sendResponse(500, 'Follow-up atau foto survey gagal disimpan.', null);
        }
        sendResponse(201, 'Follow-up berhasil disimpan.', ['id' => $followUpId]);
    }

    public function completeSurvey(array $input): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        $this->requireAssignedAo($referral, $user, 'can_follow_up_credit_pipeline');
        if (($referral['rac_result'] ?? '') !== 'LOLOS' || !empty($referral['final_outcome'])) sendResponse(400, 'Fase survei hanya dapat diakhiri pada prospek pipeline yang masih aktif.', null);
        if (!empty($referral['survey_completed_at'])) sendResponse(409, 'Fase survei sudah diakhiri.', null);
        $followUps = $this->db->prepare("SELECT COUNT(*) FROM credit_referral_followups WHERE referral_id = :id AND phase = 'PIPELINE'");
        $followUps->execute([':id' => $id]);
        if ((int)$followUps->fetchColumn() < 1) sendResponse(400, 'Catat minimal satu tindak lanjut pipeline sebelum mengakhiri fase survei.', null);
        $update = $this->db->prepare('UPDATE credit_referrals SET survey_completed_at = NOW(), survey_completed_by = :by, updated_at = NOW() WHERE id = :id AND survey_completed_at IS NULL');
        $update->execute([':by' => $user['employee_id'], ':id' => $id]);
        if ($update->rowCount() !== 1) sendResponse(409, 'Fase survei sudah diakhiri oleh pengguna lain.', null);
        sendResponse(200, 'Fase survei diakhiri. AO dapat melanjutkan proses pipeline kredit.', null);
    }

    private function removePipelineDocumentFile(?string $relativePath): void
    {
        if (!$relativePath) return;
        foreach (['credit_pipeline_analysis', 'credit_pipeline_committee'] as $folderKey) {
            $prefix = 'uploads/' . $folderKey . '/';
            if (!str_starts_with($relativePath, $prefix)) continue;
            $root = realpath(__DIR__ . '/../../uploads/' . $folderKey);
            $path = realpath(__DIR__ . '/../../' . $relativePath);
            if ($root && $path && str_starts_with($path, $root . DIRECTORY_SEPARATOR) && is_file($path)) @unlink($path);
            return;
        }
    }

    public function savePipelineDecision(array $input): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        if ($this->isCreditAo($user) || !$this->hasAccess($user, 'can_upload_credit_pipeline_documents') || !$this->canSeeBranch($user, (string)$referral['kode_kantor'])) {
            sendResponse(403, 'Akun ini tidak memiliki izin mencatat keputusan pipeline kredit.', null);
        }
        if (($referral['rac_result'] ?? '') !== 'LOLOS' || empty($referral['survey_completed_at']) || !empty($referral['final_outcome'])) {
            sendResponse(400, 'Keputusan pipeline tersedia setelah survei selesai pada pipeline yang aktif.', null);
        }
        $phase = strtoupper(trim((string)($input['phase'] ?? '')));
        $decision = strtoupper(trim((string)($input['decision'] ?? '')));
        if (!in_array($phase, ['ANALISIS', 'KOMITE'], true)) sendResponse(400, 'Pilih tahap analisis atau komite.', null);
        if (!in_array($decision, ['LOLOS', 'TIDAK_LOLOS'], true)) sendResponse(400, 'Pilih keputusan lolos atau tidak lolos.', null);

        $analysis = $this->db->prepare("SELECT decision FROM credit_referral_pipeline_decisions WHERE referral_id = :id AND phase = 'ANALISIS' LIMIT 1");
        $analysis->execute([':id' => $id]);
        $analysisDecision = $analysis->fetchColumn();
        if ($phase === 'ANALISIS' && empty($referral['survey_completed_at'])) sendResponse(400, 'Survei AO harus selesai sebelum hasil analisis dicatat.', null);
        if ($phase === 'KOMITE' && $analysisDecision !== 'LOLOS') sendResponse(400, 'Hasil analisis harus lolos sebelum keputusan komite dicatat.', null);
        $existing = $this->db->prepare('SELECT decision FROM credit_referral_pipeline_decisions WHERE referral_id = :id AND phase = :phase LIMIT 1');
        $existing->execute([':id' => $id, ':phase' => $phase]);
        if ($existing->fetchColumn()) sendResponse(409, 'Keputusan tahap ini sudah dicatat.', null);

        $this->db->beginTransaction();
        try {
            $save = $this->db->prepare('INSERT INTO credit_referral_pipeline_decisions (referral_id, phase, decision, decided_by, decided_at) VALUES (:referral_id, :phase, :decision, :decided_by, NOW())');
            $save->execute([':referral_id' => $id, ':phase' => $phase, ':decision' => $decision, ':decided_by' => $user['employee_id']]);
            if ($decision === 'TIDAK_LOLOS') {
                $label = $phase === 'ANALISIS' ? 'hasil analisis' : 'hasil komite';
                $close = $this->db->prepare("UPDATE credit_referrals SET final_outcome = 'TIDAK_MENJADI_KREDIT', final_note = :note, finalized_at = NOW(), updated_at = NOW() WHERE id = :id AND final_outcome IS NULL");
                $close->execute([':note' => "Prospek tidak lolos pada {$label}.", ':id' => $id]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            if ($error instanceof PDOException && (string)$error->getCode() === '23000') sendResponse(409, 'Keputusan tahap ini sudah dicatat oleh pengguna lain.', null);
            error_log('Credit pipeline decision failed: ' . $error->getMessage());
            sendResponse(500, 'Keputusan pipeline gagal disimpan.', null);
        }
        sendResponse(200, $decision === 'LOLOS' ? 'Keputusan lolos berhasil dicatat. Prospek dapat lanjut.' : 'Keputusan tidak lolos berhasil dicatat. Pipeline prospek dihentikan.', null);
    }

    private function savePipelineDocument(array $input, string $kind): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        if (!in_array($kind, ['analysis', 'committee'], true)) sendResponse(400, 'Jenis dokumen pipeline tidak valid.', null);
        if ($this->isCreditAo($user) || !$this->hasAccess($user, 'can_upload_credit_pipeline_documents') || !$this->canSeeBranch($user, (string)$referral['kode_kantor'])) {
            sendResponse(403, 'Hanya Kabid Pemasaran atau pengguna yang diberi hak unggah dokumen pipeline yang dapat melakukan tindakan ini.', null);
        }
        if (($referral['rac_result'] ?? '') !== 'LOLOS' || empty($referral['survey_completed_at']) || !empty($referral['final_outcome'])) {
            sendResponse(400, 'Dokumen pipeline dapat diunggah setelah AO mengakhiri survei pada pipeline aktif.', null);
        }
        if ($kind === 'committee') {
            $analysis = $this->db->prepare('SELECT id FROM credit_referral_pipeline_analyses WHERE referral_id = :id ORDER BY uploaded_at DESC, id DESC LIMIT 1');
            $analysis->execute([':id' => $id]);
            if (!$analysis->fetchColumn()) sendResponse(400, 'Unggah hasil analisis terlebih dahulu sebelum hasil komite.', null);
        }
        $label = $kind === 'analysis' ? 'analisis' : 'komite';
        $mime = strtolower(trim((string)($input['mime_type'] ?? '')));
        $allowed = ['application/pdf', 'image/jpeg', 'image/png'];
        if (!in_array($mime, $allowed, true)) sendResponse(400, "Hasil {$label} harus berupa PDF, JPG, atau PNG.", null);
        $payload = preg_replace('/^data:[^;]+;base64,/', '', (string)($input['file_base64'] ?? '')) ?? '';
        $binary = base64_decode($payload, true);
        if (!is_string($binary) || strlen($binary) < 1 || strlen($binary) > 8 * 1024 * 1024) sendResponse(400, "Ukuran hasil {$label} maksimal 8 MB.", null);
        $detectedMime = (new finfo(FILEINFO_MIME_TYPE))->buffer($binary);
        if ($detectedMime !== $mime) sendResponse(400, "Jenis file hasil {$label} tidak sesuai dengan isi file.", null);
        $originalName = trim((string)($input['file_name'] ?? "hasil-{$label}"));
        $safeName = preg_replace('/[\\\\\/\x00-\x1f\x7f]+/', '_', basename($originalName)) ?: "hasil-{$label}";
        $note = trim((string)($input[$kind . '_note'] ?? ''));
        if (mb_strlen($note) > 2000) sendResponse(400, "Catatan hasil {$label} maksimal 2.000 karakter.", null);
        $extension = match ($mime) { 'application/pdf' => 'pdf', 'image/jpeg' => 'jpg', default => 'png' };
        $folderKey = $kind === 'analysis' ? 'credit_pipeline_analysis' : 'credit_pipeline_committee';
        $folder = __DIR__ . '/../../uploads/' . $folderKey;
        if (!is_dir($folder) && !mkdir($folder, 0755, true) && !is_dir($folder)) sendResponse(500, "Folder hasil {$label} tidak dapat dibuat.", null);
        $storedName = 'credit_' . $kind . '_' . $id . '_' . date('YmdHis') . '_' . bin2hex(random_bytes(5)) . '.' . $extension;
        $absolutePath = $folder . '/' . $storedName;
        if (file_put_contents($absolutePath, $binary) === false) sendResponse(500, "Hasil {$label} gagal disimpan.", null);
        $relativePath = 'uploads/' . $folderKey . '/' . $storedName;
        $oldPath = null;
        $invalidatedCommitteePath = null;
        $this->db->beginTransaction();
        try {
            if ($kind === 'analysis') {
                $existing = $this->db->prepare('SELECT id, file_path FROM credit_referral_pipeline_analyses WHERE referral_id = :id ORDER BY uploaded_at DESC, id DESC LIMIT 1');
                $existing->execute([':id' => $id]);
                $current = $existing->fetch(PDO::FETCH_ASSOC);
                $oldPath = $current['file_path'] ?? null;
                if ($current) {
                    $save = $this->db->prepare('UPDATE credit_referral_pipeline_analyses SET file_path = :file_path, file_name = :file_name, mime_type = :mime_type, analysis_note = :note, uploaded_by = :uploaded_by, uploaded_at = NOW() WHERE id = :id');
                    $save->execute([':file_path' => $relativePath, ':file_name' => mb_substr($safeName, 0, 255), ':mime_type' => $mime, ':note' => $note ?: null, ':uploaded_by' => $user['employee_id'], ':id' => $current['id']]);
                    $committee = $this->db->prepare('SELECT file_path FROM credit_referral_pipeline_committees WHERE referral_id = :id LIMIT 1');
                    $committee->execute([':id' => $id]);
                    $invalidatedCommitteePath = $committee->fetchColumn() ?: null;
                    if ($invalidatedCommitteePath) $this->db->prepare('DELETE FROM credit_referral_pipeline_committees WHERE referral_id = :id')->execute([':id' => $id]);
                } else {
                    $save = $this->db->prepare('INSERT INTO credit_referral_pipeline_analyses (referral_id, file_path, file_name, mime_type, analysis_note, uploaded_by) VALUES (:referral_id, :file_path, :file_name, :mime_type, :note, :uploaded_by)');
                    $save->execute([':referral_id' => $id, ':file_path' => $relativePath, ':file_name' => mb_substr($safeName, 0, 255), ':mime_type' => $mime, ':note' => $note ?: null, ':uploaded_by' => $user['employee_id']]);
                }
            } else {
                $existing = $this->db->prepare('SELECT file_path FROM credit_referral_pipeline_committees WHERE referral_id = :id LIMIT 1');
                $existing->execute([':id' => $id]);
                $oldPath = $existing->fetchColumn() ?: null;
                $save = $this->db->prepare('INSERT INTO credit_referral_pipeline_committees (referral_id, file_path, file_name, mime_type, committee_note, uploaded_by, uploaded_at) VALUES (:referral_id, :file_path, :file_name, :mime_type, :note, :uploaded_by, NOW()) ON DUPLICATE KEY UPDATE file_path = VALUES(file_path), file_name = VALUES(file_name), mime_type = VALUES(mime_type), committee_note = VALUES(committee_note), uploaded_by = VALUES(uploaded_by), uploaded_at = NOW()');
                $save->execute([':referral_id' => $id, ':file_path' => $relativePath, ':file_name' => mb_substr($safeName, 0, 255), ':mime_type' => $mime, ':note' => $note ?: null, ':uploaded_by' => $user['employee_id']]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            if (is_file($absolutePath)) @unlink($absolutePath);
            error_log('Credit pipeline document upload failed: ' . $error->getMessage());
            sendResponse(500, "Hasil {$label} gagal disimpan.", null);
        }
        $this->removePipelineDocumentFile(is_string($oldPath) ? $oldPath : null);
        $this->removePipelineDocumentFile(is_string($invalidatedCommitteePath) ? $invalidatedCommitteePath : null);
        sendResponse(201, "Hasil {$label} berhasil diunggah.", ['id' => $kind === 'analysis' ? (int)$this->db->lastInsertId() : $id]);
    }

    public function uploadPipelineAnalysis(array $input): void
    {
        $this->savePipelineDocument($input, 'analysis');
    }

    public function uploadPipelineCommittee(array $input): void
    {
        $this->savePipelineDocument($input, 'committee');
    }

    public function pipelineAnalysisFile(array $params): void
    {
        $user = $this->actor();
        $analysisId = max(0, (int)($params['analysis_id'] ?? 0));
        $stmt = $this->db->prepare('SELECT file_path, file_name, mime_type, referral_id FROM credit_referral_pipeline_analyses WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $analysisId]);
        $analysis = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$analysis) sendResponse(404, 'Berkas hasil analisis tidak ditemukan.', null);
        $referral = $this->getReferral((int)$analysis['referral_id']);
        if (!$this->canSeeReferral($referral, $user)) sendResponse(403, 'Anda tidak memiliki akses ke hasil analisis ini.', null);
        $expectedPrefix = 'uploads/credit_pipeline_analysis/';
        if (!str_starts_with((string)$analysis['file_path'], $expectedPrefix)) sendResponse(400, 'Lokasi hasil analisis tidak valid.', null);
        $root = realpath(__DIR__ . '/../../uploads/credit_pipeline_analysis');
        $path = realpath(__DIR__ . '/../../' . $analysis['file_path']);
        if (!$root || !$path || !str_starts_with($path, $root . DIRECTORY_SEPARATOR) || !is_file($path)) sendResponse(404, 'Berkas hasil analisis tidak ditemukan.', null);
        $downloadName = preg_replace('/[\r\n"\\\\]/', '_', basename((string)$analysis['file_name'])) ?: basename($path);
        header('Content-Type: ' . (string)$analysis['mime_type']);
        header('Content-Length: ' . (string)filesize($path));
        header('Content-Disposition: inline; filename="' . $downloadName . '"');
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }

    public function pipelineCommitteeFile(array $params): void
    {
        $user = $this->actor();
        $id = max(0, (int)($params['referral_id'] ?? 0));
        $stmt = $this->db->prepare('SELECT file_path, file_name, mime_type FROM credit_referral_pipeline_committees WHERE referral_id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $committee = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$committee) sendResponse(404, 'Berkas hasil komite tidak ditemukan.', null);
        $referral = $this->getReferral($id);
        if (!$this->canSeeReferral($referral, $user)) sendResponse(403, 'Anda tidak memiliki akses ke hasil komite ini.', null);
        $expectedPrefix = 'uploads/credit_pipeline_committee/';
        if (!str_starts_with((string)$committee['file_path'], $expectedPrefix)) sendResponse(400, 'Lokasi hasil komite tidak valid.', null);
        $root = realpath(__DIR__ . '/../../uploads/credit_pipeline_committee');
        $path = realpath(__DIR__ . '/../../' . $committee['file_path']);
        if (!$root || !$path || !str_starts_with($path, $root . DIRECTORY_SEPARATOR) || !is_file($path)) sendResponse(404, 'Berkas hasil komite tidak ditemukan.', null);
        $downloadName = preg_replace('/[\r\n"\\\\]/', '_', basename((string)$committee['file_name'])) ?: basename($path);
        header('Content-Type: ' . (string)$committee['mime_type']);
        header('Content-Length: ' . (string)filesize($path));
        header('Content-Disposition: inline; filename="' . $downloadName . '"');
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }

    private function ensureCollectionPackage(array $referral, array $user): void
    {
        $existing = $this->db->prepare('SELECT referral_id FROM credit_referral_collection_packages WHERE referral_id = :id');
        $existing->execute([':id' => $referral['id']]);
        if ($existing->fetchColumn()) return;
        $followup = $this->db->prepare("SELECT product_name, requested_amount FROM credit_referral_followups WHERE referral_id = :id AND phase = 'SEBELUM_RAC' AND interest_status = 'BERMINAT' AND agreement_status = 'SEPAKAT' AND product_name IS NOT NULL AND product_name <> '' ORDER BY id DESC LIMIT 1");
        $followup->execute([':id' => $referral['id']]);
        $followupData = $followup->fetch(PDO::FETCH_ASSOC) ?: [];
        $productName = trim((string)($followupData['product_name'] ?? ''));
        if ($productName === '') sendResponse(400, 'Lengkapi minat, produk, dan keputusan sepakat pada follow-up sebelum membuka pengumpulan berkas.', null);
        $product = $this->db->prepare('SELECT id, product_name FROM credit_products WHERE product_name = :name AND is_active = 1 LIMIT 1');
        $product->execute([':name' => $productName]);
        $productRow = $product->fetch(PDO::FETCH_ASSOC) ?: null;
        if (!$productRow) sendResponse(400, 'Produk follow-up sudah tidak aktif atau tidak tersedia. Pilih produk aktif pada follow-up terbaru.', null);
        $requirementCount = $this->db->prepare('SELECT COUNT(*) FROM credit_product_requirements WHERE product_id = :product AND is_active = 1');
        $requirementCount->execute([':product' => $productRow['id']]);
        if ((int)$requirementCount->fetchColumn() < 1) sendResponse(400, 'Master produk belum memiliki checklist persyaratan. Tambahkan berkas atau data wajib terlebih dahulu.', null);
        $amount = $followupData['requested_amount'] ?: $referral['estimated_loan_amount'];
        if (!$amount || (float)$amount <= 0) sendResponse(400, 'Catat plafond kebutuhan pada follow-up sebelum mulai mengumpulkan berkas.', null);
        $this->db->beginTransaction();
        try {
            $insert = $this->db->prepare('INSERT INTO credit_referral_collection_packages (referral_id, product_id, product_name, requested_amount) VALUES (:id, :product_id, :product_name, :amount)');
            $insert->execute([':id' => $referral['id'], ':product_id' => $productRow['id'], ':product_name' => $productRow['product_name'], ':amount' => $amount]);
            $requirements = $this->db->prepare('SELECT id, requirement_name, requirement_type, guidance, is_required FROM credit_product_requirements WHERE product_id = :product AND is_active = 1 ORDER BY sort_order, id');
            $requirements->execute([':product' => $productRow['id']]);
            $addItem = $this->db->prepare('INSERT INTO credit_referral_collection_items (referral_id, source_requirement_id, requirement_name, requirement_type, guidance, is_required) VALUES (:referral, :source, :name, :type, :guidance, :required)');
            foreach ($requirements->fetchAll(PDO::FETCH_ASSOC) as $requirement) {
                $addItem->execute([':referral' => $referral['id'], ':source' => $requirement['id'], ':name' => $requirement['requirement_name'], ':type' => $requirement['requirement_type'], ':guidance' => $requirement['guidance'], ':required' => $requirement['is_required']]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $error;
        }
    }

    public function startCollection(array $input): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        $this->requireAssignedAo($referral, $user, 'can_follow_up_credit_initial');
        if (!empty($referral['rac_result']) || !empty($referral['final_outcome'])) sendResponse(400, 'Pengumpulan tidak dapat dimulai pada prospek yang sudah diputuskan.', null);
        $latest = $this->db->prepare("SELECT interest_status, product_name, agreement_status, requested_amount FROM credit_referral_followups WHERE referral_id = :id AND phase = 'SEBELUM_RAC' ORDER BY id DESC LIMIT 1");
        $latest->execute([':id' => $id]);
        $followUp = $latest->fetch(PDO::FETCH_ASSOC) ?: [];
        if (($followUp['interest_status'] ?? '') !== 'BERMINAT' || ($followUp['agreement_status'] ?? '') !== 'SEPAKAT' || trim((string)($followUp['product_name'] ?? '')) === '') {
            sendResponse(400, 'Tahap berkas terbuka setelah follow-up terbaru mencatat Berminat, produk dipilih, dan Sepakat lanjut.', null);
        }
        if (empty($followUp['requested_amount']) && (empty($referral['estimated_loan_amount']) || (float)$referral['estimated_loan_amount'] <= 0)) sendResponse(400, 'Catat plafond kebutuhan pada follow-up atau data prospek sebelum mengumpulkan berkas.', null);
        $this->ensureCollectionPackage($referral, $user);
        $this->detail(['id' => $id]);
    }

    public function updateCollectionItem(array $input): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $itemId = (int)($input['item_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        $review = in_array(strtoupper(trim((string)($input['action'] ?? ''))), ['VALID', 'PERLU_PERBAIKAN', 'TIDAK_BERLAKU'], true);
        if ($review) {
            if ($this->isCreditAo($user) || !$this->hasAccess($user, 'can_decide_credit_rac') || !$this->canSeeBranch($user, (string)$referral['kode_kantor'])) sendResponse(403, 'Hanya pejabat peninjau cabang yang dapat memeriksa berkas.', null);
        } else {
            $this->requireAssignedAo($referral, $user, 'can_follow_up_credit_initial');
        }
        $itemStmt = $this->db->prepare('SELECT * FROM credit_referral_collection_items WHERE id = :item AND referral_id = :referral LIMIT 1');
        $itemStmt->execute([':item' => $itemId, ':referral' => $id]);
        $item = $itemStmt->fetch(PDO::FETCH_ASSOC);
        if (!$item) sendResponse(404, 'Item persyaratan tidak ditemukan.', null);
        $packageStmt = $this->db->prepare('SELECT submitted_at, approved_at FROM credit_referral_collection_packages WHERE referral_id = :id');
        $packageStmt->execute([':id' => $id]);
        $package = $packageStmt->fetch(PDO::FETCH_ASSOC) ?: [];
        if (!$review && (!empty($package['approved_at']) || (!empty($package['submitted_at']) && empty($package['approved_at'])))) sendResponse(409, 'Paket berkas sedang atau sudah direview. Perubahan hanya dapat dilakukan setelah peninjau mengembalikan paket.', null);
        if ($review) {
            $action = strtoupper(trim((string)$input['action']));
            $note = trim((string)($input['review_note'] ?? ''));
            if (in_array($action, ['PERLU_PERBAIKAN', 'TIDAK_BERLAKU'], true) && $note === '') sendResponse(400, 'Alasan pengembalian atau tidak berlaku wajib ditulis.', null);
            $update = $this->db->prepare('UPDATE credit_referral_collection_items SET item_status = :status, review_note = :note, reviewed_by = :by, reviewed_at = NOW() WHERE id = :id');
            $update->execute([':status' => $action, ':note' => $note ?: null, ':by' => $user['employee_id'], ':id' => $itemId]);
            $this->db->prepare('UPDATE credit_referral_collection_packages SET submitted_at = NULL, submitted_by = NULL, returned_at = NOW(), return_note = :note WHERE referral_id = :id AND :needs_return = 1')->execute([':note' => $note ?: 'Ada berkas yang perlu diperbaiki.', ':id' => $id, ':needs_return' => $action === 'PERLU_PERBAIKAN' ? 1 : 0]);
        } else {
            $status = strtoupper(trim((string)($input['item_status'] ?? 'DITERIMA')));
            if (!in_array($status, ['DIMINTA', 'DITERIMA'], true)) sendResponse(400, 'Pilih status berkas yang valid.', null);
            $value = trim((string)($input['value_text'] ?? ''));
            $note = trim((string)($input['ao_note'] ?? ''));
            $filePath = null;
            $fileName = trim((string)($input['file_name'] ?? ''));
            if (!empty($input['file_base64'])) {
                $mime = strtolower(trim((string)($input['mime_type'] ?? '')));
                $allowed = ['application/pdf', 'image/jpeg', 'image/png'];
                if (!in_array($mime, $allowed, true)) sendResponse(400, 'Berkas harus berupa PDF, JPG, atau PNG.', null);
                $base64 = (string)$input['file_base64'];
                $payload = preg_replace('/^data:[^;]+;base64,/', '', $base64) ?? '';
                $binary = base64_decode($payload, true);
                if (!is_string($binary) || strlen($binary) > 8 * 1024 * 1024) sendResponse(400, 'Berkas maksimal 8 MB.', null);
                $extension = match ($mime) { 'application/pdf' => 'pdf', 'image/jpeg' => 'jpg', default => 'png' };
                $folder = __DIR__ . '/../../uploads/credit_collection';
                if (!is_dir($folder) && !mkdir($folder, 0755, true) && !is_dir($folder)) sendResponse(500, 'Folder upload tidak dapat dibuat.', null);
                $storedName = 'credit_' . $id . '_' . $itemId . '_' . date('YmdHis') . '_' . bin2hex(random_bytes(4)) . '.' . $extension;
                if (file_put_contents($folder . '/' . $storedName, $binary) === false) sendResponse(500, 'Berkas gagal disimpan.', null);
                $filePath = 'uploads/credit_collection/' . $storedName;
            }
            $update = $this->db->prepare('UPDATE credit_referral_collection_items SET item_status = :status, value_text = :value, file_path = COALESCE(:file_path, file_path), file_name = COALESCE(:file_name, file_name), ao_note = :note, review_note = NULL, reviewed_by = NULL, reviewed_at = NULL, updated_by = :by, updated_at = NOW() WHERE id = :id');
            $update->execute([':status' => $status, ':value' => $value ?: null, ':file_path' => $filePath, ':file_name' => $filePath ? ($fileName ?: 'berkas.' . pathinfo($filePath, PATHINFO_EXTENSION)) : null, ':note' => $note ?: null, ':by' => $user['employee_id'], ':id' => $itemId]);
        }
        sendResponse(200, 'Item pengumpulan berhasil diperbarui.', null);
    }

    public function submitCollection(array $input): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        $this->requireAssignedAo($referral, $user, 'can_follow_up_credit_initial');
        $package = $this->db->prepare('SELECT submitted_at, approved_at FROM credit_referral_collection_packages WHERE referral_id = :id');
        $package->execute([':id' => $id]);
        $current = $package->fetch(PDO::FETCH_ASSOC);
        if (!$current) sendResponse(400, 'Mulai pengumpulan berkas terlebih dahulu.', null);
        if (!empty($current['submitted_at']) && empty($current['approved_at'])) sendResponse(409, 'Paket berkas sedang direview.', null);
        $missing = $this->db->prepare("SELECT COUNT(*) FROM credit_referral_collection_items WHERE referral_id = :id AND is_required = 1 AND item_status NOT IN ('DITERIMA','VALID')");
        $missing->execute([':id' => $id]);
        if ((int)$missing->fetchColumn() > 0) sendResponse(400, 'Lengkapi dan tandai semua berkas wajib sebagai diterima sebelum mengirim review.', null);
        $update = $this->db->prepare('UPDATE credit_referral_collection_packages SET submitted_at = NOW(), submitted_by = :by, returned_at = NULL, return_note = NULL, approved_at = NULL, approved_by = NULL WHERE referral_id = :id');
        $update->execute([':by' => $user['employee_id'], ':id' => $id]);
        sendResponse(200, 'Paket berkas dikirim untuk direview.', null);
    }

    public function approveCollection(array $input): void
    {
        $user = $this->actor();
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        if ($this->isCreditAo($user) || !$this->hasAccess($user, 'can_decide_credit_rac') || !$this->canSeeBranch($user, (string)$referral['kode_kantor'])) sendResponse(403, 'Hanya pejabat peninjau cabang yang dapat menyetujui paket berkas.', null);
        $package = $this->db->prepare('SELECT submitted_at FROM credit_referral_collection_packages WHERE referral_id = :id');
        $package->execute([':id' => $id]);
        if (!$package->fetchColumn()) sendResponse(400, 'Paket pengumpulan belum dibuat.', null);
        $missing = $this->db->prepare("SELECT COUNT(*) FROM credit_referral_collection_items WHERE referral_id = :id AND is_required = 1 AND item_status NOT IN ('VALID','TIDAK_BERLAKU')");
        $missing->execute([':id' => $id]);
        if ((int)$missing->fetchColumn() > 0) sendResponse(400, 'Semua berkas wajib harus berstatus valid. Item tidak berlaku perlu diubah atau dibuat opsional oleh peninjau.', null);
        $update = $this->db->prepare('UPDATE credit_referral_collection_packages SET submitted_at = NULL, approved_at = NOW(), approved_by = :by, return_note = NULL WHERE referral_id = :id');
        $update->execute([':by' => $user['employee_id'], ':id' => $id]);
        sendResponse(200, 'Paket berkas disetujui. Prospek siap dinilai RAC.', null);
    }

    public function collectionFile(array $params): void
    {
        $user = $this->actor();
        $itemId = max(0, (int)($params['item_id'] ?? 0));
        $stmt = $this->db->prepare('SELECT i.file_path, i.file_name, i.referral_id FROM credit_referral_collection_items i WHERE i.id = :id LIMIT 1');
        $stmt->execute([':id' => $itemId]);
        $item = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$item || empty($item['file_path'])) sendResponse(404, 'Berkas tidak ditemukan.', null);
        $referral = $this->getReferral((int)$item['referral_id']);
        if (!$this->canSeeReferral($referral, $user)) sendResponse(403, 'Anda tidak memiliki akses ke berkas ini.', null);
        $expectedPrefix = 'uploads/credit_collection/';
        if (!str_starts_with((string)$item['file_path'], $expectedPrefix)) sendResponse(400, 'Lokasi berkas tidak valid.', null);
        $root = realpath(__DIR__ . '/../../uploads/credit_collection');
        $path = realpath(__DIR__ . '/../../' . $item['file_path']);
        if (!$root || !$path || !str_starts_with($path, $root . DIRECTORY_SEPARATOR) || !is_file($path)) sendResponse(404, 'Berkas tidak ditemukan.', null);
        $extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $mime = match ($extension) { 'pdf' => 'application/pdf', 'jpg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', default => 'application/octet-stream' };
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . (string)filesize($path));
        $downloadName = preg_replace('/[\r\n"\\\\]/', '_', basename((string)$item['file_name'])) ?: basename($path);
        header('Content-Disposition: inline; filename="' . $downloadName . '"');
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }

    public function followUpPhoto(array $params): void
    {
        $user = $this->actor();
        $photoId = max(0, (int)($params['photo_id'] ?? 0));
        $stmt = $this->db->prepare('SELECT file_path, file_name, referral_id FROM credit_referral_followup_photos WHERE id = :id LIMIT 1');
        $stmt->execute([':id' => $photoId]);
        $photo = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$photo) sendResponse(404, 'Foto survey tidak ditemukan.', null);
        $referral = $this->getReferral((int)$photo['referral_id']);
        if (!$this->canSeeReferral($referral, $user)) sendResponse(403, 'Anda tidak memiliki akses ke foto ini.', null);
        $expectedPrefix = 'uploads/credit_followup/';
        if (!str_starts_with((string)$photo['file_path'], $expectedPrefix)) sendResponse(400, 'Lokasi foto tidak valid.', null);
        $root = realpath(__DIR__ . '/../../uploads/credit_followup');
        $path = realpath(__DIR__ . '/../../' . $photo['file_path']);
        if (!$root || !$path || !str_starts_with($path, $root . DIRECTORY_SEPARATOR) || !is_file($path)) sendResponse(404, 'Foto survey tidak ditemukan.', null);
        $extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $mime = match ($extension) { 'jpg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', default => 'application/octet-stream' };
        header('Content-Type: ' . $mime);
        header('Content-Length: ' . (string)filesize($path));
        $downloadName = preg_replace('/[\r\n"\\\\]/', '_', basename((string)$photo['file_name'])) ?: basename($path);
        header('Content-Disposition: inline; filename="' . $downloadName . '"');
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }

    public function saveRac(array $input): void
    {
        $user = $this->actor();
        if ($this->isCreditAo($user)) sendResponse(403, 'Keputusan RAC belum dapat dilakukan oleh AO Kredit. Menunggu arahan berikutnya.', null);
        $id = (int)($input['referral_id'] ?? 0);
        $referral = $this->requireReferralAccess($id, $user);
        if (!$this->hasAccess($user, 'can_decide_credit_rac')) sendResponse(403, 'Akun ini tidak memiliki izin mencatat keputusan RAC.', null);
        if (!$this->isDeveloper($user) && !$this->canSeeBranch($user, (string)$referral['kode_kantor'])) sendResponse(403, 'Keputusan hanya dapat dicatat untuk prospek di cabang dalam cakupan Anda.', null);
        if (empty($referral['assigned_to'])) sendResponse(400, 'Prospek harus diteruskan ke AO terlebih dahulu.', null);
        if (!empty($referral['final_outcome'])) sendResponse(400, 'Penilaian RAC tidak dapat diubah setelah hasil akhir dicatat.', null);
        $result = strtoupper(trim((string)($input['rac_result'] ?? '')));
        $note = trim((string)($input['rac_note'] ?? ''));
        if (!in_array($result, ['LOLOS', 'TIDAK_LOLOS'], true)) sendResponse(400, 'Pilih hasil RAC.', null);
        if ($result === 'TIDAK_LOLOS' && $note === '') sendResponse(400, 'Catatan alasan tidak lolos RAC wajib diisi.', null);
        if (!empty($referral['rac_result'])) sendResponse(409, 'Hasil RAC sudah dicatat.', null);
        $packageReady = $this->db->prepare('SELECT approved_at FROM credit_referral_collection_packages WHERE referral_id = :id');
        $packageReady->execute([':id' => $id]);
        if (!$packageReady->fetchColumn()) sendResponse(400, 'RAC tersedia setelah paket berkas dikumpulkan dan disetujui.', null);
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
        if (empty($referral['survey_completed_at'])) sendResponse(400, 'Akhiri fase survei sebelum Closing.', null);
        $committee = $this->db->prepare("SELECT decision FROM credit_referral_pipeline_decisions WHERE referral_id = :id AND phase = 'KOMITE' LIMIT 1");
        $committee->execute([':id' => $id]);
        if ($committee->fetchColumn() !== 'LOLOS') sendResponse(400, 'Hasil komite harus lolos sebelum Closing.', null);
        $followUpCount = $this->db->prepare("SELECT COUNT(*) FROM credit_referral_followups WHERE referral_id = :id AND phase = 'PIPELINE'");
        $followUpCount->execute([':id' => $id]);
        if ((int)$followUpCount->fetchColumn() < 1) sendResponse(400, 'Catat minimal satu follow-up pipeline sebelum mengisi hasil akhir.', null);
        $outcome = strtoupper(trim((string)($input['final_outcome'] ?? '')));
        if ($outcome !== 'TIDAK_MENJADI_KREDIT') sendResponse(400, 'Status Kredit terjadi hanya ditutup otomatis dari kecocokan realisasi Bank API.', null);
        $stmt = $this->db->prepare('UPDATE credit_referrals SET final_outcome = :outcome, final_note = NULL, finalized_at = NOW(), updated_at = NOW() WHERE id = :id AND final_outcome IS NULL');
        $stmt->execute([':outcome' => $outcome, ':id' => $id]);
        if ($stmt->rowCount() !== 1) sendResponse(409, 'Hasil akhir sudah diperbarui oleh pengguna lain.', null);
        sendResponse(200, 'Hasil akhir prospek berhasil dicatat.', null);
    }
}

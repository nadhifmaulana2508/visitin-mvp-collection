<?php
declare(strict_types=1);
require_once __DIR__ . '/../helpers/collection_office_filter.php';
require_once __DIR__ . '/../helpers/audit_log.php';
require_once __DIR__ . '/../helpers/collection_visit_person_catalog.php';

class CollectionPhController
{
    private PDO $db;

    public function __construct()
    {
        $this->db = Database::getDpk();
    }

    public function exportSnapshot(array $query): void
    {
        $created = $this->queryString($query, 'created', 10);
        if (!$this->isValidDate($created)) {
            sendResponse(422, 'Tanggal Closing tidak valid.', null);
        }

        try {
            $statement = $this->db->prepare(
                'SELECT p.kode_kantor, p.nama_kantor, p.nomor_rekening, p.cif,
                        p.nomor_rekening_lama, p.nama_nasabah, p.alamat, p.desa,
                        p.kecamatan, p.kabupaten_kota, p.kode_propinsi,
                        p.tanggal_hapus_buku, p.plafond, p.jumlah_debius,
                        p.jumlah_ditagih, p.saldo_debius, s.nomor_rekening_tabungan
                 FROM collection_ph_unhandled p
                 LEFT JOIN collection_ph_savings_accounts s ON s.ph_account_id = p.id
                 WHERE p.created = :created AND p.is_current = 1
                 ORDER BY p.kode_kantor ASC, p.source_row ASC, s.nomor_rekening_tabungan ASC'
            );
            $statement->execute([':created' => $created]);
            $headers = [
                'KODE KANTOR', 'NAMA KANTOR', 'NO REKENING KREDIT', 'CIF', 'NO ALTERNATIF',
                'NAMA NASABAH', 'ALAMAT', 'DESA', 'KECAMATAN', 'KOTA KABUPATEN', 'KODE PROPINSI',
                'TGL DEBIUS', 'PLAFOND', 'JUMLAH DEBIUS', 'JUMLAH DITAGIH', 'SALDO DEBIUS',
                'NO REK TABUNGAN', 'Created',
            ];
            $worksheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                . '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                . '<sheetData>' . $this->visitRecapXlsxRow(1, $headers, true);
            $rowNumber = 1;
            foreach ($statement->fetchAll(PDO::FETCH_ASSOC) as $row) {
                $rowNumber++;
                $worksheet .= $this->visitRecapXlsxRow($rowNumber, [
                    (string) ($row['kode_kantor'] ?? ''),
                    (string) ($row['nama_kantor'] ?? ''),
                    (string) ($row['nomor_rekening'] ?? ''),
                    (string) ($row['cif'] ?? ''),
                    (string) ($row['nomor_rekening_lama'] ?? ''),
                    (string) ($row['nama_nasabah'] ?? ''),
                    (string) ($row['alamat'] ?? ''),
                    (string) ($row['desa'] ?? ''),
                    (string) ($row['kecamatan'] ?? ''),
                    (string) ($row['kabupaten_kota'] ?? ''),
                    (string) ($row['kode_propinsi'] ?? ''),
                    (string) ($row['tanggal_hapus_buku'] ?? ''),
                    (string) ($row['plafond'] ?? ''),
                    (string) ($row['jumlah_debius'] ?? ''),
                    (string) ($row['jumlah_ditagih'] ?? ''),
                    (string) ($row['saldo_debius'] ?? ''),
                    (string) ($row['nomor_rekening_tabungan'] ?? ''),
                    $created,
                ]);
            }
            $worksheet .= '</sheetData><autoFilter ref="A1:R' . $rowNumber . '"/></worksheet>';
            $xlsx = $this->buildReportXlsx('Nominatif PH', $worksheet);
            header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            header('Content-Disposition: attachment; filename="nominatif-hapus-buku-' . $created . '.xlsx"');
            header('Cache-Control: private, no-store, no-cache, must-revalidate');
            header('X-Content-Type-Options: nosniff');
            echo $xlsx;
            exit;
        } catch (Throwable $error) {
            error_log('Collection PH snapshot export failed: ' . $error->getMessage());
            sendResponse(500, 'Ekspor nominatif Closing gagal dibuat.', null);
        }
    }

    public function importSnapshotRows(array $input): void
    {
        $created = $this->inputString($input, 'created');
        $mode = $this->inputString($input, 'mode');
        $fileName = basename($this->inputString($input, 'source_file_name'));
        $sourceHash = strtolower($this->inputString($input, 'source_sha256'));
        $rawRows = $input['rows'] ?? null;
        if (!$this->isValidDate($created)) sendResponse(422, 'Tanggal Closing tidak valid.', null);
        if (!in_array($mode, ['insert_missing', 'upsert'], true)) sendResponse(422, 'Mode import tidak valid.', null);
        if ($fileName === '' || strlen($fileName) > 255 || !preg_match('/^[a-f0-9]{64}$/', $sourceHash)) {
            sendResponse(422, 'Identitas workbook tidak valid.', null);
        }
        if (!is_array($rawRows) || count($rawRows) < 1 || count($rawRows) > 1000) {
            sendResponse(422, 'Setiap batch import harus berisi 1 sampai 1.000 rekening.', null);
        }

        $rows = [];
        $seen = [];
        foreach ($rawRows as $index => $rawRow) {
            if (!is_array($rawRow)) sendResponse(422, 'Baris import tidak valid.', null);
            $office = preg_replace('/\D+/', '', $this->inputString($rawRow, 'kode_kantor')) ?? '';
            $account = trim($this->inputString($rawRow, 'nomor_rekening'));
            if ($office !== '' && strlen($office) < 3) $office = str_pad($office, 3, '0', STR_PAD_LEFT);
            if ($office === '' || $account === '' || strlen($office) > 10 || strlen($account) > 50) {
                sendResponse(422, 'Kode kantor dan nomor rekening wajib pada baris batch ' . ($index + 1) . '.', null);
            }
            $key = $office . "\0" . $account;
            if (isset($seen[$key])) sendResponse(422, 'Nomor rekening ' . $account . ' muncul lebih dari sekali dalam satu batch.', null);
            $seen[$key] = true;

            $sourceRow = filter_var($rawRow['source_row'] ?? null, FILTER_VALIDATE_INT);
            if ($sourceRow === false || $sourceRow === null || $sourceRow < 2) {
                sendResponse(422, 'Nomor baris workbook tidak valid pada rekening ' . $account . '.', null);
            }
            $date = $this->inputString($rawRow, 'tanggal_hapus_buku');
            if ($date !== '' && !$this->isValidDate($date)) {
                sendResponse(422, 'Tanggal hapus buku tidak valid pada rekening ' . $account . '.', null);
            }
            $decimalFields = ['plafond', 'jumlah_hapus_buku', 'jumlah_debius', 'jumlah_ditagih', 'saldo_debius'];
            $decimals = [];
            foreach ($decimalFields as $field) {
                $value = $this->inputString($rawRow, $field);
                if ($value !== '' && !preg_match('/^-?\d{1,18}(?:\.\d{1,2})?$/D', $value)) {
                    sendResponse(422, 'Nominal ' . $field . ' tidak valid pada rekening ' . $account . '.', null);
                }
                $decimals[$field] = $value === '' ? null : $value;
            }
            $savings = $rawRow['rekening_tabungan'] ?? [];
            if (!is_array($savings)) sendResponse(422, 'Daftar rekening tabungan tidak valid pada rekening ' . $account . '.', null);
            $savings = array_values(array_unique(array_filter(array_map(
                static fn($value): string => is_string($value) || is_numeric($value) ? trim((string) $value) : '',
                $savings
            ), static fn(string $value): bool => $value !== '')));
            $rows[] = [
                'kode_kantor' => $office,
                'nama_kantor' => $this->inputString($rawRow, 'nama_kantor') ?: null,
                'nomor_rekening' => $account,
                'cif' => $this->inputString($rawRow, 'cif') ?: null,
                'nomor_rekening_lama' => $this->inputString($rawRow, 'nomor_rekening_lama') ?: null,
                'nama_nasabah' => $this->inputString($rawRow, 'nama_nasabah') ?: null,
                'alamat' => $this->inputString($rawRow, 'alamat') ?: null,
                'desa' => $this->inputString($rawRow, 'desa') ?: null,
                'kecamatan' => $this->inputString($rawRow, 'kecamatan') ?: null,
                'kabupaten_kota' => $this->inputString($rawRow, 'kabupaten_kota') ?: null,
                'kode_propinsi' => $this->inputString($rawRow, 'kode_propinsi') ?: null,
                'tanggal_hapus_buku' => $date === '' ? null : $date,
                ...$decimals,
                'rekening_tabungan' => $savings,
                'source_row' => $sourceRow,
            ];
        }

        $insert = $this->db->prepare(
            'INSERT INTO collection_ph_unhandled (
                kode_kantor, nama_kantor, nomor_rekening, cif, nomor_rekening_lama, nama_nasabah,
                alamat, desa, kecamatan, kabupaten_kota, kode_propinsi, tanggal_hapus_buku, plafond,
                jumlah_hapus_buku, jumlah_debius, jumlah_ditagih, saldo_debius, saldo_hapus_buku,
                akumulasi_angsuran_sd_bulan_lalu, jumlah_angsuran_bulan_ini, nasabah_potensi_bayar,
                source_file_name, source_sha256, source_sheet, source_row, created, is_current, imported_at
            ) VALUES (
                :kode_kantor, :nama_kantor, :nomor_rekening, :cif, :nomor_rekening_lama, :nama_nasabah,
                :alamat, :desa, :kecamatan, :kabupaten_kota, :kode_propinsi, :tanggal_hapus_buku, :plafond,
                :jumlah_hapus_buku, :jumlah_debius, :jumlah_ditagih, :saldo_debius, :saldo_hapus_buku,
                NULL, NULL, NULL, :source_file_name, :source_sha256, :source_sheet, :source_row,
                :created, 1, CURRENT_TIMESTAMP
            )'
        );
        $update = $this->db->prepare(
            'UPDATE collection_ph_unhandled SET
                nama_kantor = :nama_kantor, cif = :cif, nomor_rekening_lama = :nomor_rekening_lama,
                nama_nasabah = :nama_nasabah, alamat = :alamat, desa = :desa, kecamatan = :kecamatan,
                kabupaten_kota = :kabupaten_kota, kode_propinsi = :kode_propinsi,
                tanggal_hapus_buku = :tanggal_hapus_buku, plafond = :plafond,
                jumlah_hapus_buku = :jumlah_hapus_buku, jumlah_debius = :jumlah_debius,
                jumlah_ditagih = :jumlah_ditagih, saldo_debius = :saldo_debius,
                saldo_hapus_buku = :saldo_hapus_buku, source_file_name = :source_file_name,
                source_sha256 = :source_sha256, source_sheet = :source_sheet, source_row = :source_row,
                is_current = 1, imported_at = CURRENT_TIMESTAMP
             WHERE id = :id'
        );
        $find = $this->db->prepare(
            'SELECT id, is_current FROM collection_ph_unhandled
             WHERE created = :created AND kode_kantor = :kode_kantor AND nomor_rekening = :nomor_rekening
             LIMIT 1 FOR UPDATE'
        );
        $deleteSavings = $this->db->prepare('DELETE FROM collection_ph_savings_accounts WHERE ph_account_id = :id');
        $insertSavings = $this->db->prepare(
            'INSERT IGNORE INTO collection_ph_savings_accounts (ph_account_id, nomor_rekening_tabungan)
             VALUES (:id, :account)'
        );
        $inserted = 0;
        $updated = 0;
        $skipped = 0;
        $this->db->beginTransaction();
        try {
            foreach ($rows as $row) {
                $find->execute([
                    ':created' => $created,
                    ':kode_kantor' => $row['kode_kantor'],
                    ':nomor_rekening' => $row['nomor_rekening'],
                ]);
                $existing = $find->fetch(PDO::FETCH_ASSOC);
                $existingId = $existing === false ? false : (int) $existing['id'];
                if ($existing !== false && (int) $existing['is_current'] === 1 && $mode === 'insert_missing') {
                    $skipped++;
                    continue;
                }
                $params = [
                    ':kode_kantor' => $row['kode_kantor'],
                    ':nama_kantor' => $row['nama_kantor'],
                    ':nomor_rekening' => $row['nomor_rekening'],
                    ':cif' => $row['cif'],
                    ':nomor_rekening_lama' => $row['nomor_rekening_lama'],
                    ':nama_nasabah' => $row['nama_nasabah'],
                    ':alamat' => $row['alamat'],
                    ':desa' => $row['desa'],
                    ':kecamatan' => $row['kecamatan'],
                    ':kabupaten_kota' => $row['kabupaten_kota'],
                    ':kode_propinsi' => $row['kode_propinsi'],
                    ':tanggal_hapus_buku' => $row['tanggal_hapus_buku'],
                    ':plafond' => $row['plafond'],
                    ':jumlah_hapus_buku' => $row['jumlah_hapus_buku'],
                    ':jumlah_debius' => $row['jumlah_debius'],
                    ':jumlah_ditagih' => $row['jumlah_ditagih'],
                    ':saldo_debius' => $row['saldo_debius'],
                    ':saldo_hapus_buku' => $row['saldo_debius'],
                    ':source_file_name' => $fileName,
                    ':source_sha256' => $sourceHash,
                    ':source_sheet' => 'Nominatif PH',
                    ':source_row' => $row['source_row'],
                ];
                if ($existingId !== false) {
                    $updateParams = $params;
                    unset($updateParams[':kode_kantor'], $updateParams[':nomor_rekening']);
                    $update->execute($updateParams + [':id' => (int) $existingId]);
                    $accountId = (int) $existingId;
                    $updated++;
                    $deleteSavings->execute([':id' => $accountId]);
                } else {
                    $insert->execute($params + [':created' => $created]);
                    $accountId = (int) $this->db->lastInsertId();
                    $inserted++;
                }
                foreach ($row['rekening_tabungan'] as $savingsAccount) {
                    $insertSavings->execute([':id' => $accountId, ':account' => $savingsAccount]);
                }
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            error_log('Collection PH snapshot import failed: ' . $error->getMessage());
            sendResponse(500, 'Batch import gagal disimpan. Data batch ini dibatalkan; batch sebelumnya yang berhasil tetap tersimpan.', null);
        }

        sendResponse(200, 'Batch nominatif Closing berhasil diproses.', [
            'inserted_count' => $inserted,
            'updated_count' => $updated,
            'skipped_count' => $skipped,
            'processed_count' => count($rows),
        ]);
    }

    public function regionOptions(array $query, array $scope): void
    {
        $officeFilters = $this->resolveOfficeFilters($query, $scope, 'p');
        $created = $this->queryString($query, 'created', 10);
        if ($created === '') $created = '2026-11-30';
        if (!$this->isValidDate($created)) {
            sendResponse(422, 'Tanggal Created tidak valid.', null);
        }

        try {
            $regions = $this->loadRegionOptions(
                $officeFilters['conditions'],
                $officeFilters['bindings'],
                $created,
                $this->queryString($query, 'kabupaten_kota', 150),
                $this->queryString($query, 'kecamatan', 150)
            );
            sendResponse(200, 'Opsi wilayah PH berhasil dimuat.', ['regions' => $regions]);
        } catch (Throwable $error) {
            error_log('Collection PH region options failed: ' . $error->getMessage());
            sendResponse(500, 'Opsi wilayah PH gagal dimuat.', null);
        }
    }

    public function mappingProgress(array $query, array $scope): void
    {
        $closingDate = $this->queryString($query, 'created', 10);
        if ($closingDate === '') $closingDate = '2026-11-30';
        if (!$this->isValidDate($closingDate)) {
            sendResponse(422, 'Tanggal Closing tidak valid.', null);
        }
        $officeFilters = $this->resolveOfficeFilters($query, $scope, 'p', $closingDate);
        $actualDate = $this->queryString($query, 'actual_date', 10);
        if ($actualDate === '') {
            $actualDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d');
        }
        if (!$this->isValidDate($actualDate) || $actualDate <= $closingDate) {
            sendResponse(422, 'Tanggal Actual harus sesudah tanggal Closing.', null);
        }
        $visitFromInput = $this->queryString($query, 'visit_from', 10);
        $defaultVisitFrom = (new DateTimeImmutable($closingDate))->modify('+1 day')->format('Y-m-d');
        $visitFrom = $visitFromInput !== '' ? $visitFromInput : $defaultVisitFrom;
        if (!$this->isValidDate($visitFrom) || $visitFrom <= $closingDate || $visitFrom > $actualDate) {
            sendResponse(422, 'Rentang tanggal kunjungan progres mapping tidak valid.', null);
        }
        $promiseDateScope = strtolower($this->queryString($query, 'promise_date_scope', 16));
        if ($promiseDateScope === '') $promiseDateScope = 'current_month';
        if (!in_array($promiseDateScope, ['current_month', 'all'], true)) {
            sendResponse(422, 'Batas tanggal janji bayar tidak valid.', null);
        }
        $search = trim($this->queryString($query, 'q', 100));
        $employeeId = $this->queryString($query, 'employee_id', 40);
        $page = $this->positiveInteger($query['page'] ?? '1', 'Halaman');
        $perPage = $this->positiveInteger($query['per_page'] ?? '25', 'Jumlah baris');
        if (!in_array($perPage, [25, 50, 100], true)) {
            sendResponse(422, 'Jumlah baris harus 25, 50, atau 100.', null);
        }
        $includeOfficeSummary = !array_key_exists('include_office_summary', $query)
            || $this->queryString($query, 'include_office_summary', 1) === '1';
        $exportInput = $this->queryString($query, 'export_xlsx', 1);
        if (!in_array($exportInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter ekspor Excel tidak valid.', null);
        }
        $exportXlsx = $exportInput === '1';
        $exportView = $this->queryString($query, 'export_view', 10);
        if ($exportView === '') $exportView = 'employee';
        if (!in_array($exportView, ['employee', 'office'], true)) {
            sendResponse(422, 'Tampilan rekap ekspor tidak valid.', null);
        }
        $mappingStatus = $this->queryString($query, 'mapping_status', 10);
        if ($mappingStatus === '') $mappingStatus = 'all';
        if (!in_array($mappingStatus, ['all', 'mapped', 'unmapped'], true)) {
            sendResponse(422, 'Status mapping tidak valid.', null);
        }
        $teamType = strtolower($this->queryString($query, 'team_type', 16));
        if ($teamType === '') {
            // Backward compatibility for bookmarked URLs using the old checkbox.
            $includeDpkInput = $this->queryString($query, 'include_dpk', 1);
            if (!in_array($includeDpkInput, ['', '0', '1'], true)) {
                sendResponse(422, 'Filter tim pengelolaan tidak valid.', null);
            }
            $teamType = $includeDpkInput === '1' ? 'all' : 'task_force';
        }
        if (!in_array($teamType, ['all', 'dpk', 'task_force'], true)) {
            sendResponse(422, 'Filter tim pengelolaan tidak valid.', null);
        }
        $includeTaskForce = $teamType !== 'dpk';
        $includeDpk = $teamType !== 'task_force' && $employeeId === '';
        $exportAllEmployees = $exportXlsx && $exportView === 'employee';
        if ($exportXlsx && $exportView === 'office') $includeOfficeSummary = true;
        $amountOfficeCodes = array_column($officeFilters['offices'], 'kode_kantor');
        if ($officeFilters['selected_office'] !== '') {
            $amountOfficeCodes = [$officeFilters['selected_office']];
        } elseif ($officeFilters['selected_korwil'] !== '') {
            $amountOfficeCodes = array_values(array_filter(
                $amountOfficeCodes,
                static fn(string $code): bool => (collectionOfficeKorwilByOfficeCode($code)['key'] ?? '') === $officeFilters['selected_korwil']
            ));
        }
        $rangeClosingDate = (new DateTimeImmutable($visitFrom))->modify('-1 day')->format('Y-m-d');
        // Amount Call follows the selected visit range; balance keeps the full
        // Closing-to-Actual period used by the existing saldo calculation.
        $amountCall = $this->ensureAmountCallCache(
            $rangeClosingDate,
            $actualDate,
            $amountOfficeCodes,
            true,
            $rangeClosingDate === $closingDate
        );
        $balanceAmountCall = $rangeClosingDate === $closingDate
            ? $amountCall
            : $this->ensureAmountCallCache($closingDate, $actualDate, $amountOfficeCodes, true, true);
        $visitStart = $visitFrom . ' 00:00:00';
        $visitEnd = (new DateTimeImmutable($actualDate))->modify('+1 day')->format('Y-m-d') . ' 00:00:00';

        $dpkMembershipCondition = 'EXISTS (SELECT 1 FROM collection_ph_dpk_accounts mapping_dpk WHERE mapping_dpk.kode_kantor = p.kode_kantor AND mapping_dpk.nomor_rekening = p.nomor_rekening)';
        $taskForceMembershipCondition = 'NOT ' . $dpkMembershipCondition;
        $teamAccountCondition = match ($teamType) {
            'dpk' => $dpkMembershipCondition,
            'task_force' => $taskForceMembershipCondition,
            default => '1 = 1',
        };
        $conditions = [...$officeFilters['conditions'], 'p.is_current = 1', 'p.created = :mapping_closing_date', 'pic.employee_id IS NOT NULL', 'TRIM(pic.employee_id) <> \'\'', $teamAccountCondition];
        if ($mappingStatus === 'unmapped') $conditions[] = '1 = 0';
        $bindings = $officeFilters['bindings'] + [':mapping_closing_date' => $closingDate];
        if ($search !== '') {
            $conditions[] = '(pic.employee_id LIKE :mapping_search_id OR pic.employee_name LIKE :mapping_search_name OR pic.employee_job_position LIKE :mapping_search_position OR p.kode_kantor LIKE :mapping_search_office_code OR p.nama_kantor LIKE :mapping_search_office_name)';
            $searchPattern = '%' . $search . '%';
            $bindings[':mapping_search_id'] = $searchPattern;
            $bindings[':mapping_search_name'] = $searchPattern;
            $bindings[':mapping_search_position'] = $searchPattern;
            $bindings[':mapping_search_office_code'] = $searchPattern;
            $bindings[':mapping_search_office_name'] = $searchPattern;
        }
        if ($employeeId !== '') {
            $conditions[] = 'pic.employee_id = :mapping_employee_filter';
            $bindings[':mapping_employee_filter'] = $employeeId;
        }
        $where = ' WHERE ' . implode(' AND ', $conditions);
        $amountJoin = $amountCall['ready']
            ? ' LEFT JOIN collection_ph_amount_call_cache_items ac
                  ON ac.cache_key = :mapping_amount_cache_key
                 AND ac.kode_kantor = p.kode_kantor
                 AND ac.no_rekening = p.nomor_rekening'
            : '';
        $balanceAmountJoin = $balanceAmountCall['ready']
            ? ' LEFT JOIN collection_ph_amount_call_cache_items ac_balance
                  ON ac_balance.cache_key = :mapping_balance_amount_cache_key
                 AND ac_balance.kode_kantor = p.kode_kantor
                 AND ac_balance.no_rekening = p.nomor_rekening'
            : '';
        $visitJoin = ' LEFT JOIN (
                SELECT ph_account_id, COUNT(*) AS visit_count
                FROM collection_ph_visits
                WHERE created_at >= :mapping_visit_start AND created_at < :mapping_visit_end
                GROUP BY ph_account_id
            ) pv ON pv.ph_account_id = p.id';
        // Promise totals only include commitments recorded during the selected range.
        $promiseDateCondition = $promiseDateScope === 'current_month'
            ? ' AND promise_visit.tanggal_janji >= :mapping_promise_due_start
              AND promise_visit.tanggal_janji < :mapping_promise_due_end'
            : '';
        $promiseAmountExpression = '(SELECT promise_visit.nominal_janji
            FROM collection_ph_visits promise_visit
            WHERE promise_visit.ph_account_id = p.id
              AND promise_visit.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\')
              AND promise_visit.tanggal_janji IS NOT NULL
              AND promise_visit.created_at >= :mapping_promise_created_from
              AND promise_visit.created_at < :mapping_promise_created_before
              ' . $promiseDateCondition . '
            ORDER BY promise_visit.created_at DESC, promise_visit.id DESC
            LIMIT 1)';
        $from = ' FROM collection_ph_unhandled p
            INNER JOIN collection_ph_debtor_pic pic
                ON pic.kode_kantor = p.kode_kantor AND pic.nomor_rekening = p.nomor_rekening'
            . $amountJoin . $balanceAmountJoin . $visitJoin;
        $queryBindings = $bindings + [
            ':mapping_visit_start' => $visitStart,
            ':mapping_visit_end' => $visitEnd,
            ':mapping_promise_created_from' => $visitStart,
            ':mapping_promise_created_before' => $visitEnd,
        ];
        if ($promiseDateScope === 'current_month') {
            $promiseMonthStart = (new DateTimeImmutable($actualDate))->modify('first day of this month')->format('Y-m-d');
            $promiseMonthEnd = (new DateTimeImmutable($actualDate))->modify('first day of next month')->format('Y-m-d');
            $queryBindings[':mapping_promise_due_start'] = $promiseMonthStart;
            $queryBindings[':mapping_promise_due_end'] = $promiseMonthEnd;
        }
        if ($amountCall['ready']) $queryBindings[':mapping_amount_cache_key'] = $amountCall['cache_key'];
        if ($balanceAmountCall['ready']) $queryBindings[':mapping_balance_amount_cache_key'] = $balanceAmountCall['cache_key'];

        try {
            $employeeOptionsTeamCondition = match ($teamType) {
                'dpk' => $dpkMembershipCondition,
                'task_force' => $taskForceMembershipCondition,
                default => '1 = 1',
            };
            $employeeOptionsSql = $this->db->prepare(
                'SELECT pic.employee_id AS id, MAX(pic.employee_name) AS name,
                        MAX(pic.employee_job_position) AS job_position
                 FROM collection_ph_unhandled p
                 INNER JOIN collection_ph_debtor_pic pic
                    ON pic.kode_kantor = p.kode_kantor AND pic.nomor_rekening = p.nomor_rekening
                 WHERE ' . implode(' AND ', [
                    ...$officeFilters['conditions'],
                    'p.is_current = 1',
                    'p.created = :mapping_options_closing',
                    'pic.employee_id IS NOT NULL',
                    'TRIM(pic.employee_id) <> \'\'',
                    $employeeOptionsTeamCondition,
                 ]) . '
                 GROUP BY pic.employee_id ORDER BY name ASC'
            );
            $employeeOptionsSql->execute($officeFilters['bindings'] + [':mapping_options_closing' => $closingDate]);
            $employees = $employeeOptionsSql->fetchAll(PDO::FETCH_ASSOC);
            $employeeCountSql = $this->db->prepare('SELECT COUNT(DISTINCT pic.employee_id)' . $from . $where);
            $employeeCountBindings = $bindings + [
                ':mapping_visit_start' => $visitStart,
                ':mapping_visit_end' => $visitEnd,
            ];
            if ($amountCall['ready']) $employeeCountBindings[':mapping_amount_cache_key'] = $amountCall['cache_key'];
            if ($balanceAmountCall['ready']) $employeeCountBindings[':mapping_balance_amount_cache_key'] = $balanceAmountCall['cache_key'];
            $employeeCountSql->execute($employeeCountBindings);
            $employeeTotalRows = (int) $employeeCountSql->fetchColumn();

            $amountSummary = ($amountCall['ready']
                ? 'COALESCE(SUM(COALESCE(ac.amount_call, 0.00)), 0.00) AS total_amount_call'
                : 'NULL AS total_amount_call') . ', ' . ($balanceAmountCall['ready']
                ? 'COALESCE(SUM(CASE WHEN p.saldo_hapus_buku IS NULL THEN 0
                        ELSE p.saldo_hapus_buku - COALESCE(ac_balance.amount_call, 0.00) END), 0.00) AS total_saldo_ph'
                : 'NULL AS total_saldo_ph') . ',
                   COALESCE(SUM(COALESCE(p.saldo_hapus_buku, 0.00)), 0.00) AS total_closing_saldo_ph';
            $summarySql = $this->db->prepare(
                'SELECT COUNT(*) AS total_assigned_accounts,
                        SUM(CASE WHEN COALESCE(pv.visit_count, 0) > 0 THEN 1 ELSE 0 END) AS visited_accounts,
                        COALESCE(SUM(COALESCE(pv.visit_count, 0)), 0) AS visit_count,
                        ' . $amountSummary . ',
                        COALESCE(SUM(COALESCE(' . $promiseAmountExpression . ', 0.00)), 0.00) AS total_promise_amount'
                    . $from . $where
            );
            $summarySql->execute($queryBindings);
            $summary = $summarySql->fetch(PDO::FETCH_ASSOC) ?: [];
            $dpkSummary = [
                'total_assigned_accounts' => 0,
                'visited_accounts' => 0,
                'visit_count' => 0,
                'total_amount_call' => null,
                'total_saldo_ph' => null,
                'total_closing_saldo_ph' => '0.00',
                'total_promise_amount' => '0.00',
                'office_count' => 0,
            ];
            $dpkBreakdowns = ['mapped' => null, 'unmapped' => null];
            $dpkConditions = [];
            $dpkBindings = [];
            if ($includeDpk) {
                $dpkConditions = [...$officeFilters['conditions'], 'p.is_current = 1', 'p.created = :mapping_dpk_closing'];
                $dpkBindings = $officeFilters['bindings'] + [':mapping_dpk_closing' => $closingDate];
                if ($search !== '') {
                    $searchPattern = '%' . $search . '%';
                    $dpkConditions[] = '(p.nomor_rekening LIKE :mapping_dpk_search_account
                        OR p.nama_nasabah LIKE :mapping_dpk_search_name
                        OR p.kode_kantor LIKE :mapping_dpk_search_code
                        OR p.nama_kantor LIKE :mapping_dpk_search_office
                        OR dpk_pic.employee_id LIKE :mapping_dpk_search_employee_id
                        OR dpk_pic.employee_name LIKE :mapping_dpk_search_employee_name
                        OR dpk_pic.employee_job_position LIKE :mapping_dpk_search_employee_position)';
                    $dpkBindings[':mapping_dpk_search_account'] = $searchPattern;
                    $dpkBindings[':mapping_dpk_search_name'] = $searchPattern;
                    $dpkBindings[':mapping_dpk_search_code'] = $searchPattern;
                    $dpkBindings[':mapping_dpk_search_office'] = $searchPattern;
                    $dpkBindings[':mapping_dpk_search_employee_id'] = $searchPattern;
                    $dpkBindings[':mapping_dpk_search_employee_name'] = $searchPattern;
                    $dpkBindings[':mapping_dpk_search_employee_position'] = $searchPattern;
                }
                $dpkQueryBindings = $dpkBindings + [
                    ':mapping_visit_start' => $visitStart,
                    ':mapping_visit_end' => $visitEnd,
                    ':mapping_promise_created_from' => $visitStart,
                    ':mapping_promise_created_before' => $visitEnd,
                ];
                if ($promiseDateScope === 'current_month') {
                    $dpkQueryBindings[':mapping_promise_due_start'] = $promiseMonthStart;
                    $dpkQueryBindings[':mapping_promise_due_end'] = $promiseMonthEnd;
                }
                if ($amountCall['ready']) $dpkQueryBindings[':mapping_amount_cache_key'] = $amountCall['cache_key'];
                if ($balanceAmountCall['ready']) $dpkQueryBindings[':mapping_balance_amount_cache_key'] = $balanceAmountCall['cache_key'];
                $dpkSummarySql = $this->db->prepare(
                    'SELECT CASE WHEN dpk_pic.employee_id IS NOT NULL AND TRIM(dpk_pic.employee_id) <> \'\' THEN \'mapped\' ELSE \'unmapped\' END AS mapping_status,
                            COUNT(DISTINCT p.id) AS total_assigned_accounts,
                            COUNT(DISTINCT CASE WHEN COALESCE(pv.visit_count, 0) > 0 THEN p.id END) AS visited_accounts,
                            COALESCE(SUM(COALESCE(pv.visit_count, 0)), 0) AS visit_count,
                            ' . ($amountCall['ready']
                                ? 'COALESCE(SUM(COALESCE(ac.amount_call, 0.00)), 0.00) AS total_amount_call,'
                                : 'NULL AS total_amount_call,') . '
                            ' . ($balanceAmountCall['ready']
                                ? 'COALESCE(SUM(CASE WHEN p.saldo_hapus_buku IS NULL THEN 0 ELSE p.saldo_hapus_buku - COALESCE(ac_balance.amount_call, 0.00) END), 0.00) AS total_saldo_ph,'
                                : 'NULL AS total_saldo_ph,') . '
                            COALESCE(SUM(COALESCE(p.saldo_hapus_buku, 0.00)), 0.00) AS total_closing_saldo_ph,
                            COALESCE(SUM(COALESCE(' . $promiseAmountExpression . ', 0.00)), 0.00) AS total_promise_amount,
                            COUNT(DISTINCT p.kode_kantor) AS office_count,
                            GROUP_CONCAT(DISTINCT COALESCE(NULLIF(p.nama_kantor, \'\'), CONCAT(\'Kantor \', p.kode_kantor)) SEPARATOR \', \') AS office_names
                     FROM collection_ph_unhandled p
                     INNER JOIN collection_ph_dpk_accounts dpk
                       ON dpk.kode_kantor = p.kode_kantor AND dpk.nomor_rekening = p.nomor_rekening
                     LEFT JOIN (
                        SELECT kode_kantor, nomor_rekening,
                               MAX(NULLIF(TRIM(employee_id), \'\')) AS employee_id,
                               MAX(employee_name) AS employee_name,
                               MAX(employee_job_position) AS employee_job_position
                        FROM collection_ph_debtor_pic
                        GROUP BY kode_kantor, nomor_rekening
                     ) dpk_pic
                       ON dpk_pic.kode_kantor = p.kode_kantor AND dpk_pic.nomor_rekening = p.nomor_rekening'
                    . $amountJoin . $balanceAmountJoin . $visitJoin . '
                     WHERE ' . implode(' AND ', $dpkConditions) . '
                     GROUP BY mapping_status'
                );
                $dpkSummarySql->execute($dpkQueryBindings);
                foreach ($dpkSummarySql->fetchAll(PDO::FETCH_ASSOC) as $dpkRow) {
                    $status = ($dpkRow['mapping_status'] ?? '') === 'mapped' ? 'mapped' : 'unmapped';
                    $dpkBreakdowns[$status] = $dpkRow;
                    foreach (['total_assigned_accounts', 'visited_accounts', 'visit_count', 'office_count'] as $countField) {
                        $dpkSummary[$countField] += (int) ($dpkRow[$countField] ?? 0);
                    }
                    foreach (['total_amount_call', 'total_saldo_ph'] as $amountField) {
                        if ($dpkRow[$amountField] === null) {
                            $dpkSummary[$amountField] = null;
                        } elseif ($dpkSummary[$amountField] === null) {
                            $dpkSummary[$amountField] = (string) $dpkRow[$amountField];
                        } else {
                            $dpkSummary[$amountField] = $this->addDecimalAmounts((string) $dpkSummary[$amountField], (string) $dpkRow[$amountField]);
                        }
                    }
                    foreach (['total_closing_saldo_ph', 'total_promise_amount'] as $amountField) {
                        $dpkSummary[$amountField] = $this->addDecimalAmounts((string) $dpkSummary[$amountField], (string) ($dpkRow[$amountField] ?? '0.00'));
                    }
                    $dpkSummary['office_names'] = trim(implode(', ', array_filter([
                        (string) ($dpkSummary['office_names'] ?? ''),
                        (string) ($dpkRow['office_names'] ?? ''),
                    ])), ', ');
                }
            }

            $unmappedTaskForceSummary = [
                'total_assigned_accounts' => 0, 'visited_accounts' => 0, 'visit_count' => 0,
                'total_amount_call' => null, 'total_saldo_ph' => null, 'total_closing_saldo_ph' => '0.00',
                'total_promise_amount' => '0.00', 'office_count' => 0, 'office_names' => '',
            ];
            $showUnmappedTaskForce = $includeTaskForce && $employeeId === '' && $mappingStatus !== 'mapped';
            if ($showUnmappedTaskForce) {
                $unmappedConditions = [...$officeFilters['conditions'],
                    'p.is_current = 1',
                    'p.created = :mapping_unmapped_task_force_closing',
                    'NOT EXISTS (SELECT 1 FROM collection_ph_dpk_accounts dpk_filter WHERE dpk_filter.kode_kantor = p.kode_kantor AND dpk_filter.nomor_rekening = p.nomor_rekening)',
                    'NOT EXISTS (SELECT 1 FROM collection_ph_debtor_pic unmapped_pic WHERE unmapped_pic.kode_kantor = p.kode_kantor AND unmapped_pic.nomor_rekening = p.nomor_rekening AND TRIM(COALESCE(unmapped_pic.employee_id, \'\')) <> \'\')',
                ];
                $unmappedBindings = $officeFilters['bindings'] + [':mapping_unmapped_task_force_closing' => $closingDate];
                if ($search !== '') {
                    $unmappedPattern = '%' . $search . '%';
                    $unmappedConditions[] = '(p.nomor_rekening LIKE :mapping_unmapped_account OR p.nama_nasabah LIKE :mapping_unmapped_name OR p.kode_kantor LIKE :mapping_unmapped_code OR p.nama_kantor LIKE :mapping_unmapped_office)';
                    $unmappedBindings[':mapping_unmapped_account'] = $unmappedPattern;
                    $unmappedBindings[':mapping_unmapped_name'] = $unmappedPattern;
                    $unmappedBindings[':mapping_unmapped_code'] = $unmappedPattern;
                    $unmappedBindings[':mapping_unmapped_office'] = $unmappedPattern;
                }
                $unmappedQueryBindings = $unmappedBindings + [
                    ':mapping_visit_start' => $visitStart,
                    ':mapping_visit_end' => $visitEnd,
                    ':mapping_promise_created_from' => $visitStart,
                    ':mapping_promise_created_before' => $visitEnd,
                ];
                if ($promiseDateScope === 'current_month') {
                    $unmappedQueryBindings[':mapping_promise_due_start'] = $promiseMonthStart;
                    $unmappedQueryBindings[':mapping_promise_due_end'] = $promiseMonthEnd;
                }
                if ($amountCall['ready']) $unmappedQueryBindings[':mapping_amount_cache_key'] = $amountCall['cache_key'];
                if ($balanceAmountCall['ready']) $unmappedQueryBindings[':mapping_balance_amount_cache_key'] = $balanceAmountCall['cache_key'];
                $unmappedSql = $this->db->prepare(
                    'SELECT COUNT(*) AS total_assigned_accounts,
                            SUM(CASE WHEN COALESCE(pv.visit_count, 0) > 0 THEN 1 ELSE 0 END) AS visited_accounts,
                            COALESCE(SUM(COALESCE(pv.visit_count, 0)), 0) AS visit_count,
                            ' . ($amountCall['ready']
                                ? 'COALESCE(SUM(COALESCE(ac.amount_call, 0.00)), 0.00) AS total_amount_call,'
                                : 'NULL AS total_amount_call,') . '
                            ' . ($balanceAmountCall['ready']
                                ? 'COALESCE(SUM(CASE WHEN p.saldo_hapus_buku IS NULL THEN 0 ELSE p.saldo_hapus_buku - COALESCE(ac_balance.amount_call, 0.00) END), 0.00) AS total_saldo_ph,'
                                : 'NULL AS total_saldo_ph,') . '
                            COALESCE(SUM(COALESCE(p.saldo_hapus_buku, 0.00)), 0.00) AS total_closing_saldo_ph,
                            COALESCE(SUM(COALESCE(' . $promiseAmountExpression . ', 0.00)), 0.00) AS total_promise_amount,
                            COUNT(DISTINCT p.kode_kantor) AS office_count,
                            GROUP_CONCAT(DISTINCT COALESCE(NULLIF(p.nama_kantor, \'\'), CONCAT(\'Kantor \', p.kode_kantor)) SEPARATOR \', \') AS office_names
                     FROM collection_ph_unhandled p'
                    . $amountJoin . $balanceAmountJoin . $visitJoin . '
                     WHERE ' . implode(' AND ', $unmappedConditions)
                );
                $unmappedSql->execute($unmappedQueryBindings);
                $unmappedTaskForceSummary = $unmappedSql->fetch(PDO::FETCH_ASSOC) ?: $unmappedTaskForceSummary;
            }

            $dpkRows = [];
            $unmappedDpkSummary = $dpkBreakdowns['unmapped'];
            if ($includeDpk && $employeeId === '' && $mappingStatus !== 'mapped'
                && $unmappedDpkSummary !== null
                && (int) ($unmappedDpkSummary['total_assigned_accounts'] ?? 0) > 0) {
                $dpkRows[] = $unmappedDpkSummary;
            }
            $unmappedTaskForceRowIncluded = $showUnmappedTaskForce && (int) ($unmappedTaskForceSummary['total_assigned_accounts'] ?? 0) > 0;
            $specialRowCount = count($dpkRows) + (int) $unmappedTaskForceRowIncluded;
            $totalRows = $employeeTotalRows + $specialRowCount;
            $totalPages = max(1, intdiv($totalRows + $perPage - 1, $perPage));
            $page = min($page, $totalPages);

            $amountColumns = ($amountCall['ready']
                ? 'COALESCE(SUM(COALESCE(ac.amount_call, 0.00)), 0.00) AS total_amount_call,'
                : 'NULL AS total_amount_call,') . ' ' . ($balanceAmountCall['ready']
                ? 'COALESCE(SUM(CASE WHEN p.saldo_hapus_buku IS NULL THEN 0
                        ELSE p.saldo_hapus_buku - COALESCE(ac_balance.amount_call, 0.00) END), 0.00) AS total_saldo_ph,'
                : 'NULL AS total_saldo_ph,');
            $employeeTeamTypeSql = match ($teamType) {
                'dpk' => '\'dpk\'',
                'task_force' => '\'task_force\'',
                default => '\'all\'',
            };
            $rowsSql = $this->db->prepare(
                'SELECT pic.employee_id, ' . $employeeTeamTypeSql . ' AS team_type,
                        MAX(pic.employee_name) AS employee_name,
                        MAX(pic.employee_job_position) AS employee_job_position,
                        COUNT(*) AS assigned_accounts,
                        COUNT(DISTINCT p.kode_kantor) AS office_count,
                        GROUP_CONCAT(DISTINCT COALESCE(NULLIF(p.nama_kantor, \'\'), CONCAT(\'Kantor \', p.kode_kantor)) SEPARATOR \', \') AS office_names,
                        SUM(CASE WHEN COALESCE(pv.visit_count, 0) > 0 THEN 1 ELSE 0 END) AS visited_accounts,
                        COALESCE(SUM(COALESCE(pv.visit_count, 0)), 0) AS visit_count,
                        ' . rtrim($amountColumns, ',') . ',
                        COALESCE(SUM(COALESCE(' . $promiseAmountExpression . ', 0.00)), 0.00) AS total_promise_amount'
                    . $from . $where . '
                 GROUP BY pic.employee_id
                 ORDER BY total_amount_call DESC, employee_name ASC
                 ' . ($exportAllEmployees ? '' : 'LIMIT :mapping_limit OFFSET :mapping_offset')
            );
            foreach ($queryBindings as $name => $value) $rowsSql->bindValue($name, $value, PDO::PARAM_STR);
            if (!$exportAllEmployees) {
                $employeePageSize = max(1, $perPage - ($page === 1 ? $specialRowCount : 0));
                $employeeOffset = max(0, ($page - 1) * $perPage - $specialRowCount);
                $rowsSql->bindValue(':mapping_limit', $employeePageSize, PDO::PARAM_INT);
                $rowsSql->bindValue(':mapping_offset', $employeeOffset, PDO::PARAM_INT);
            }
            $rowsSql->execute();
            $items = array_map(static function (array $row): array {
                return [
                    'employee_id' => (string) $row['employee_id'],
                    'employee_name' => (string) ($row['employee_name'] ?? ''),
                    'employee_job_position' => (string) ($row['employee_job_position'] ?? ''),
                    'assigned_accounts' => (int) ($row['assigned_accounts'] ?? 0),
                    'office_count' => (int) ($row['office_count'] ?? 0),
                    'office_names' => (string) ($row['office_names'] ?? ''),
                    'visited_accounts' => (int) ($row['visited_accounts'] ?? 0),
                    'visit_count' => (int) ($row['visit_count'] ?? 0),
                    'total_amount_call' => $row['total_amount_call'] === null ? null : (string) $row['total_amount_call'],
                    'total_promise_amount' => (string) ($row['total_promise_amount'] ?? '0.00'),
                    'total_saldo_ph' => $row['total_saldo_ph'] === null ? null : (string) $row['total_saldo_ph'],
                    'team_type' => (string) ($row['team_type'] ?? 'task_force'),
                    'mapping_status' => 'mapped',
                ];
            }, $rowsSql->fetchAll(PDO::FETCH_ASSOC));
            $specialItems = [];
            if ($unmappedTaskForceRowIncluded) {
                $specialItems[] = [
                    'employee_id' => 'UNMAPPED_TASK_FORCE',
                    'employee_name' => 'Belum mapping',
                    'employee_job_position' => 'Tim Task Force',
                    'assigned_accounts' => (int) ($unmappedTaskForceSummary['total_assigned_accounts'] ?? 0),
                    'office_count' => (int) ($unmappedTaskForceSummary['office_count'] ?? 0),
                    'office_names' => (string) ($unmappedTaskForceSummary['office_names'] ?? ''),
                    'visited_accounts' => (int) ($unmappedTaskForceSummary['visited_accounts'] ?? 0),
                    'visit_count' => (int) ($unmappedTaskForceSummary['visit_count'] ?? 0),
                    'total_amount_call' => $unmappedTaskForceSummary['total_amount_call'] === null ? null : (string) $unmappedTaskForceSummary['total_amount_call'],
                    'total_promise_amount' => (string) ($unmappedTaskForceSummary['total_promise_amount'] ?? '0.00'),
                    'total_saldo_ph' => $unmappedTaskForceSummary['total_saldo_ph'] === null ? null : (string) $unmappedTaskForceSummary['total_saldo_ph'],
                    'team_type' => 'unmapped',
                    'mapping_status' => 'unmapped',
                ];
            }
            foreach ($dpkRows as $dpkRow) {
                $status = ($dpkRow['mapping_status'] ?? '') === 'mapped' ? 'mapped' : 'unmapped';
                $specialItems[] = [
                    'employee_id' => $status === 'mapped' ? 'DPK_MAPPED' : 'DPK_UNMAPPED',
                    'employee_name' => $status === 'mapped' ? 'Tim DPK · Sudah mapping' : 'Tim DPK · Belum mapping',
                    'employee_job_position' => $status === 'mapped' ? 'Rekening DPK sudah dipetakan' : 'Rekening DPK belum dipetakan',
                    'assigned_accounts' => (int) ($dpkRow['total_assigned_accounts'] ?? 0),
                    'office_count' => (int) ($dpkRow['office_count'] ?? 0),
                    'office_names' => (string) ($dpkRow['office_names'] ?? ''),
                    'visited_accounts' => (int) ($dpkRow['visited_accounts'] ?? 0),
                    'visit_count' => (int) ($dpkRow['visit_count'] ?? 0),
                    'total_amount_call' => $dpkRow['total_amount_call'] === null ? null : (string) $dpkRow['total_amount_call'],
                    'total_promise_amount' => (string) ($dpkRow['total_promise_amount'] ?? '0.00'),
                    'total_saldo_ph' => $dpkRow['total_saldo_ph'] === null ? null : (string) $dpkRow['total_saldo_ph'],
                    'team_type' => 'dpk',
                    'mapping_status' => $status,
                ];
            }
            if ($specialItems && ($exportAllEmployees || $page === 1)) $items = [...$specialItems, ...$items];

            $officeItems = [];
            $unmappedOfficeCount = 0;
            // The default employee recap does not need the extra all-office aggregations.
            if ($includeOfficeSummary) {
                $teamAccountCondition = match ($teamType) {
                    'dpk' => 'EXISTS (SELECT 1 FROM collection_ph_dpk_accounts team_dpk WHERE team_dpk.kode_kantor = p.kode_kantor AND team_dpk.nomor_rekening = p.nomor_rekening)',
                    'task_force' => 'NOT EXISTS (SELECT 1 FROM collection_ph_dpk_accounts team_dpk WHERE team_dpk.kode_kantor = p.kode_kantor AND team_dpk.nomor_rekening = p.nomor_rekening)',
                    default => '1 = 1',
                };
                $officeConditions = [...$officeFilters['conditions'], 'p.is_current = 1', 'p.created = :mapping_closing_date', $teamAccountCondition];
                $officeBindings = $officeFilters['bindings'] + [':mapping_closing_date' => $closingDate];
                if ($search !== '') {
                    $officeConditions[] = '(pic.employee_id LIKE :mapping_search_id OR pic.employee_name LIKE :mapping_search_name OR pic.employee_job_position LIKE :mapping_search_position OR p.kode_kantor LIKE :mapping_search_office_code OR p.nama_kantor LIKE :mapping_search_office_name)';
                    $searchPattern = '%' . $search . '%';
                    $officeBindings[':mapping_search_id'] = $searchPattern;
                    $officeBindings[':mapping_search_name'] = $searchPattern;
                    $officeBindings[':mapping_search_position'] = $searchPattern;
                    $officeBindings[':mapping_search_office_code'] = $searchPattern;
                    $officeBindings[':mapping_search_office_name'] = $searchPattern;
                }
                if ($employeeId !== '') {
                    $officeConditions[] = 'pic.employee_id = :mapping_employee_filter';
                    $officeBindings[':mapping_employee_filter'] = $employeeId;
                }
                $officeFrom = ' FROM collection_ph_unhandled p
                    LEFT JOIN (
                        SELECT kode_kantor, nomor_rekening,
                               MAX(NULLIF(TRIM(employee_id), \'\')) AS employee_id,
                               MAX(employee_name) AS employee_name,
                               MAX(employee_job_position) AS employee_job_position
                        FROM collection_ph_debtor_pic
                        GROUP BY kode_kantor, nomor_rekening
                    ) pic ON pic.kode_kantor = p.kode_kantor AND pic.nomor_rekening = p.nomor_rekening'
                    . $amountJoin . $balanceAmountJoin . $visitJoin;
                $officeWhere = ' WHERE ' . implode(' AND ', $officeConditions);
                $officeQueryBindings = $officeBindings + [
                    ':mapping_visit_start' => $visitStart,
                    ':mapping_visit_end' => $visitEnd,
                    ':mapping_promise_created_from' => $visitStart,
                    ':mapping_promise_created_before' => $visitEnd,
                ];
                if ($promiseDateScope === 'current_month') {
                    $officeQueryBindings[':mapping_promise_due_start'] = $promiseMonthStart;
                    $officeQueryBindings[':mapping_promise_due_end'] = $promiseMonthEnd;
                }
                if ($amountCall['ready']) $officeQueryBindings[':mapping_amount_cache_key'] = $amountCall['cache_key'];
                if ($balanceAmountCall['ready']) $officeQueryBindings[':mapping_balance_amount_cache_key'] = $balanceAmountCall['cache_key'];
                $officeRowsSql = $this->db->prepare(
                    'SELECT p.kode_kantor,
                            MAX(COALESCE(NULLIF(p.nama_kantor, \'\'), CONCAT(\'Kantor \', p.kode_kantor))) AS nama_kantor,
                            COUNT(DISTINCT pic.employee_id) AS employee_count,
                            COUNT(DISTINCT CASE WHEN pic.employee_id IS NOT NULL THEN p.id END) AS mapped_account_count,
                            COUNT(DISTINCT p.id) AS nominative_count,
                            ' . ($amountCall['ready']
                                ? 'COALESCE(SUM(COALESCE(ac.amount_call, 0.00)), 0.00) AS total_amount_call,'
                                : 'NULL AS total_amount_call,') . '
                            ' . ($balanceAmountCall['ready']
                                ? 'COALESCE(SUM(CASE WHEN p.saldo_hapus_buku IS NULL THEN 0 ELSE p.saldo_hapus_buku - COALESCE(ac_balance.amount_call, 0.00) END), 0.00) AS total_saldo_ph,'
                                : 'NULL AS total_saldo_ph,') . '
                            COALESCE(SUM(COALESCE(pv.visit_count, 0)), 0) AS visit_count,
                            COALESCE(SUM(COALESCE(' . $promiseAmountExpression . ', 0.00)), 0.00) AS total_promise_amount'
                        . $officeFrom . $officeWhere . '
                     GROUP BY p.kode_kantor
                     ORDER BY p.kode_kantor ASC'
                );
                $officeRowsSql->execute($officeQueryBindings);
                $officeItems = array_map(static function (array $row): array {
                    return [
                        'kode_kantor' => (string) ($row['kode_kantor'] ?? ''),
                        'nama_kantor' => (string) ($row['nama_kantor'] ?? ''),
                        'employee_count' => (int) ($row['employee_count'] ?? 0),
                        'mapped_account_count' => (int) ($row['mapped_account_count'] ?? 0),
                        'nominative_count' => (int) ($row['nominative_count'] ?? 0),
                        'total_saldo_ph' => $row['total_saldo_ph'] === null ? null : (string) $row['total_saldo_ph'],
                        'total_amount_call' => $row['total_amount_call'] === null ? null : (string) $row['total_amount_call'],
                        'total_promise_amount' => (string) ($row['total_promise_amount'] ?? '0.00'),
                        'visit_count' => (int) ($row['visit_count'] ?? 0),
                    ];
                }, $officeRowsSql->fetchAll(PDO::FETCH_ASSOC));

                // Count offices with no mapped employee in the selected closing snapshot.
                // Keep this independent of employee_id so it remains an overall branch metric.
                $unmappedOfficeConditions = [...$officeFilters['conditions'], 'p.is_current = 1', 'p.created = :mapping_unmapped_closing'];
                $unmappedOfficeSql = $this->db->prepare(
                    'SELECT COUNT(*) FROM (
                        SELECT p.kode_kantor
                        FROM collection_ph_unhandled p
                        LEFT JOIN collection_ph_debtor_pic pic
                            ON pic.kode_kantor = p.kode_kantor AND pic.nomor_rekening = p.nomor_rekening
                        WHERE ' . implode(' AND ', $unmappedOfficeConditions) . '
                        GROUP BY p.kode_kantor
                        HAVING COUNT(DISTINCT CASE
                            WHEN pic.employee_id IS NOT NULL AND TRIM(pic.employee_id) <> \'\' THEN pic.employee_id
                            ELSE NULL
                        END) = 0
                    ) unmapped_offices'
                );
                $unmappedOfficeSql->execute($officeFilters['bindings'] + [':mapping_unmapped_closing' => $closingDate]);
                $unmappedOfficeCount = (int) $unmappedOfficeSql->fetchColumn();
            }

            $summaryAssignedAccounts = (int) ($summary['total_assigned_accounts'] ?? 0);
            $summaryVisitedAccounts = (int) ($summary['visited_accounts'] ?? 0);
            $summaryVisitCount = (int) ($summary['visit_count'] ?? 0);
            $summaryAmountCall = $summary['total_amount_call'] === null ? null : (string) $summary['total_amount_call'];
            $summarySaldoPh = $summary['total_saldo_ph'] === null ? null : (string) $summary['total_saldo_ph'];
            $summaryClosingSaldoPh = (string) ($summary['total_closing_saldo_ph'] ?? '0.00');
            $summaryPromiseAmount = (string) ($summary['total_promise_amount'] ?? '0.00');
            $dpkSummaryForFilter = $mappingStatus === 'all'
                ? $dpkSummary
                : ($dpkBreakdowns[$mappingStatus] ?? null);
            if ($includeDpk && $employeeId === '' && $mappingStatus !== 'mapped' && $unmappedDpkSummary !== null) {
                $summaryAssignedAccounts += (int) ($unmappedDpkSummary['total_assigned_accounts'] ?? 0);
                $summaryVisitedAccounts += (int) ($unmappedDpkSummary['visited_accounts'] ?? 0);
                $summaryVisitCount += (int) ($unmappedDpkSummary['visit_count'] ?? 0);
                if ($summaryAmountCall !== null && $unmappedDpkSummary['total_amount_call'] !== null) {
                    $summaryAmountCall = $this->addDecimalAmounts($summaryAmountCall, (string) $unmappedDpkSummary['total_amount_call']);
                }
                if ($summarySaldoPh !== null && $unmappedDpkSummary['total_saldo_ph'] !== null) {
                    $summarySaldoPh = $this->addDecimalAmounts($summarySaldoPh, (string) $unmappedDpkSummary['total_saldo_ph']);
                }
                $summaryClosingSaldoPh = $this->addDecimalAmounts($summaryClosingSaldoPh, (string) ($unmappedDpkSummary['total_closing_saldo_ph'] ?? '0.00'));
                $summaryPromiseAmount = $this->addDecimalAmounts($summaryPromiseAmount, (string) ($unmappedDpkSummary['total_promise_amount'] ?? '0.00'));
            }
            if ($unmappedTaskForceRowIncluded) {
                $summaryAssignedAccounts += (int) ($unmappedTaskForceSummary['total_assigned_accounts'] ?? 0);
                $summaryVisitedAccounts += (int) ($unmappedTaskForceSummary['visited_accounts'] ?? 0);
                $summaryVisitCount += (int) ($unmappedTaskForceSummary['visit_count'] ?? 0);
                if ($summaryAmountCall !== null && $unmappedTaskForceSummary['total_amount_call'] !== null) {
                    $summaryAmountCall = $this->addDecimalAmounts($summaryAmountCall, (string) $unmappedTaskForceSummary['total_amount_call']);
                }
                if ($summarySaldoPh !== null && $unmappedTaskForceSummary['total_saldo_ph'] !== null) {
                    $summarySaldoPh = $this->addDecimalAmounts($summarySaldoPh, (string) $unmappedTaskForceSummary['total_saldo_ph']);
                }
                $summaryClosingSaldoPh = $this->addDecimalAmounts($summaryClosingSaldoPh, (string) ($unmappedTaskForceSummary['total_closing_saldo_ph'] ?? '0.00'));
                $summaryPromiseAmount = $this->addDecimalAmounts($summaryPromiseAmount, (string) ($unmappedTaskForceSummary['total_promise_amount'] ?? '0.00'));
            }
            if ($mappingStatus === 'unmapped') $summaryEmployeeCount = 0;
            else $summaryEmployeeCount = $employeeTotalRows;

            if ($exportXlsx) {
                $worksheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                    . '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                    . '<sheetData>';
                $rowNumber = 1;
                if ($exportView === 'office') {
                    $officeItems = array_values(array_filter($officeItems, static function (array $item) use ($mappingStatus): bool {
                        return $mappingStatus === 'all'
                            || ($mappingStatus === 'mapped' ? $item['mapped_account_count'] > 0 : $item['mapped_account_count'] === 0);
                    }));
                    $headings = ['Kode kantor', 'Nama kantor', 'Pegawai', 'Rekening dipetakan', 'Total rekening PH', 'Status mapping', 'Sisa saldo PH', 'Amount Collect', 'Nominal janji bayar', 'Kunjungan'];
                    $worksheet .= $this->visitRecapXlsxRow($rowNumber, $headings, true);
                    foreach ($officeItems as $item) {
                        $rowNumber++;
                        $worksheet .= $this->visitRecapXlsxRow($rowNumber, [
                            $item['kode_kantor'], $item['nama_kantor'],
                            ['value' => $item['employee_count'], 'numeric' => true],
                            ['value' => $item['mapped_account_count'], 'numeric' => true],
                            ['value' => $item['nominative_count'], 'numeric' => true],
                            $item['mapped_account_count'] > 0 ? 'Sudah mapping' : 'Belum mapping',
                            ['value' => $item['total_saldo_ph'], 'numeric' => true],
                            ['value' => $item['total_amount_call'], 'numeric' => true],
                            ['value' => $item['total_promise_amount'], 'numeric' => true],
                            ['value' => $item['visit_count'], 'numeric' => true],
                        ]);
                    }
                    $lastColumn = $this->xlsxColumnName(count($headings));
                    $sheetName = 'Rekap kantor';
                    $filename = 'progres-mapping-ph-kantor-' . $closingDate . '.xlsx';
                } else {
                    $headings = ['ID pegawai', 'Nama pegawai', 'Jabatan / tim', 'Status mapping', 'Kantor', 'Jumlah kantor', 'Rekening', 'Debitur dikunjungi', 'Kunjungan', 'Amount Collect', 'Nominal janji bayar', 'Sisa saldo PH'];
                    $worksheet .= $this->visitRecapXlsxRow($rowNumber, $headings, true);
                    foreach ($items as $item) {
                        $rowNumber++;
                        $worksheet .= $this->visitRecapXlsxRow($rowNumber, [
                            $item['employee_id'], $item['employee_name'], $item['employee_job_position'],
                            ($item['mapping_status'] ?? (($item['team_type'] ?? 'task_force') === 'unmapped' ? 'unmapped' : 'mapped')) === 'unmapped' ? 'Belum mapping' : 'Sudah mapping',
                            $item['office_names'], ['value' => $item['office_count'], 'numeric' => true],
                            ['value' => $item['assigned_accounts'], 'numeric' => true],
                            ['value' => $item['visited_accounts'], 'numeric' => true],
                            ['value' => $item['visit_count'], 'numeric' => true],
                            ['value' => $item['total_amount_call'], 'numeric' => true],
                            ['value' => $item['total_promise_amount'], 'numeric' => true],
                            ['value' => $item['total_saldo_ph'], 'numeric' => true],
                        ]);
                    }
                    $lastColumn = $this->xlsxColumnName(count($headings));
                    $sheetName = 'Rekap pegawai';
                    $filename = 'progres-mapping-ph-pegawai-' . $closingDate . '.xlsx';
                }
                $worksheet .= '</sheetData><autoFilter ref="A1:' . $lastColumn . $rowNumber . '"/></worksheet>';
                $xlsx = $this->buildMappingXlsx([
                    '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                        . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                        . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                        . '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                        . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
                    '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
                    'xl/workbook.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' . htmlspecialchars($sheetName, ENT_XML1 | ENT_QUOTES, 'UTF-8') . '" sheetId="1" r:id="rId1"/></sheets></workbook>',
                    'xl/_rels/workbook.xml.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
                    'xl/styles.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
                    'xl/worksheets/sheet1.xml' => $worksheet,
                ]);
                header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                header('Content-Disposition: attachment; filename="' . $filename . '"');
                header('Cache-Control: private, no-store, no-cache, must-revalidate');
                header('X-Content-Type-Options: nosniff');
                echo $xlsx;
                exit;
            }

            sendResponse(200, 'Progres Mapping PH berhasil dimuat.', [
                'items' => $items,
                'office_items' => $officeItems,
                'unmapped_office_count' => $unmappedOfficeCount,
                'summary' => [
                    'employee_count' => $summaryEmployeeCount,
                    'total_assigned_accounts' => $summaryAssignedAccounts,
                    'total_amount_call' => $summaryAmountCall,
                    'total_promise_amount' => $summaryPromiseAmount,
                    'total_nominative_promise_amount' => $summaryPromiseAmount,
                    'total_saldo_ph' => $summarySaldoPh,
                    'total_closing_saldo_ph' => $summaryClosingSaldoPh,
                    'visited_accounts' => $summaryVisitedAccounts,
                    'visit_count' => $summaryVisitCount,
                    'dpk_account_count' => (int) ($dpkSummaryForFilter['total_assigned_accounts'] ?? 0),
                ],
                'employees' => array_map(static fn(array $row): array => [
                    'id' => (string) $row['id'],
                    'name' => (string) ($row['name'] ?? ''),
                    'job_position' => (string) ($row['job_position'] ?? ''),
                ], $employees),
                'offices' => $officeFilters['offices'],
                'korwils' => $officeFilters['korwils'],
                'scope' => ['type' => $scope['type'], 'label' => $scope['label']],
                'filters' => [
                    'kode_kantor' => $officeFilters['selected_office'],
                    'korwil' => $officeFilters['selected_korwil'],
                    'employee_id' => $employeeId,
                    'created' => $closingDate,
                    'actual_date' => $actualDate,
                    'visit_from' => $visitFrom,
                    'promise_date_scope' => $promiseDateScope,
                    'team_type' => $teamType,
                    'mapping_status' => $mappingStatus,
                    'q' => $search,
                ],
                'amount_call' => [
                    'available' => $amountCall['ready'],
                    'stale' => $amountCall['stale'],
                    'message' => $amountCall['stale']
                        ? 'Amount Collect memakai cache terakhir dan belum diperbarui dari sumber.'
                        : (!$amountCall['ready']
                            ? 'Cache Amount Collect belum tersedia; data progres lainnya tetap ditampilkan.'
                            : null),
                ],
                'pagination' => ['page' => $page, 'per_page' => $perPage, 'total_rows' => $totalRows, 'total_pages' => $totalPages],
            ]);
        } catch (Throwable $error) {
            error_log('Collection PH mapping progress failed: ' . $error->getMessage());
            sendResponse(500, 'Progres Mapping PH gagal dimuat.', null);
        }
    }

    public function mappingAccounts(array $query, array $scope): void
    {
        $employeeId = $this->queryString($query, 'employee_id', 40);
        if ($employeeId === '') {
            sendResponse(422, 'Pegawai wajib dipilih.', null);
        }
        $this->list($query, $scope, $employeeId);
    }

    public function importDpkAccounts(array $input, array $actor): void
    {
        $rawAccounts = $input['accounts'] ?? null;
        $fileName = trim($this->inputString($input, 'source_file_name'));
        if (!is_array($rawAccounts) || count($rawAccounts) < 1 || count($rawAccounts) > 100000) {
            sendResponse(422, 'File DPK harus berisi 1 sampai 100.000 nomor rekening.', null);
        }
        $fileName = basename($fileName);
        $fileName = preg_replace('/[\\x00-\\x1F\\x7F]/', '', $fileName) ?? '';
        if ($fileName === '' || strlen($fileName) > 255) {
            sendResponse(422, 'Nama file DPK tidak valid.', null);
        }
        $actorId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
        if ($actorId === '') {
            sendResponse(401, 'Sesi pengguna tidak memiliki identitas pegawai.', null);
        }

        $accounts = [];
        foreach ($rawAccounts as $index => $rawAccount) {
            if (!is_string($rawAccount)) {
                sendResponse(422, 'Nomor rekening pada baris ' . ($index + 2) . ' harus berupa teks.', null);
            }
            $account = trim(ltrim($rawAccount, "'"));
            if (!preg_match('/^[0-9]{12}$/D', $account)) {
                sendResponse(422, 'Nomor rekening DPK pada baris ' . ($index + 2) . ' harus berupa 12 digit.', null);
            }
            if (isset($accounts[$account])) {
                sendResponse(422, 'Nomor rekening ' . $account . ' muncul lebih dari sekali di file DPK.', null);
            }
            $accounts[$account] = substr($account, 0, 3);
        }

        try {
            $this->db->beginTransaction();
            $this->db->exec('DELETE FROM collection_ph_dpk_accounts');
            $save = $this->db->prepare(
                'INSERT INTO collection_ph_dpk_accounts
                    (kode_kantor, nomor_rekening, source_file_name, imported_by_employee_id)
                 VALUES (:kode_kantor, :nomor_rekening, :source_file_name, :imported_by_employee_id)'
            );
            foreach ($accounts as $account => $officeCode) {
                $save->execute([
                    ':kode_kantor' => $officeCode,
                    ':nomor_rekening' => $account,
                    ':source_file_name' => $fileName,
                    ':imported_by_employee_id' => $actorId,
                ]);
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            error_log('Collection PH DPK import failed: ' . $error->getMessage());
            sendResponse(500, 'Daftar DPK gagal diimpor. Data sebelumnya tetap dipertahankan.', null);
        }

        sendResponse(200, 'Daftar DPK berhasil diperbarui.', [
            'imported_count' => count($accounts),
            'source_file_name' => $fileName,
        ]);
    }

    public function importTeamAccounts(array $input, array $actor): void
    {
        $teamType = $this->inputString($input, 'team_type');
        if (!in_array($teamType, ['dpk', 'task_force'], true)) {
            sendResponse(422, 'Tim pengelola tidak valid.', null);
        }

        // DPK remains the canonical allowlist. Reuse its replacement behavior;
        // Task Force accounts are represented by being absent from that list.
        if ($teamType === 'dpk') {
            $this->importDpkAccounts($input, $actor);
            return;
        }

        $rawAccounts = $input['accounts'] ?? null;
        $fileName = basename($this->inputString($input, 'source_file_name'));
        $fileName = preg_replace('/[\\x00-\\x1F\\x7F]/', '', $fileName) ?? '';
        if (!is_array($rawAccounts) || count($rawAccounts) < 1 || count($rawAccounts) > 100000) {
            sendResponse(422, 'File Task Force harus berisi 1 sampai 100.000 nomor rekening.', null);
        }
        if ($fileName === '' || strlen($fileName) > 255) {
            sendResponse(422, 'Nama file Task Force tidak valid.', null);
        }
        $actorId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
        if ($actorId === '') {
            sendResponse(401, 'Sesi pengguna tidak memiliki identitas pegawai.', null);
        }

        $accounts = [];
        foreach ($rawAccounts as $index => $rawAccount) {
            if (!is_string($rawAccount)) {
                sendResponse(422, 'Nomor rekening pada baris ' . ($index + 2) . ' harus berupa teks.', null);
            }
            $account = trim(ltrim($rawAccount, "'"));
            if (!preg_match('/^[0-9]{12}$/D', $account)) {
                sendResponse(422, 'Nomor rekening Task Force pada baris ' . ($index + 2) . ' harus berupa 12 digit.', null);
            }
            if (isset($accounts[$account])) {
                sendResponse(422, 'Nomor rekening ' . $account . ' muncul lebih dari sekali di file Task Force.', null);
            }
            $accounts[$account] = substr($account, 0, 3);
        }

        $removedCount = 0;
        try {
            $this->db->beginTransaction();
            $remove = $this->db->prepare(
                'DELETE FROM collection_ph_dpk_accounts
                 WHERE kode_kantor = :kode_kantor AND nomor_rekening = :nomor_rekening'
            );
            foreach ($accounts as $account => $officeCode) {
                $remove->execute([
                    ':kode_kantor' => $officeCode,
                    ':nomor_rekening' => $account,
                ]);
                $removedCount += $remove->rowCount();
            }
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            error_log('Collection PH Task Force import failed: ' . $error->getMessage());
            sendResponse(500, 'Daftar Task Force gagal diproses. Daftar DPK sebelumnya tetap dipertahankan.', null);
        }

        sendResponse(200, 'Rekening Task Force berhasil dipisahkan dari daftar DPK.', [
            'team_type' => 'task_force',
            'processed_count' => count($accounts),
            'reclassified_count' => $removedCount,
            'not_in_dpk_count' => count($accounts) - $removedCount,
            'source_file_name' => $fileName,
        ]);
    }

    public function promiseNotifications(array $scope, ?string $assignedEmployeeId = null): void
    {
        $today = new DateTimeImmutable('today', new DateTimeZone('Asia/Jakarta'));
        $fromDate = $today->format('Y-m-d');
        $throughDate = $today->modify('+3 days')->format('Y-m-d');
        [$conditions, $bindings] = $this->scopeConditions($scope, 'p');
        $conditions = [
            ...$conditions,
            'p.is_current = 1',
            'v.kode_tindakan = \'PTP\'',
            'v.tanggal_janji BETWEEN :ptp_from_date AND :ptp_through_date',
        ];
        $bindings[':ptp_from_date'] = $fromDate;
        $bindings[':ptp_through_date'] = $throughDate;
        if ($assignedEmployeeId !== null) {
            $conditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic assigned_pic
                WHERE assigned_pic.kode_kantor = p.kode_kantor
                  AND assigned_pic.nomor_rekening = p.nomor_rekening
                  AND assigned_pic.employee_id = :ptp_assigned_employee_id
            )';
            $bindings[':ptp_assigned_employee_id'] = $assignedEmployeeId;
        }

        try {
            $statement = $this->db->prepare(
                'SELECT v.id AS visit_id, p.id AS ph_account_id, p.nomor_rekening,
                        p.nama_nasabah, p.kode_kantor, p.nama_kantor, p.created AS closing_date,
                        v.tanggal_janji, v.nominal_janji, v.created_by_employee_id, v.created_by_name
                 FROM collection_ph_unhandled p
                 INNER JOIN collection_ph_visits v ON v.ph_account_id = p.id
                 INNER JOIN (
                    SELECT ph_account_id, MAX(id) AS latest_ptp_id
                    FROM collection_ph_visits
                    WHERE kode_tindakan = \'PTP\' AND tanggal_janji IS NOT NULL
                    GROUP BY ph_account_id
                 ) latest_ptp ON latest_ptp.latest_ptp_id = v.id
                 WHERE ' . implode(' AND ', $conditions) . '
                 ORDER BY v.tanggal_janji ASC, p.nama_nasabah ASC
                 LIMIT 100'
            );
            $statement->execute($bindings);
            $items = array_map(static function (array $row): array {
                return [
                    'visit_id' => (int) $row['visit_id'],
                    'ph_account_id' => (int) $row['ph_account_id'],
                    'nomor_rekening' => (string) $row['nomor_rekening'],
                    'nama_nasabah' => (string) ($row['nama_nasabah'] ?? ''),
                    'kode_kantor' => (string) ($row['kode_kantor'] ?? ''),
                    'nama_kantor' => (string) ($row['nama_kantor'] ?? ''),
                    'closing_date' => (string) $row['closing_date'],
                    'tanggal_janji' => (string) $row['tanggal_janji'],
                    'nominal_janji' => $row['nominal_janji'] === null ? null : (string) $row['nominal_janji'],
                    'employee_id' => (string) $row['created_by_employee_id'],
                    'employee_name' => (string) $row['created_by_name'],
                ];
            }, $statement->fetchAll(PDO::FETCH_ASSOC));

            sendResponse(200, 'Pengingat janji PTP berhasil dimuat.', [
                'items' => $items,
                'today' => $fromDate,
                'through_date' => $throughDate,
                'assigned_only' => $assignedEmployeeId !== null,
            ]);
        } catch (Throwable $error) {
            error_log('Collection PH PTP notifications failed: ' . $error->getMessage());
            sendResponse(500, 'Pengingat janji PTP gagal dimuat.', null);
        }
    }

    private function promiseStatus(array $item): string
    {
        if ((int) ($item['promise_count'] ?? 0) > 0
            && (int) ($item['outstanding_amount_cents'] ?? 0) <= 0) return 'paid';
        if ((int) ($item['paid_amount_cents'] ?? 0) > 0) return 'partial';
        if ((int) ($item['overdue_count'] ?? 0) > 0) return 'overdue';
        if ((int) ($item['due_today_count'] ?? 0) > 0) return 'due';
        return 'upcoming';
    }

    public function promiseList(array $query, array $scope, ?string $assignedEmployeeId = null): void
    {
        $officeFilters = $this->resolveOfficeFilters($query, $scope, 'p');
        $account = trim((string) ($query['account'] ?? ''));
        if (strlen($account) > 50 || preg_match('/[\x00-\x1F\x7F]/', $account)) {
            sendResponse(422, 'Nomor rekening tidak valid.', null);
        }
        $search = trim((string) ($query['q'] ?? ''));
        if (strlen($search) > 120) $search = substr($search, 0, 120);
        $conditions = [
            ...$officeFilters['conditions'],
            'p.is_current = 1',
            'v.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\')',
            'v.tanggal_janji IS NOT NULL',
            'COALESCE(v.nominal_janji, 0) > 0',
        ];
        $bindings = $officeFilters['bindings'];
        $promiseCode = strtoupper(trim((string) ($query['promise_action'] ?? '')));
        if ($promiseCode !== '' && $promiseCode !== 'ALL') {
            if (!in_array($promiseCode, ['PTP', 'PET', 'PPK', 'LNS', 'RES'], true)) sendResponse(422, 'Jenis janji bayar tidak valid.', null);
            $conditions[] = 'v.kode_tindakan = :promise_action';
            $bindings[':promise_action'] = $promiseCode;
        }
        $employeeFilter = trim((string) ($query['employee_id'] ?? ''));
        if ($employeeFilter !== '') {
            $conditions[] = 'v.created_by_employee_id = :promise_employee_id';
            $bindings[':promise_employee_id'] = $employeeFilter;
        }
        $promiseFrom = trim((string) ($query['promise_from'] ?? ''));
        $promiseTo = trim((string) ($query['promise_to'] ?? ''));
        if ($promiseFrom !== '' && !$this->isValidDate($promiseFrom)) sendResponse(422, 'Tanggal awal janji tidak valid.', null);
        if ($promiseTo !== '' && !$this->isValidDate($promiseTo)) sendResponse(422, 'Tanggal akhir janji tidak valid.', null);
        if ($promiseFrom !== '') {
            $conditions[] = 'v.tanggal_janji >= :promise_from';
            $bindings[':promise_from'] = $promiseFrom;
        }
        if ($promiseTo !== '') {
            $conditions[] = 'v.tanggal_janji <= :promise_to';
            $bindings[':promise_to'] = $promiseTo;
        }
        $promiseStatus = strtolower(trim((string) ($query['promise_status'] ?? 'all')));
        if (!in_array($promiseStatus, ['all', 'partial', 'paid', 'upcoming', 'due', 'overdue'], true)) sendResponse(422, 'Status janji bayar tidak valid.', null);
        $today = (new DateTimeImmutable('today', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d');
        if ($account !== '') {
            $conditions[] = 'p.nomor_rekening = :promise_account';
            $bindings[':promise_account'] = $account;
        }
        if ($assignedEmployeeId !== null) {
            $conditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic assigned_pic
                WHERE assigned_pic.kode_kantor = p.kode_kantor
                  AND assigned_pic.nomor_rekening = p.nomor_rekening
                  AND assigned_pic.employee_id = :promise_assigned_employee_id
            )';
            $bindings[':promise_assigned_employee_id'] = $assignedEmployeeId;
        }
        if ($search !== '') {
            $conditions[] = '(p.nama_nasabah LIKE :promise_search_name OR p.nomor_rekening LIKE :promise_search_account OR p.kode_kantor LIKE :promise_search_office OR v.created_by_name LIKE :promise_search_employee)';
            $term = '%' . $search . '%';
            $bindings[':promise_search_name'] = $term;
            $bindings[':promise_search_account'] = $term;
            $bindings[':promise_search_office'] = $term;
            $bindings[':promise_search_employee'] = $term;
        }

        try {
            $latestPromiseJoin = $account === '' ? 'INNER JOIN (
                    SELECT ph_account_id, MAX(id) AS latest_promise_id
                    FROM collection_ph_visits
                    WHERE kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\')
                      AND tanggal_janji IS NOT NULL
                      AND COALESCE(nominal_janji, 0) > 0
                    GROUP BY ph_account_id
                 ) latest_promise ON latest_promise.latest_promise_id = v.id' : '';
            $orderBy = $account === '' ? 'v.tanggal_janji ASC, p.nama_nasabah ASC' : 'v.created_at DESC, v.id DESC';
            $statement = $this->db->prepare(
                'SELECT v.id AS visit_id, p.id AS ph_account_id, p.nomor_rekening, p.created AS closing_date,
                        p.nama_nasabah, p.kode_kantor, p.nama_kantor,
                        v.kode_tindakan, v.tanggal_janji, v.nominal_janji,
                        v.created_at AS recorded_at, v.created_by_employee_id, v.created_by_name,
                        v.keterangan,
                        (SELECT COUNT(*) FROM collection_ph_visits promise_count
                         WHERE promise_count.ph_account_id = p.id
                           AND promise_count.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\')
                           AND promise_count.tanggal_janji IS NOT NULL
                           AND COALESCE(promise_count.nominal_janji, 0) > 0) AS promise_count
                 FROM collection_ph_unhandled p
                 INNER JOIN collection_ph_visits v ON v.ph_account_id = p.id
                 ' . $latestPromiseJoin . '
                 WHERE ' . implode(' AND ', $conditions) . '
                 ORDER BY ' . $orderBy . '
                 LIMIT 1000'
            );
            $statement->execute($bindings);
            $items = array_map(static function (array $row): array {
                return [
                    'visit_id' => (int) $row['visit_id'],
                    'ph_account_id' => (int) $row['ph_account_id'],
                    'nomor_rekening' => (string) $row['nomor_rekening'],
                    'nama_nasabah' => (string) ($row['nama_nasabah'] ?? ''),
                    'kode_kantor' => (string) ($row['kode_kantor'] ?? ''),
                    'nama_kantor' => (string) ($row['nama_kantor'] ?? ''),
                    'kode_tindakan' => (string) $row['kode_tindakan'],
                    'tanggal_janji' => (string) $row['tanggal_janji'],
                    'nominal_janji' => $row['nominal_janji'] === null ? null : (string) $row['nominal_janji'],
                    'recorded_at' => (string) $row['recorded_at'],
                    'employee_id' => (string) $row['created_by_employee_id'],
                    'employee_name' => (string) $row['created_by_name'],
                    'note' => (string) ($row['keterangan'] ?? ''),
                    'promise_count' => (int) ($row['promise_count'] ?? 0),
                    'promise_record_count' => (int) ($row['promise_count'] ?? 0),
                    'fulfilled_count' => 0,
                    'partial_count' => 0,
                    'overdue_count' => 0,
                    'due_today_count' => 0,
                    'upcoming_count' => 0,
                    'paid_amount' => '0.00',
                    'outstanding_amount' => '0.00',
                    'paid_amount_cents' => 0,
                    'outstanding_amount_cents' => 0,
                    'settlement_timing' => null,
                    'outstanding_due_date' => null,
                    'closing_date' => (string) ($row['closing_date'] ?? ''),
                    'amount_call' => null,
                    'last_payment_date' => null,
                    'last_payment_amount' => null,
                    'amount_call_available' => false,
                ];
            }, $statement->fetchAll(PDO::FETCH_ASSOC));
            $actualDate = (new DateTimeImmutable('today', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d');
            $accountIds = array_values(array_unique(array_map(static fn(array $item): int => (int) $item['ph_account_id'], $items)));
            if ($accountIds !== []) {
                $placeholders = implode(',', array_fill(0, count($accountIds), '?'));
                $historyStatement = $this->db->prepare(
                    'SELECT id, ph_account_id, kode_tindakan, tanggal_janji, nominal_janji, created_at
                     FROM collection_ph_visits
                     WHERE ph_account_id IN (' . $placeholders . ')
                       AND kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\')
                       AND tanggal_janji IS NOT NULL
                       AND COALESCE(nominal_janji, 0) > 0
                     ORDER BY ph_account_id ASC, tanggal_janji ASC, created_at ASC, id ASC'
                );
                $historyStatement->execute($accountIds);
                $historyByAccount = [];
                foreach ($historyStatement->fetchAll(PDO::FETCH_ASSOC) as $historyRow) {
                    $historyByAccount[(int) $historyRow['ph_account_id']][] = $historyRow;
                }
            }
            $officeCodes = array_column($officeFilters['offices'], 'kode_kantor');
            $cacheByClosingDate = [];
            $cacheReadyByClosingDate = [];
            foreach (array_unique(array_column($items, 'closing_date')) as $closingDate) {
                if (!is_string($closingDate) || !$this->isValidDate($closingDate)) continue;
                $amountCall = $this->ensureAmountCallCache($closingDate, $actualDate, $officeCodes, true, false);
                $cacheReadyByClosingDate[$closingDate] = !empty($amountCall['ready']);
                if (empty($amountCall['ready'])) continue;
                $cacheItems = $this->db->prepare(
                    'SELECT kode_kantor, no_rekening, amount_call, last_payment_date, last_payment_amount
                     FROM collection_ph_amount_call_cache_items WHERE cache_key = :cache_key'
                );
                $cacheItems->execute([':cache_key' => $amountCall['cache_key']]);
                foreach ($cacheItems->fetchAll(PDO::FETCH_ASSOC) as $payment) {
                    $key = (string) $payment['kode_kantor'] . '|' . (string) $payment['no_rekening'];
                    $cacheByClosingDate[$closingDate][$key] = $payment;
                }
            }
            foreach ($items as &$item) {
                $payment = $cacheByClosingDate[$item['closing_date']][$item['kode_kantor'] . '|' . $item['nomor_rekening']] ?? null;
                if ($payment === null) {
                    if (!empty($cacheReadyByClosingDate[$item['closing_date']])) {
                        $item['amount_call'] = '0.00';
                        $item['last_payment_date'] = null;
                        $item['last_payment_amount'] = null;
                        $item['amount_call_available'] = true;
                    }
                    continue;
                }
                $item['amount_call'] = (string) $payment['amount_call'];
                $item['last_payment_date'] = $payment['last_payment_date'] === null ? null : (string) $payment['last_payment_date'];
                $item['last_payment_amount'] = $payment['last_payment_amount'] === null ? null : (string) $payment['last_payment_amount'];
                $item['amount_call_available'] = true;
            }
            unset($item);
            foreach ($items as &$item) {
                $history = $historyByAccount[(int) $item['ph_account_id']] ?? [];
                $paymentCents = $item['amount_call_available']
                    ? max(0, (int) round((float) ($item['amount_call'] ?? 0) * 100))
                    : 0;
                $lastPaymentDate = trim((string) ($item['last_payment_date'] ?? ''));
                $availablePaymentCents = $paymentCents;
                $fulfilledCount = 0;
                $partialCount = 0;
                $overdueCount = 0;
                $dueTodayCount = 0;
                $upcomingCount = 0;
                $paidAmountCents = 0;
                $outstandingAmountCents = 0;
                $outstandingDueDates = [];
                $latestTiming = null;
                foreach ($history as $historyRow) {
                    $dueDate = (string) $historyRow['tanggal_janji'];
                    $nominalCents = max(0, (int) round((float) $historyRow['nominal_janji'] * 100));
                    // Amount Call is the period total; allocate it by due date.
                    // Visit records can be entered after the payment transaction.
                    $paidForPromiseCents = min($nominalCents, $availablePaymentCents);
                    $availablePaymentCents -= $paidForPromiseCents;
                    $remainingCents = max(0, $nominalCents - $paidForPromiseCents);
                    $paidAmountCents += $paidForPromiseCents;
                    $outstandingAmountCents += $remainingCents;
                    if ($remainingCents === 0) {
                        $fulfilledCount++;
                        if ((int) $historyRow['id'] === (int) $item['visit_id'] && $lastPaymentDate !== '') {
                            $latestTiming = $lastPaymentDate < $dueDate ? 'early' : ($lastPaymentDate === $dueDate ? 'on_time' : 'late');
                        }
                    } else {
                        if ($paidForPromiseCents > 0) $partialCount++;
                        $outstandingDueDates[] = $dueDate;
                        if ($dueDate < $actualDate) $overdueCount++;
                        elseif ($dueDate === $actualDate) $dueTodayCount++;
                        else $upcomingCount++;
                    }
                }
                $item['promise_count'] = count($history);
                $item['fulfilled_count'] = $fulfilledCount;
                $item['promise_record_count'] = count($history);
                $item['partial_count'] = $partialCount;
                $item['overdue_count'] = $overdueCount;
                $item['due_today_count'] = $dueTodayCount;
                $item['upcoming_count'] = $upcomingCount;
                $item['paid_amount_cents'] = $paidAmountCents;
                $item['outstanding_amount_cents'] = $outstandingAmountCents;
                $item['paid_amount'] = number_format($paidAmountCents / 100, 2, '.', '');
                $item['outstanding_amount'] = number_format($outstandingAmountCents / 100, 2, '.', '');
                $item['settlement_timing'] = $latestTiming;
                sort($outstandingDueDates, SORT_STRING);
                $item['outstanding_due_date'] = $outstandingDueDates[0] ?? null;
            }
            unset($item);
            if ($promiseStatus !== 'all') {
                $items = array_values(array_filter(
                    $items,
                    fn (array $item): bool => $this->promiseStatus($item) === $promiseStatus
                ));
            }
            if (($query['export_xlsx'] ?? '') === '1') {
                $headings = ['Nama debitur', 'Nomor rekening', 'Kode kantor', 'Nama kantor', 'Jumlah janji', 'Catatan janji', 'Janji ditepati', 'Jenis janji terakhir', 'Tanggal janji terakhir', 'Nominal janji terakhir', 'Status pemantauan', 'Nominal dibayar untuk janji', 'Sisa janji', 'Amount Collect', 'Tanggal pembayaran terakhir', 'Nominal pembayaran terakhir', 'Petugas', 'Tanggal dicatat'];
                $worksheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>'
                    . $this->visitRecapXlsxRow(1, $headings, true);
                $rowNumber = 1;
                foreach ($items as $item) {
                    $rowNumber++;
                    $statusCode = $this->promiseStatus($item);
                    $progressLabel = (int) $item['paid_amount_cents'] > 0
                        ? 'Dibayar Rp ' . number_format((int) $item['paid_amount_cents'] / 100, 0, ',', '.')
                            . ((int) $item['outstanding_amount_cents'] > 0
                                ? ' · Sisa Rp ' . number_format((int) $item['outstanding_amount_cents'] / 100, 0, ',', '.')
                                : '')
                        : '';
                    $statusLabel = $statusCode === 'paid'
                        ? trim('Sudah bayar' . match ($item['settlement_timing'] ?? null) {
                            'early' => ' · Lebih awal',
                            'on_time' => ' · Tepat waktu',
                            'late' => ' · Terlambat',
                            default => '',
                        })
                        : ($statusCode === 'partial'
                            ? (((int) $item['fulfilled_count'] > 0 && (int) $item['partial_count'] === 0)
                                ? 'Sebagian janji lunas'
                                : 'Dibayar sebagian')
                                . ((int) $item['overdue_count'] > 0 ? ' · Terlewat' : ((int) $item['due_today_count'] > 0 ? ' · Jatuh tempo hari ini' : ''))
                            : trim($progressLabel . ($progressLabel !== '' ? ' · ' : '') . match ($statusCode) {
                                'due' => 'Hari ini',
                                'overdue' => 'Terlewat',
                                default => 'Belum bayar',
                            }));
                    $worksheet .= $this->visitRecapXlsxRow($rowNumber, [
                        $item['nama_nasabah'], $item['nomor_rekening'], $item['kode_kantor'], $item['nama_kantor'],
                        ['value' => $item['promise_count'], 'numeric' => true],
                        ['value' => $item['promise_record_count'], 'numeric' => true],
                        ['value' => $item['fulfilled_count'] . '/' . $item['promise_count'] . ' lunas; ' . $item['partial_count'] . ' sebagian'],
                        $item['kode_tindakan'], $item['tanggal_janji'],
                        ['value' => $item['nominal_janji'], 'numeric' => true], $statusLabel,
                        ['value' => $item['paid_amount'], 'numeric' => true],
                        ['value' => $item['outstanding_amount'], 'numeric' => true],
                        ['value' => $item['amount_call'], 'numeric' => true], $item['last_payment_date'],
                        ['value' => $item['last_payment_amount'], 'numeric' => true], $item['employee_name'], $item['recorded_at'],
                    ]);
                }
                $lastColumn = $this->xlsxColumnName(count($headings));
                $worksheet .= '</sheetData><autoFilter ref="A1:' . $lastColumn . $rowNumber . '"/></worksheet>';
                $xlsx = $this->buildReportXlsx('Janji Bayar', $worksheet);
                header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                header('Content-Disposition: attachment; filename="janji-bayar-' . $actualDate . '.xlsx"');
                header('Cache-Control: private, no-store, no-cache, must-revalidate');
                header('X-Content-Type-Options: nosniff');
                echo $xlsx;
                exit;
            }
            sendResponse(200, 'Janji bayar berhasil dimuat.', [
                'items' => $items,
                'offices' => $officeFilters['offices'],
                'korwils' => $officeFilters['korwils'],
                'amount_call_actual_date' => $actualDate,
            ]);
        } catch (Throwable $error) {
            error_log('Collection PH promise list failed: ' . $error->getMessage());
            sendResponse(500, 'Daftar janji bayar gagal dimuat.', null);
        }
    }

    public function deletePicMappings(array $input, array $scope, array $actor): void
    {
        $employeeId = $this->inputString($input, 'employee_id');
        $created = $this->inputString($input, 'created');
        if ($employeeId === '' || strlen($employeeId) > 40 || preg_match('/[\x00-\x1F\x7F]/', $employeeId)) {
            sendResponse(422, 'Pegawai yang dipilih tidak valid.', null);
        }
        if (!$this->isValidDate($created)) {
            sendResponse(422, 'Tanggal Closing tidak valid.', null);
        }

        $officeFilters = $this->resolveOfficeFilters($input, $scope, 'p');
        $conditions = [
            ...$officeFilters['conditions'],
            'p.is_current = 1',
            'p.created = :pic_delete_created',
            'pic.employee_id = :pic_delete_employee',
        ];
        $bindings = $officeFilters['bindings'] + [
            ':pic_delete_created' => $created,
            ':pic_delete_employee' => $employeeId,
        ];

        try {
            $this->db->beginTransaction();
            $statement = $this->db->prepare(
                'DELETE pic
                 FROM collection_ph_debtor_pic pic
                 INNER JOIN collection_ph_unhandled p
                   ON p.kode_kantor = pic.kode_kantor
                  AND p.nomor_rekening = pic.nomor_rekening
                 WHERE ' . implode(' AND ', $conditions)
            );
            $statement->execute($bindings);
            $deletedCount = $statement->rowCount();
            $this->db->commit();
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            error_log('Collection PH mapping delete failed: ' . $error->getMessage());
            sendResponse(500, 'Mapping PH pegawai gagal dihapus.', null);
        }

        $metadata = [
            'scope' => (string) ($scope['type'] ?? 'unknown'),
            'target' => $employeeId,
            'target_count' => $deletedCount,
            'closing_date' => $created,
        ];
        if ($officeFilters['selected_office'] !== '') {
            $metadata['office_code'] = $officeFilters['selected_office'];
        }
        visitinAuditLogWrite(
            $actor,
            'collection.ph_pic_deleted',
            'collection_ph_debtor_pic',
            $employeeId,
            'Mapping PH pegawai dihapus',
            $metadata
        );

        sendResponse(200, 'Mapping PH pegawai berhasil dihapus.', [
            'employee_id' => $employeeId,
            'deleted_count' => $deletedCount,
        ]);
    }

    public function picEmployees(array $query, array $scope): void
    {
        $officeCode = $this->queryString($query, 'kode_kantor', 10);
        $created = $this->queryString($query, 'created', 10);
        if ($officeCode === '' || !$this->isValidDate($created)) {
            sendResponse(422, 'Kantor dan tanggal Closing harus diisi dengan benar.', null);
        }

        $office = null;
        foreach ($this->accessibleOffices($scope) as $candidate) {
            if ((string) $candidate['kode_kantor'] === $officeCode) {
                $office = $candidate;
                break;
            }
        }
        if ($office === null) {
            sendResponse(403, 'Kantor yang dipilih berada di luar cakupan akses akun.', null);
        }

        try {
            $employees = $this->loadActiveEmployeesForOffice($officeCode);
            $assignedCounts = $this->picAssignmentCounts($officeCode, $created);
            foreach ($employees as &$employee) {
                $employee['assigned_count'] = $assignedCounts[$employee['employee_id']] ?? 0;
            }
            unset($employee);

            sendResponse(200, 'Daftar pegawai aktif berhasil dimuat.', [
                'office_code' => $officeCode,
                'employees' => $employees,
            ]);
        } catch (Throwable $error) {
            error_log('Collection PH active employees lookup failed: ' . $error->getMessage());
            sendResponse(502, 'Daftar pegawai aktif kantor gagal dimuat dari DevSSO.', null);
        }
    }

    public function exportPicMappings(array $query, array $scope): void
    {
        $created = $this->queryString($query, 'created', 10);
        $officeFilter = $this->queryString($query, 'kode_kantor', 10);
        if (!$this->isValidDate($created)) {
            sendResponse(422, 'Tanggal Closing tidak valid.', null);
        }
        if ($officeFilter !== '') {
            $officeIsAccessible = false;
            foreach ($this->accessibleOffices($scope) as $office) {
                if ((string) $office['kode_kantor'] === $officeFilter) {
                    $officeIsAccessible = true;
                    break;
                }
            }
            if (!$officeIsAccessible) {
                sendResponse(403, 'Kantor yang dipilih berada di luar cakupan akses akun.', null);
            }
        }

        try {
            [$scopeConditions, $bindings] = $this->scopeConditions($scope, 'p');
            $conditions = [
                'p.is_current = 1',
                'p.created = :pic_export_created',
                'p.kode_kantor IS NOT NULL',
                "p.kode_kantor <> ''",
            ];
            $bindings[':pic_export_created'] = $created;
            if ($officeFilter !== '') {
                $conditions[] = 'p.kode_kantor = :pic_export_office';
                $bindings[':pic_export_office'] = $officeFilter;
            }
            $conditions = [...$conditions, ...$scopeConditions];
            $statement = $this->db->prepare(
                'SELECT p.kode_kantor, p.nomor_rekening, COALESCE(pic.employee_id, "") AS id_peg
                 FROM collection_ph_unhandled p
                 LEFT JOIN collection_ph_debtor_pic pic
                   ON pic.kode_kantor = p.kode_kantor
                  AND pic.nomor_rekening = p.nomor_rekening
                 WHERE ' . implode(' AND ', $conditions) . '
                 ORDER BY p.kode_kantor ASC, p.nomor_rekening ASC'
            );
            $statement->execute($bindings);

            $rowNumber = 1;
            $worksheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                . '<sheetViews><sheetView showGridLines="0" workbookViewId="0">'
                . '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                . '<cols><col min="1" max="1" width="16" customWidth="1"/><col min="2" max="2" width="24" customWidth="1"/><col min="3" max="3" width="20" customWidth="1"/></cols>'
                . '<sheetData>' . $this->mappingXlsxRow(1, ['kode_kantor', 'no_rekening', 'id_peg']);
            while ($row = $statement->fetch(PDO::FETCH_ASSOC)) {
                $rowNumber++;
                $worksheet .= $this->mappingXlsxRow($rowNumber, [
                    (string) $row['kode_kantor'],
                    (string) $row['nomor_rekening'],
                    (string) $row['id_peg'],
                ]);
            }
            $worksheet .= '</sheetData><autoFilter ref="A1:C' . $rowNumber . '"/></worksheet>';
            $xlsx = $this->buildMappingXlsx([
                '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                    . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                    . '<Default Extension="xml" ContentType="application/xml"/>'
                    . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                    . '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                    . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                    . '</Types>',
                '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                    . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                    . '</Relationships>',
                'xl/workbook.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                    . '<sheets><sheet name="Mapping Hapus Buku" sheetId="1" r:id="rId1"/></sheets></workbook>',
                'xl/_rels/workbook.xml.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                    . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
                    . '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                    . '</Relationships>',
                'xl/styles.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                    . '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>'
                    . '<fills count="1"><fill><patternFill patternType="none"/></fill></fills>'
                    . '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
                    . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
                    . '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
                    . '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
                    . '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
                'xl/worksheets/sheet1.xml' => $worksheet,
            ]);
            header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            header('Content-Disposition: attachment; filename="mapping-hapus-buku-' . $created . '.xlsx"');
            header('Cache-Control: no-store, no-cache, must-revalidate');
            echo $xlsx;
            exit;
        } catch (Throwable $error) {
            error_log('Collection PH PIC mapping export failed: ' . $error->getMessage());
            sendResponse(500, 'Ekspor mapping PH gagal dibuat.', null);
        }
    }

    private function mappingXlsxRow(int $rowNumber, array $values): string
    {
        $columns = ['A', 'B', 'C'];
        $xml = '<row r="' . $rowNumber . '">';
        foreach ($columns as $index => $column) {
            $value = htmlspecialchars((string) ($values[$index] ?? ''), ENT_XML1 | ENT_QUOTES, 'UTF-8');
            $xml .= '<c r="' . $column . $rowNumber . '" s="1" t="inlineStr"><is><t xml:space="preserve">' . $value . '</t></is></c>';
        }
        return $xml . '</row>';
    }

    private function visitRecapXlsxRow(int $rowNumber, array $values, bool $header = false): string
    {
        $xml = '<row r="' . $rowNumber . '">';
        foreach ($values as $index => $cell) {
            $column = $this->xlsxColumnName($index + 1);
            $numeric = is_array($cell) && ($cell['numeric'] ?? false) === true;
            $value = is_array($cell) ? ($cell['value'] ?? '') : $cell;
            $text = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', '', (string) ($value ?? '')) ?? '';
            if ($text === '') continue;
            if ($numeric && $text !== '' && preg_match('/^-?\d+(?:\.\d+)?$/D', $text)) {
                $xml .= '<c r="' . $column . $rowNumber . '" s="2"><v>' . $text . '</v></c>';
                continue;
            }
            $style = $header ? '3' : '1';
            $escaped = htmlspecialchars($text, ENT_XML1 | ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
            $xml .= '<c r="' . $column . $rowNumber . '" s="' . $style . '" t="inlineStr"><is><t xml:space="preserve">'
                . $escaped . '</t></is></c>';
        }
        return $xml . '</row>';
    }

    private function xlsxColumnName(int $column): string
    {
        $name = '';
        while ($column > 0) {
            $column--;
            $name = chr(65 + ($column % 26)) . $name;
            $column = intdiv($column, 26);
        }
        return $name;
    }

    private function buildReportXlsx(string $sheetName, string $worksheet): string
    {
        $escapedSheetName = htmlspecialchars($sheetName, ENT_XML1 | ENT_QUOTES, 'UTF-8');
        return $this->buildMappingXlsx([
            '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
                . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                . '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
            '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
            'xl/workbook.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' . $escapedSheetName . '" sheetId="1" r:id="rId1"/></sheets></workbook>',
            'xl/_rels/workbook.xml.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
            'xl/styles.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                . '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="1"><fill><patternFill patternType="none"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
            'xl/worksheets/sheet1.xml' => $worksheet,
        ]);
    }

    private function buildMappingXlsx(array $files): string
    {
        $localFiles = '';
        $centralDirectory = '';
        $offset = 0;
        $dosDate = 33;
        foreach ($files as $name => $contents) {
            $name = (string) $name;
            $contents = (string) $contents;
            $compressed = gzdeflate($contents, 6, ZLIB_ENCODING_RAW);
            if ($compressed === false) {
                throw new RuntimeException('Data Excel gagal dikompres.');
            }
            $crc = (int) hexdec(hash('crc32b', $contents));
            $compressedSize = strlen($compressed);
            $size = strlen($contents);
            $nameLength = strlen($name);
            $localHeader = pack('VvvvvvVVVvv', 0x04034b50, 20, 0, 8, 0, $dosDate, $crc, $compressedSize, $size, $nameLength, 0);
            $localFiles .= $localHeader . $name . $compressed;
            $centralDirectory .= pack('VvvvvvvVVVvvvvvVV', 0x02014b50, 20, 20, 0, 8, 0, $dosDate, $crc, $compressedSize, $size, $nameLength, 0, 0, 0, 0, 0, $offset)
                . $name;
            $offset += strlen($localHeader) + $nameLength + $compressedSize;
        }
        $entryCount = count($files);
        $endRecord = pack('VvvvvVVv', 0x06054b50, 0, 0, $entryCount, $entryCount, strlen($centralDirectory), strlen($localFiles), 0);
        return $localFiles . $centralDirectory . $endRecord;
    }

    public function myAccounts(array $query, array $scope, array $actor): void
    {
        $employeeId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
        if ($employeeId === '') {
            sendResponse(401, 'Sesi pengguna tidak memiliki identitas pegawai.', null);
        }

        $isAdmin = visitinRbacIsAdmin($actor);
        if (!$isAdmin) {
            try {
                $assigned = $this->db->prepare(
                    'SELECT COUNT(*) FROM collection_ph_debtor_pic WHERE employee_id = :employee_id'
                );
                $assigned->execute([':employee_id' => $employeeId]);
                if ((int) $assigned->fetchColumn() < 1) {
                    sendResponse(403, 'Belum ada rekening PH yang dipetakan ke akun ini.', null);
                }
            } catch (Throwable $error) {
                error_log('Collection PH assigned accounts check failed: ' . $error->getMessage());
                sendResponse(500, 'Daftar rekening PH yang dipetakan gagal diperiksa.', null);
            }
        }

        // Account Handle is always limited to the logged-in employee's assignments,
        // including administrators who also have mapping-management access.
        $this->list($query, $scope, $employeeId);
    }

    public function assignPics(array $input, array $scope, array $actor): void
    {
        $officeCode = $this->inputString($input, 'kode_kantor');
        $created = $this->inputString($input, 'created');
        $employeeId = $this->inputString($input, 'employee_id');
        $rawAccounts = $input['accounts'] ?? null;
        if ($officeCode === '' || strlen($officeCode) > 10 || !$this->isValidDate($created)) {
            sendResponse(422, 'Kantor dan tanggal Closing tidak valid.', null);
        }
        if ($employeeId === '' || strlen($employeeId) > 40) {
            sendResponse(422, 'Pegawai yang dipilih tidak valid.', null);
        }
        if (!is_array($rawAccounts) || count($rawAccounts) < 1 || count($rawAccounts) > 100) {
            sendResponse(422, 'Pilih 1 sampai 100 rekening dalam satu mapping.', null);
        }

        $accounts = [];
        foreach ($rawAccounts as $account) {
            if (!is_string($account)) {
                sendResponse(422, 'Nomor rekening pada mapping tidak valid.', null);
            }
            $account = trim($account);
            if ($account === '' || strlen($account) > 50) {
                sendResponse(422, 'Nomor rekening pada mapping tidak valid.', null);
            }
            $accounts[] = $account;
        }
        $accounts = array_values(array_unique($accounts));

        $officeIsAccessible = false;
        foreach ($this->accessibleOffices($scope) as $office) {
            if ((string) $office['kode_kantor'] === $officeCode) {
                $officeIsAccessible = true;
                break;
            }
        }
        if (!$officeIsAccessible) {
            sendResponse(403, 'Kantor yang dipilih berada di luar cakupan akses akun.', null);
        }

        try {
            $employees = $this->loadActiveEmployeesForOffice($officeCode);
            $employee = null;
            foreach ($employees as $candidate) {
                if ($candidate['employee_id'] === $employeeId) {
                    $employee = $candidate;
                    break;
                }
            }
            if ($employee === null) {
                sendResponse(422, 'Pegawai tidak terdaftar sebagai pegawai aktif di kantor tersebut.', null);
            }

            [$scopeConditions, $scopeBindings] = $this->scopeConditions($scope, 'p');
            $accountPlaceholders = [];
            $bindings = $scopeBindings + [
                ':pic_assign_office' => $officeCode,
                ':pic_assign_created' => $created,
            ];
            foreach ($accounts as $index => $account) {
                $parameter = ':pic_assign_account_' . $index;
                $accountPlaceholders[] = $parameter;
                $bindings[$parameter] = $account;
            }
            $validity = [
                'p.is_current = 1',
                'p.created = :pic_assign_created',
                'p.kode_kantor = :pic_assign_office',
                'p.nomor_rekening IN (' . implode(', ', $accountPlaceholders) . ')',
                ...$scopeConditions,
            ];
            $validAccountsQuery = $this->db->prepare(
                'SELECT DISTINCT p.nomor_rekening
                 FROM collection_ph_unhandled p
                 WHERE ' . implode(' AND ', $validity)
            );
            $validAccountsQuery->execute($bindings);
            $validAccounts = array_fill_keys(array_map('strval', $validAccountsQuery->fetchAll(PDO::FETCH_COLUMN)), true);
            if (count($validAccounts) !== count($accounts)) {
                sendResponse(422, 'Ada rekening yang bukan bagian dari kantor atau snapshot Closing terpilih.', null);
            }

            $actorId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
            if ($actorId === '') {
                sendResponse(401, 'Sesi pengguna tidak memiliki identitas pegawai.', null);
            }
            $actorName = trim((string) ($actor['full_name'] ?? $actor['nama'] ?? $actorId));
            $nowWib = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
            $timestamp = $nowWib->format('Y-m-d H:i:s');

            $this->db->beginTransaction();
            $save = $this->db->prepare(
                'INSERT INTO collection_ph_debtor_pic
                    (kode_kantor, nomor_rekening, employee_id, employee_name, employee_job_position,
                     assigned_by_employee_id, assigned_by_name, created_at, updated_at)
                 VALUES
                    (:kode_kantor, :nomor_rekening, :employee_id, :employee_name, :employee_job_position,
                     :assigned_by_employee_id, :assigned_by_name, :created_at, :updated_at)
                 ON DUPLICATE KEY UPDATE
                    employee_id = VALUES(employee_id),
                    employee_name = VALUES(employee_name),
                    employee_job_position = VALUES(employee_job_position),
                    assigned_by_employee_id = VALUES(assigned_by_employee_id),
                    assigned_by_name = VALUES(assigned_by_name),
                    updated_at = VALUES(updated_at)'
            );
            foreach ($accounts as $account) {
                $save->execute([
                    ':kode_kantor' => $officeCode,
                    ':nomor_rekening' => $account,
                    ':employee_id' => $employee['employee_id'],
                    ':employee_name' => $employee['full_name'],
                    ':employee_job_position' => $employee['job_position'] !== '' ? $employee['job_position'] : null,
                    ':assigned_by_employee_id' => $actorId,
                    ':assigned_by_name' => $actorName,
                    ':created_at' => $timestamp,
                    ':updated_at' => $timestamp,
                ]);
            }
            $assignedCounts = $this->picAssignmentCounts($officeCode, $created);
            $mappedAccounts = count($accounts);
            $this->db->commit();
            visitinAuditLogWrite(
                $actor,
                'collection.ph_pic_assigned',
                'collection_ph_debtor_pic',
                $officeCode,
                'PIC penagihan rekening PH diperbarui.',
                ['target_count' => $mappedAccounts, 'office_code' => $officeCode]
            );

            sendResponse(200, 'Mapping PIC berhasil disimpan.', [
                'office_code' => $officeCode,
                'employee' => [
                    'employee_id' => $employee['employee_id'],
                    'full_name' => $employee['full_name'],
                    'job_position' => $employee['job_position'],
                    'assigned_count' => $assignedCounts[$employeeId] ?? 0,
                ],
                'assigned_count' => $assignedCounts[$employeeId] ?? 0,
                'mapped_accounts' => $mappedAccounts,
            ]);
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            error_log('Collection PH PIC assignment failed: ' . $error->getMessage());
            sendResponse(500, 'Mapping PIC gagal disimpan. Coba lagi.', null);
        }
    }

    public function importPicMappings(array $input, array $scope, array $actor): void
    {
        $created = $this->inputString($input, 'created');
        $officeFilter = $this->inputString($input, 'kode_kantor');
        $rawMappings = $input['mappings'] ?? null;
        if (!$this->isValidDate($created)) {
            sendResponse(422, 'Tanggal Closing tidak valid.', null);
        }
        if ($officeFilter !== '' && strlen($officeFilter) > 10) {
            sendResponse(422, 'Kode kantor tidak valid.', null);
        }
        if (!is_array($rawMappings) || count($rawMappings) < 1 || count($rawMappings) > 5000) {
            sendResponse(422, 'Setiap batch harus berisi 1 sampai 5.000 baris mapping.', null);
        }

        $mappings = [];
        $accounts = [];
        $seenMappings = [];
        foreach ($rawMappings as $index => $mapping) {
            if (!is_array($mapping)
                || !is_string($mapping['no_rekening'] ?? null)
                || !is_string($mapping['id_peg'] ?? null)
                || (isset($mapping['kode_kantor']) && !is_string($mapping['kode_kantor']))) {
                sendResponse(422, 'Kolom no_rekening dan id_peg harus berupa teks.', null);
            }
            $account = trim($mapping['no_rekening']);
            $employeeId = trim($mapping['id_peg']);
            $rowOffice = trim((string) ($mapping['kode_kantor'] ?? ''));
            $sourceRow = filter_var($mapping['source_row'] ?? ((int) $index + 2), FILTER_VALIDATE_INT);
            if ($sourceRow === false || $sourceRow < 2 || $sourceRow > 10000000) {
                sendResponse(422, 'Nomor baris file tidak valid.', null);
            }
            if ($account === '' || strlen($account) > 50 || $employeeId === '' || strlen($employeeId) > 40 || strlen($rowOffice) > 10) {
                sendResponse(422, 'Nomor rekening atau id_peg pada baris ' . $sourceRow . ' tidak valid.', null);
            }
            $mappingKey = $rowOffice !== '' ? $rowOffice . "\0" . $account : $account;
            if (isset($seenMappings[$mappingKey])) {
                sendResponse(422, 'Nomor rekening duplikat pada file: ' . $account . '.', null);
            }
            $seenMappings[$mappingKey] = true;
            $accounts[$account] = true;
            $mappings[] = ['no_rekening' => $account, 'id_peg' => $employeeId, 'kode_kantor' => $rowOffice, 'source_row' => $sourceRow];
        }
        $accounts = array_keys($accounts);

        if ($officeFilter !== '') {
            $officeIsAccessible = false;
            foreach ($this->accessibleOffices($scope) as $office) {
                if ((string) $office['kode_kantor'] === $officeFilter) {
                    $officeIsAccessible = true;
                    break;
                }
            }
            if (!$officeIsAccessible) {
                sendResponse(403, 'Kantor yang dipilih berada di luar cakupan akses akun.', null);
            }
        }

        try {
            [$scopeConditions, $scopeBindings] = $this->scopeConditions($scope, 'p');
            $accountPlaceholders = [];
            $bindings = $scopeBindings + [':pic_import_created' => $created];
            if ($officeFilter !== '') {
                $scopeConditions[] = 'p.kode_kantor = :pic_import_office';
                $bindings[':pic_import_office'] = $officeFilter;
            }
            foreach ($accounts as $index => $account) {
                $parameter = ':pic_import_account_' . $index;
                $accountPlaceholders[] = $parameter;
                $bindings[$parameter] = $account;
            }
            $accountQuery = $this->db->prepare(
                'SELECT DISTINCT p.kode_kantor, p.nomor_rekening
                 FROM collection_ph_unhandled p
                 WHERE p.is_current = 1
                   AND p.created = :pic_import_created
                   AND p.nomor_rekening IN (' . implode(', ', $accountPlaceholders) . ')'
                   . ($scopeConditions ? ' AND ' . implode(' AND ', $scopeConditions) : '')
            );
            $accountQuery->execute($bindings);

            $officeByAccount = [];
            foreach ($accountQuery->fetchAll(PDO::FETCH_ASSOC) as $row) {
                $account = (string) $row['nomor_rekening'];
                $officeByAccount[$account][(string) $row['kode_kantor']] = true;
            }
            foreach ($mappings as $index => $mapping) {
                $offices = array_keys($officeByAccount[$mapping['no_rekening']] ?? []);
                $requestedOffice = $mapping['kode_kantor'] !== '' ? $mapping['kode_kantor'] : $officeFilter;
                if ($requestedOffice !== '' && !isset($officeByAccount[$mapping['no_rekening']][$requestedOffice])) {
                    sendResponse(422, 'Rekening pada baris ' . ($index + 2) . ' tidak ditemukan di kantor yang tercantum pada file.', null);
                }
                if (count($offices) === 0) {
                    sendResponse(422, 'Rekening pada baris ' . ($index + 2) . ' tidak ditemukan pada snapshot Closing atau di luar cakupan akses.', null);
                }
                if ($requestedOffice === '' && count($offices) > 1) {
                    sendResponse(422, 'Nomor rekening ' . $mapping['no_rekening'] . ' ada di beberapa kantor. Filter kantor terlebih dahulu, lalu unduh ulang file.', null);
                }
                $mappings[$index]['kode_kantor'] = $requestedOffice !== '' ? $requestedOffice : $offices[0];
            }

            $employeesByOffice = [];
            $validMappings = [];
            $skippedInvalidEmployees = [];
            foreach ($mappings as $index => $mapping) {
                $officeCode = $mapping['kode_kantor'];
                if (!isset($employeesByOffice[$officeCode])) {
                    $employeesByOffice[$officeCode] = [];
                    foreach ($this->loadActiveEmployeesForOffice($officeCode) as $employee) {
                        $employeesByOffice[$officeCode][$employee['employee_id']] = $employee;
                    }
                }
                if (!isset($employeesByOffice[$officeCode][$mapping['id_peg']])) {
                    $skippedInvalidEmployees[] = [
                        'row_number' => (int) $mapping['source_row'],
                        'id_peg' => $mapping['id_peg'],
                        'office_code' => $officeCode,
                    ];
                    continue;
                }
                $mappings[$index]['employee'] = $employeesByOffice[$officeCode][$mapping['id_peg']];
                $validMappings[] = $mappings[$index];
            }
            $mappings = $validMappings;

            if (!$mappings) {
                sendResponse(200, 'Tidak ada mapping yang disimpan karena semua id_peg tidak valid.', [
                    'mapped_count' => 0,
                    'employee_count' => 0,
                    'skipped_count' => count($skippedInvalidEmployees),
                    'skipped_invalid_employees' => $skippedInvalidEmployees,
                ]);
            }

            $actorId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
            if ($actorId === '') {
                sendResponse(401, 'Sesi pengguna tidak memiliki identitas pegawai.', null);
            }
            $actorName = trim((string) ($actor['full_name'] ?? $actor['nama'] ?? $actorId));
            $nowWib = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
            $timestamp = $nowWib->format('Y-m-d H:i:s');

            $this->db->beginTransaction();
            $save = $this->db->prepare(
                'INSERT INTO collection_ph_debtor_pic
                    (kode_kantor, nomor_rekening, employee_id, employee_name, employee_job_position,
                     assigned_by_employee_id, assigned_by_name, created_at, updated_at)
                 VALUES
                    (:kode_kantor, :nomor_rekening, :employee_id, :employee_name, :employee_job_position,
                     :assigned_by_employee_id, :assigned_by_name, :created_at, :updated_at)
                 ON DUPLICATE KEY UPDATE
                    employee_id = VALUES(employee_id),
                    employee_name = VALUES(employee_name),
                    employee_job_position = VALUES(employee_job_position),
                    assigned_by_employee_id = VALUES(assigned_by_employee_id),
                    assigned_by_name = VALUES(assigned_by_name),
                    updated_at = VALUES(updated_at)'
            );
            foreach ($mappings as $mapping) {
                $employee = $mapping['employee'];
                $save->execute([
                    ':kode_kantor' => $mapping['kode_kantor'],
                    ':nomor_rekening' => $mapping['no_rekening'],
                    ':employee_id' => $employee['employee_id'],
                    ':employee_name' => $employee['full_name'],
                    ':employee_job_position' => $employee['job_position'] !== '' ? $employee['job_position'] : null,
                    ':assigned_by_employee_id' => $actorId,
                    ':assigned_by_name' => $actorName,
                    ':created_at' => $timestamp,
                    ':updated_at' => $timestamp,
                ]);
            }
            $this->db->commit();

            $offices = array_values(array_unique(array_column($mappings, 'kode_kantor')));
            visitinAuditLogWrite(
                $actor,
                'collection.ph_pic_assigned',
                'collection_ph_debtor_pic',
                count($offices) === 1 ? $offices[0] : 'multiple',
                'Mapping PIC PH diimpor dari file.',
                [
                    'target_count' => count($mappings),
                    'skipped_invalid_employee_count' => count($skippedInvalidEmployees),
                    'office_code' => count($offices) === 1 ? $offices[0] : 'multiple',
                ]
            );

            $employeeIds = array_values(array_unique(array_column($mappings, 'id_peg')));
            sendResponse(200, count($skippedInvalidEmployees) > 0
                ? 'Mapping valid berhasil diimpor; baris dengan id_peg tidak valid dilewati.'
                : 'Mapping PIC berhasil diimpor.', [
                'mapped_count' => count($mappings),
                'employee_count' => count($employeeIds),
                'skipped_count' => count($skippedInvalidEmployees),
                'skipped_invalid_employees' => $skippedInvalidEmployees,
            ]);
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            error_log('Collection PH PIC mapping import failed: ' . $error->getMessage());
            sendResponse(500, 'Mapping dari file gagal disimpan. Periksa koneksi DevSSO lalu coba lagi.', null);
        }
    }

    private function loadActiveEmployeesForOffice(string $officeCode): array
    {
        $baseUrl = rtrim((string) env('SSO_API_BASE', ''), '/');
        $appCode = trim((string) env('SSO_APP_CODE', ''));
        $appToken = trim((string) env('SSO_APP_TOKEN', ''));
        if ($baseUrl === '' || $appCode === '' || $appToken === '') {
            throw new RuntimeException('Konfigurasi DevSSO server-side belum lengkap.');
        }

        $url = $baseUrl . '/api/simpeg/list-pegawai-aktif/cabang?'
            . http_build_query(['kode_cabang' => $officeCode]);
        $response = httpRequest(
            'GET',
            $url,
            null,
            ['App: ' . $appCode, 'X-App-Token: ' . $appToken]
        );
        $body = $response['body'] ?? [];
        if ((int) ($response['status'] ?? 0) !== 200
            || (int) ($body['status'] ?? 0) !== 200
            || !is_array($body['data'] ?? null)) {
            throw new RuntimeException('DevSSO pegawai aktif merespons HTTP ' . (int) ($response['status'] ?? 0) . '.');
        }

        $employeesById = [];
        foreach ($body['data'] as $item) {
            if (!is_array($item)) {
                throw new RuntimeException('Format pegawai aktif dari DevSSO tidak valid.');
            }
            $employeeOffice = trim((string) ($item['kode_cabang'] ?? ''));
            $employeeId = trim((string) ($item['employee_id'] ?? ''));
            $fullName = trim((string) ($item['full_name'] ?? ''));
            $jobPosition = trim((string) ($item['job_position'] ?? ''));
            if ($employeeOffice !== $officeCode || $employeeId === '' || $fullName === '') {
                continue;
            }
            $employeesById[$employeeId] = [
                'employee_id' => $employeeId,
                'full_name' => $fullName,
                'job_position' => $jobPosition,
            ];
        }

        $employees = array_values($employeesById);
        usort($employees, static fn(array $left, array $right): int => strcasecmp($left['full_name'], $right['full_name']));
        return $employees;
    }

    private function picAssignmentCounts(string $officeCode, string $created): array
    {
        $statement = $this->db->prepare(
            'SELECT pic.employee_id, COUNT(DISTINCT pic.nomor_rekening) AS assigned_count
             FROM collection_ph_debtor_pic pic
             WHERE pic.kode_kantor = :pic_count_office
               AND EXISTS (
                    SELECT 1 FROM collection_ph_unhandled p
                    WHERE p.is_current = 1 AND p.created = :pic_count_created
                      AND p.kode_kantor = pic.kode_kantor
                      AND p.nomor_rekening = pic.nomor_rekening
               )
             GROUP BY pic.employee_id'
        );
        $statement->execute([
            ':pic_count_office' => $officeCode,
            ':pic_count_created' => $created,
        ]);
        $counts = [];
        foreach ($statement->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $counts[(string) $row['employee_id']] = (int) $row['assigned_count'];
        }
        return $counts;
    }

    public function actionCatalog(?string $assignedEmployeeId = null, int|string|null $phAccountId = null, array $scope = []): void
    {
        try {
            if ($assignedEmployeeId !== null) {
                $assignedEmployeeId = trim($assignedEmployeeId);
                if ($assignedEmployeeId === '') {
                    sendResponse(401, 'Sesi pengguna tidak memiliki identitas pegawai.', null);
                }
                $assignment = $this->db->prepare(
                    'SELECT COUNT(*) FROM collection_ph_debtor_pic WHERE employee_id = :employee_id'
                );
                $assignment->execute([':employee_id' => $assignedEmployeeId]);
                if ((int) $assignment->fetchColumn() < 1) {
                    sendResponse(403, 'Akun ini belum memiliki rekening Account Handle PH.', null);
                }
            }
            // Some production databases completed the original catalog migration
            // before these two options were introduced. Repair them additively
            // when the form requests its catalog; existing server edits survive.
            try {
                collectionVisitPersonEnsureAdditionalOptions($this->db);
            } catch (Throwable $error) {
                error_log('Collection PH person catalog seed skipped: ' . $error->getMessage());
            }
            $actions = $this->db->query(
                "SELECT kode_tindakan, nama_tindakan, status_kunjungan, urutan
                 FROM collection_visit_action_catalog
                 WHERE is_active = 1
                 ORDER BY CASE status_kunjungan WHEN 'contacted' THEN 0 ELSE 1 END,
                    urutan ASC, kode_tindakan ASC"
            )->fetchAll(PDO::FETCH_ASSOC);
            $peopleMet = [];
            $personCatalogSource = 'database';
            try {
                $peopleMet = collectionVisitPersonOptions($this->db);
            } catch (Throwable $error) {
                error_log('Collection PH person catalog read failed: ' . $error->getMessage());
            }
            $personCatalogDiagnostic = null;
            if ($peopleMet === []) {
                $personCatalogSource = 'fallback';
                $peopleMet = collectionVisitPersonFallbackOptions();
                try {
                    $databaseName = (string) $this->db->query('SELECT DATABASE()')->fetchColumn();
                    $personCatalogStats = $this->db->query(
                        'SELECT COUNT(*) AS total_count,
                                COALESCE(SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END), 0) AS active_count,
                                COALESCE(SUM(CASE WHEN is_active = 1 OR person_code = \'TIDAK_ADA\' THEN 1 ELSE 0 END), 0) AS eligible_count
                         FROM collection_visit_person_catalog'
                    )->fetch(PDO::FETCH_ASSOC) ?: [];
                    $personCatalogDiagnostic = [
                        'database' => $databaseName,
                        'total_count' => (int) ($personCatalogStats['total_count'] ?? 0),
                        'active_count' => (int) ($personCatalogStats['active_count'] ?? 0),
                        'eligible_count' => (int) ($personCatalogStats['eligible_count'] ?? 0),
                    ];
                } catch (Throwable $error) {
                    error_log('Collection PH person catalog diagnostics unavailable: ' . $error->getMessage());
                }
            }
            $savedPeople = [];
            if ($phAccountId !== null && trim((string) $phAccountId) !== '') {
                $accountId = $this->positiveInteger($phAccountId, 'ID rekening');
                [$savedScopeConditions, $savedScopeBindings] = $this->scopeConditions($scope, 'p');
                $savedConditions = ['p.id = :saved_people_scoped_account_id', 'p.is_current = 1', ...$savedScopeConditions];
                $savedBindings = [':saved_people_scoped_account_id' => $accountId, ...$savedScopeBindings];
                if ($assignedEmployeeId !== null) {
                    $savedConditions[] = 'EXISTS (
                        SELECT 1 FROM collection_ph_debtor_pic saved_pic
                        WHERE saved_pic.kode_kantor = p.kode_kantor
                          AND saved_pic.nomor_rekening = p.nomor_rekening
                          AND saved_pic.employee_id = :saved_people_employee_id
                    )';
                    $savedBindings[':saved_people_employee_id'] = trim($assignedEmployeeId);
                    $savedConditions[] = 'v.created_by_employee_id = :saved_people_created_by_employee_id';
                    $savedBindings[':saved_people_created_by_employee_id'] = trim($assignedEmployeeId);
                }
                $savedPeopleQuery = $this->db->prepare(
                    'SELECT v.orang_ditemui AS relation, v.nama_orang_ditemui AS name,
                            v.telepon_orang_ditemui AS phone
                     FROM collection_ph_visits v
                     INNER JOIN (
                        SELECT MAX(id) AS latest_id
                        FROM collection_ph_visits
                        WHERE ph_account_id = :saved_people_history_account_id
                          AND nama_orang_ditemui IS NOT NULL AND TRIM(nama_orang_ditemui) <> \'\'
                          AND orang_ditemui <> \'Tidak Ada\'
                        GROUP BY orang_ditemui, LOWER(TRIM(nama_orang_ditemui))
                     ) latest ON latest.latest_id = v.id
                     INNER JOIN collection_ph_unhandled p ON p.id = v.ph_account_id
                     WHERE ' . implode(' AND ', $savedConditions) . '
                     ORDER BY v.id DESC LIMIT 100'
                );
                $savedPeopleQuery->execute([':saved_people_history_account_id' => $accountId, ...$savedBindings]);
                $savedPeople = array_map(static function (array $person): array {
                    return [
                        'relation' => (string) $person['relation'],
                        'name' => (string) $person['name'],
                        'phone' => isset($person['phone']) && trim((string) $person['phone']) !== '' ? (string) $person['phone'] : null,
                    ];
                }, $savedPeopleQuery->fetchAll(PDO::FETCH_ASSOC));
            }
            sendResponse(200, 'Katalog tindakan berhasil dimuat.', [
                'items' => array_map(static function (array $action): array {
                    return [
                        'kode_tindakan' => (string) $action['kode_tindakan'],
                        'nama_tindakan' => (string) $action['nama_tindakan'],
                        'status_kunjungan' => (string) $action['status_kunjungan'],
                        'urutan' => (int) $action['urutan'],
                    ];
                }, $actions),
                'people_met' => $peopleMet,
                'saved_people' => $savedPeople,
                'person_catalog_source' => $personCatalogSource,
                'person_catalog_diagnostic' => $personCatalogDiagnostic,
            ]);
        } catch (Throwable $error) {
            error_log('Collection PH action catalog failed: ' . $error->getMessage());
            sendResponse(500, 'Katalog tindakan kunjungan gagal dimuat.', null);
        }
    }

    public static function resolveActorScope(array $actor): array
    {
        $branchCode = trim((string)($actor['kode_kantor'] ?? ''));
        $branchName = trim((string)($actor['branch'] ?? ''));
        $unit = self::normalizeText((string)($actor['unit_kerja'] ?? ''));
        $job = self::normalizeText((string)($actor['job_position'] ?? ''));
        $requestedKorwil = trim((string)($actor['access_korwil'] ?? ''));
        $korwil = collectionOfficeResolveKorwilKey($requestedKorwil);

        $isKorwil = $requestedKorwil !== ''
            || str_contains($unit, 'area kantor wilayah')
            || str_contains($job, 'kepala kantor wilayah');
        if ($isKorwil) {
            if ($requestedKorwil === '') {
                foreach ([$branchName, $unit, $job] as $candidate) {
                    if ($korwil !== null) {
                        break;
                    }
                    $korwil = collectionOfficeResolveKorwilKey($candidate);
                }
            }

            $group = $korwil !== null ? collectionOfficeKorwilGroup($korwil) : null;
            if ($group === null) {
                sendResponse(403, 'Cakupan wilayah akun tidak dapat ditentukan.', null);
            }

            return [
                'type' => 'korwil',
                'label' => 'Wilayah ' . $group['label'],
                'kode_kantor' => null,
                'korwil' => $group['key'],
                'codes' => $group['codes'],
            ];
        }

        $role = strtolower(trim((string)($actor['role'] ?? '')));
        $isHeadOffice = $branchCode === '000'
            || $role === 'developer'
            || str_contains(self::normalizeText($branchName), 'kantor pusat')
            || str_contains($unit, 'direksi')
            || str_contains($unit, 'dewan komisaris');
        if ($isHeadOffice) {
            return [
                'type' => 'pusat',
                'label' => 'Semua kantor · Pusat',
                'kode_kantor' => null,
                'codes' => [],
            ];
        }

        if ($branchCode === '') {
            sendResponse(403, 'Kode kantor akun belum tersedia.', null);
        }

        try {
            $knownBranches = array_map(
                static fn($row): string => trim((string)($row['kode_kantor'] ?? '')),
                Database::getKodeKantor()
            );
        } catch (Throwable $error) {
            error_log('Collection PH branch scope lookup failed: ' . $error->getMessage());
            sendResponse(403, 'Daftar kantor untuk akun belum tersedia.', null);
        }

        if ($branchCode === '000' || !in_array($branchCode, $knownBranches, true)) {
            sendResponse(403, 'Cakupan kantor akun tidak dapat ditentukan.', null);
        }

        return [
            'type' => 'cabang',
            'label' => $branchName !== '' ? $branchName : 'Kantor ' . $branchCode,
            'kode_kantor' => $branchCode,
            'codes' => [],
        ];
    }

    public function debtorDetail(array $query, array $scope, ?string $assignedEmployeeId = null): void
    {
        $accountNumber = $this->queryString($query, 'account', 50);
        if ($accountNumber === '') {
            sendResponse(422, 'Nomor rekening wajib diisi.', null);
        }
        $fastInput = $this->queryString($query, 'fast', 1);
        if (!in_array($fastInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter fast tidak valid.', null);
        }
        $fastMode = $fastInput === '1';

        $closingDate = $this->queryString($query, 'created', 10);
        if ($closingDate === '') $closingDate = '2026-11-30';
        if (!$this->isValidDate($closingDate)) {
            sendResponse(422, 'Tanggal Closing tidak valid.', null);
        }
        $actualDate = $this->queryString($query, 'actual_date', 10);
        if ($actualDate === '') {
            $actualDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d');
        }
        if (!$this->isValidDate($actualDate) || $actualDate <= $closingDate) {
            sendResponse(422, 'Tanggal Actual harus sesudah tanggal Closing.', null);
        }
        $rangeStartInput = $this->queryString($query, 'range_start', 10);
        $rangeStart = $rangeStartInput !== ''
            ? $rangeStartInput
            : (new DateTimeImmutable($closingDate))->modify('+1 day')->format('Y-m-d');
        if (!$this->isValidDate($rangeStart) || $rangeStart <= $closingDate || $rangeStart > $actualDate) {
            sendResponse(422, 'Rentang tanggal harus sesudah Closing dan tidak melewati tanggal Actual.', null);
        }

        [$scopeConditions, $scopeBindings] = $this->scopeConditions($scope, 'p');
        $accountConditions = [...$scopeConditions, 'p.is_current = 1', 'p.created = :ph_detail_created', 'p.nomor_rekening = :ph_detail_account'];
        $accountBindings = $scopeBindings + [
            ':ph_detail_created' => $closingDate,
            ':ph_detail_account' => $accountNumber,
        ];
        if ($assignedEmployeeId !== null) {
            $accountConditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic assigned_pic
                WHERE assigned_pic.kode_kantor = p.kode_kantor
                  AND assigned_pic.nomor_rekening = p.nomor_rekening
                  AND assigned_pic.employee_id = :ph_detail_assigned_employee
            )';
            $accountBindings[':ph_detail_assigned_employee'] = $assignedEmployeeId;
        }

        try {
            $accountQuery = $this->db->prepare(
                'SELECT p.id, p.kode_kantor, p.nomor_rekening,
                        p.nomor_rekening_lama, p.nama_nasabah, p.nama_kantor,
                        p.alamat, p.desa, p.kecamatan, p.kabupaten_kota,
                        p.created, p.plafond, p.saldo_hapus_buku
                 FROM collection_ph_unhandled p
                 WHERE ' . implode(' AND ', $accountConditions) . '
                 ORDER BY p.source_row ASC LIMIT 1'
            );
            $accountQuery->execute($accountBindings);
            $account = $accountQuery->fetch(PDO::FETCH_ASSOC);
            if (!$account) {
                sendResponse(404, 'Rekening PH tidak ditemukan pada cakupan akun ini.', null);
            }

            if ($fastMode) {
                $fastRow = array_merge($account, [
                    'actual_date' => $actualDate,
                    'pic_employee_id' => null,
                    'pic_employee_name' => null,
                    'pic_employee_job_position' => null,
                    'amount_call' => null,
                    'last_payment_date' => null,
                    'last_payment_amount' => null,
                    'saldo_ph' => null,
                    'rekening_tabungan_csv' => '',
                    'visit_frequency' => 0,
                    'last_promise_code' => null,
                    'last_promise_at' => null,
                    'last_promise_amount' => null,
                    'last_visit_status' => null,
                    'last_visit_code' => null,
                    'last_visit_at' => null,
                ]);
                $debtor = $this->mapPhDebtor($fastRow);
                $debtor['balance_pending'] = true;
                sendResponse(200, 'Identitas rekening PH berhasil dimuat.', $debtor);
            }

            $rangeClosingDate = (new DateTimeImmutable($rangeStart))->modify('-1 day')->format('Y-m-d');
            $amountCall = $this->ensureAmountCallCache(
                $rangeClosingDate,
                $actualDate,
                [(string) $account['kode_kantor']],
                true,
                $fastMode
            );
            $balanceActualDate = $rangeStartInput !== ''
                ? (new DateTimeImmutable($actualDate))->modify('last day of this month')->format('Y-m-d')
                : $actualDate;
            $balanceAmountCall = $rangeStartInput === ''
                ? $amountCall
                : $this->ensureAmountCallCache(
                    $closingDate,
                    $balanceActualDate,
                    [(string) $account['kode_kantor']],
                    true,
                    $fastMode
                );

            $amountCallJoin = $amountCall['ready']
                ? ' LEFT JOIN collection_ph_amount_call_cache_items ac
                      ON ac.cache_key = :ph_detail_amount_cache_key
                     AND ac.kode_kantor = p.kode_kantor
                     AND ac.no_rekening = p.nomor_rekening'
                : '';
            $balanceAmountCallJoin = $balanceAmountCall['ready']
                ? ' LEFT JOIN collection_ph_amount_call_cache_items ac_balance
                      ON ac_balance.cache_key = :ph_detail_balance_cache_key
                     AND ac_balance.kode_kantor = p.kode_kantor
                     AND ac_balance.no_rekening = p.nomor_rekening'
                : '';
            $amountCallSelect = $amountCall['ready']
                ? 'COALESCE(ac.amount_call, 0.00) AS amount_call,
                   ac.last_payment_date AS last_payment_date,
                   ac.last_payment_amount AS last_payment_amount,'
                : 'NULL AS amount_call, NULL AS last_payment_date, NULL AS last_payment_amount,';
            $balanceAmountCallSelect = $balanceAmountCall['ready']
                ? 'CASE WHEN p.saldo_hapus_buku IS NULL THEN NULL
                        ELSE p.saldo_hapus_buku - COALESCE(ac_balance.amount_call, 0.00) END AS saldo_ph,'
                : 'NULL AS saldo_ph,';
            $promiseCodes = "'PTP', 'PET', 'PPK', 'LNS', 'RES'";
            $visitStart = $rangeStart . ' 00:00:00';
            $visitEnd = (new DateTimeImmutable($actualDate))->modify('+1 day')->format('Y-m-d') . ' 00:00:00';
            $promiseSubquery = 'SELECT vp.%s FROM collection_ph_visits vp
                WHERE vp.ph_account_id = p.id AND vp.kode_tindakan IN (' . $promiseCodes . ')
                  AND vp.tanggal_janji IS NOT NULL
                  AND vp.created_at >= %s AND vp.created_at < %s
                ORDER BY vp.created_at DESC, vp.id DESC LIMIT 1';
            $detailQuery = $this->db->prepare(
                'SELECT p.id, p.nomor_rekening, p.nomor_rekening_lama, p.nama_nasabah,
                        p.kode_kantor, p.nama_kantor, p.alamat, p.desa, p.kecamatan,
                        p.kabupaten_kota, p.created,
                        :ph_detail_actual_date AS actual_date,
                        p.plafond, p.saldo_hapus_buku,
                        pic.employee_id AS pic_employee_id,
                        pic.employee_name AS pic_employee_name,
                        pic.employee_job_position AS pic_employee_job_position,
                        ' . $amountCallSelect . $balanceAmountCallSelect . '
                        COALESCE((SELECT GROUP_CONCAT(sa.nomor_rekening_tabungan ORDER BY sa.nomor_rekening_tabungan SEPARATOR \'|\')
                            FROM collection_ph_savings_accounts sa WHERE sa.ph_account_id = p.id), \'\') AS rekening_tabungan_csv,
                        (SELECT COUNT(*) FROM collection_ph_visits vc
                            WHERE vc.ph_account_id = p.id AND vc.created_at >= :ph_detail_visit_start
                                AND vc.created_at < :ph_detail_visit_end) AS visit_frequency,
                        (' . sprintf($promiseSubquery, 'kode_tindakan', ':ph_detail_promise_code_start', ':ph_detail_promise_code_end') . ') AS last_promise_code,
                        (' . sprintf($promiseSubquery, 'tanggal_janji', ':ph_detail_promise_date_start', ':ph_detail_promise_date_end') . ') AS last_promise_at,
                        (' . sprintf($promiseSubquery, 'nominal_janji', ':ph_detail_promise_amount_start', ':ph_detail_promise_amount_end') . ') AS last_promise_amount,
                        (SELECT action.status_kunjungan FROM collection_ph_visits lv
                            LEFT JOIN collection_visit_action_catalog action ON action.kode_tindakan = lv.kode_tindakan
                            WHERE lv.ph_account_id = p.id
                            ORDER BY lv.created_at DESC, lv.id DESC LIMIT 1) AS last_visit_status,
                        (SELECT lv.kode_tindakan FROM collection_ph_visits lv
                            WHERE lv.ph_account_id = p.id
                            ORDER BY lv.created_at DESC, lv.id DESC LIMIT 1) AS last_visit_code,
                        (SELECT lv.created_at FROM collection_ph_visits lv
                            WHERE lv.ph_account_id = p.id
                            ORDER BY lv.created_at DESC, lv.id DESC LIMIT 1) AS last_visit_at,
                        (SELECT lv.keterangan FROM collection_ph_visits lv
                            WHERE lv.ph_account_id = p.id
                            ORDER BY lv.created_at DESC, lv.id DESC LIMIT 1) AS last_visit_note
                 FROM collection_ph_unhandled p
                 LEFT JOIN collection_ph_debtor_pic pic
                    ON pic.kode_kantor = p.kode_kantor AND pic.nomor_rekening = p.nomor_rekening'
                    . $amountCallJoin . $balanceAmountCallJoin . '
                 WHERE ' . implode(' AND ', $accountConditions) . '
                 ORDER BY p.source_row ASC LIMIT 1'
            );
            $detailBindings = $accountBindings + [
                ':ph_detail_actual_date' => $actualDate,
                ':ph_detail_visit_start' => $visitStart,
                ':ph_detail_visit_end' => $visitEnd,
                ':ph_detail_promise_code_start' => $visitStart,
                ':ph_detail_promise_code_end' => $visitEnd,
                ':ph_detail_promise_date_start' => $visitStart,
                ':ph_detail_promise_date_end' => $visitEnd,
                ':ph_detail_promise_amount_start' => $visitStart,
                ':ph_detail_promise_amount_end' => $visitEnd,
            ];
            if ($amountCall['ready']) $detailBindings[':ph_detail_amount_cache_key'] = $amountCall['cache_key'];
            if ($balanceAmountCall['ready']) $detailBindings[':ph_detail_balance_cache_key'] = $balanceAmountCall['cache_key'];
            $detailQuery->execute($detailBindings);
            $row = $detailQuery->fetch(PDO::FETCH_ASSOC);
            if (!$row) {
                sendResponse(404, 'Rekening PH tidak ditemukan pada cakupan akun ini.', null);
            }

            $debtor = $this->mapPhDebtor($row);
            $debtor['balance_pending'] = $fastMode && (!$amountCall['ready'] || !$balanceAmountCall['ready']);
            sendResponse(200, 'Detail rekening PH berhasil dimuat.', $debtor);
        } catch (Throwable $error) {
            error_log('Collection PH debtor detail failed: ' . $error->getMessage());
            sendResponse(500, 'Detail rekening PH gagal dimuat.', null);
        }
    }

    public function list(array $query, array $scope, ?string $assignedEmployeeId = null): void
    {
        $lightweightInput = $this->queryString($query, 'lightweight', 1);
        if (!in_array($lightweightInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter lightweight tidak valid.', null);
        }
        $lightweight = $lightweightInput === '1';
        $fastInput = $this->queryString($query, 'fast', 1);
        if (!in_array($fastInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter fast tidak valid.', null);
        }
        $fastMode = $fastInput === '1';
        $includeSummaryInput = $this->queryString($query, 'include_summary', 1);
        if (!in_array($includeSummaryInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter include_summary tidak valid.', null);
        }
        $includeSummary = $includeSummaryInput !== '0';
        $exportInput = $this->queryString($query, 'export_xlsx', 1);
        if (!in_array($exportInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter ekspor Excel tidak valid.', null);
        }
        $exportXlsx = $exportInput === '1';
        if ($exportXlsx) $includeSummary = false;
        $search = $query['q'] ?? '';
        if (!is_string($search)) {
            sendResponse(422, 'Parameter pencarian tidak valid.', null);
        }
        $search = trim($search);
        if (function_exists('mb_strlen') ? mb_strlen($search, 'UTF-8') > 120 : strlen($search) > 120) {
            sendResponse(422, 'Pencarian maksimal 120 karakter.', null);
        }

        $page = $this->positiveInteger($query['page'] ?? '1', 'Halaman');
        $perPage = $this->positiveInteger($query['per_page'] ?? '25', 'Jumlah baris');
        if (!in_array($perPage, [25, 50, 100], true)) {
            sendResponse(422, 'Jumlah baris harus 25, 50, atau 100.', null);
        }
        $phSortableColumns = ['debtor', 'account', 'old_account', 'address', 'balance', 'amount_call', 'payment_status', 'visit_status', 'visit_frequency', 'promise', 'office'];
        $phSortBy = $this->queryString($query, 'sort_by', 24);
        if ($phSortBy !== '' && !in_array($phSortBy, $phSortableColumns, true)) {
            sendResponse(422, 'Kolom pengurutan Hapus Buku tidak valid.', null);
        }
        $phSortDirection = strtolower($this->queryString($query, 'sort_dir', 4));
        if ($phSortDirection === '') $phSortDirection = 'asc';
        if (!in_array($phSortDirection, ['asc', 'desc'], true)) {
            sendResponse(422, 'Arah pengurutan Hapus Buku tidak valid.', null);
        }

        $officeFilters = $this->resolveOfficeFilters($query, $scope, 'p');
        $selectedOffice = $officeFilters['selected_office'];
        $selectedKorwil = $officeFilters['selected_korwil'];
        $created = $this->queryString($query, 'created', 10);
        if ($created === '') {
            $created = '2026-11-30';
        }
        if (!$this->isValidDate($created)) {
            sendResponse(422, 'Tanggal Created tidak valid.', null);
        }
        $actualDate = $this->queryString($query, 'actual_date', 10);
        if ($actualDate === '') {
            $actualDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d');
        }
        if (!$this->isValidDate($actualDate) || $actualDate <= $created) {
            sendResponse(422, 'Tanggal Actual harus sesudah tanggal Closing.', null);
        }
        $rangeStartInput = $this->queryString($query, 'range_start', 10);
        $rangeStart = $rangeStartInput !== ''
            ? $rangeStartInput
            : (new DateTimeImmutable($created))->modify('+1 day')->format('Y-m-d');
        if (!$this->isValidDate($rangeStart) || $rangeStart > $actualDate) {
            sendResponse(422, 'Rentang tanggal tidak valid atau melewati tanggal Actual.', null);
        }

        $selectedKabupaten = $this->queryString($query, 'kabupaten_kota', 150);
        $selectedKecamatan = $this->queryString($query, 'kecamatan', 150);
        $selectedDesa = $this->queryString($query, 'desa', 150);
        $selectedPicEmployeeId = $this->queryString($query, 'pic_employee_id', 40);
        if ($assignedEmployeeId !== null) {
            if ($selectedPicEmployeeId !== '' && $selectedPicEmployeeId !== $assignedEmployeeId) {
                sendResponse(403, 'Akun ini hanya dapat melihat rekening yang dipetakan kepadanya.', null);
            }
            $selectedPicEmployeeId = $assignedEmployeeId;
        }

        $currentYear = (int) (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y');
        $writeoffYear = $this->queryString($query, 'writeoff_year', 12);
        if ($writeoffYear === '') $writeoffYear = 'all';
        if ($writeoffYear !== 'all' && $writeoffYear !== 'before_2020'
            && (!preg_match('/^\\d{4}$/', $writeoffYear)
                || (int) $writeoffYear < 2020
                || (int) $writeoffYear > $currentYear)) {
            sendResponse(422, 'Filter tahun hapus buku tidak valid.', null);
        }

        $paymentStatus = strtolower($this->queryString($query, 'payment_status', 10));
        if ($paymentStatus === '') $paymentStatus = 'all';
        if (!in_array($paymentStatus, ['all', 'paid', 'unpaid'], true)) {
            sendResponse(422, 'Filter status pembayaran tidak valid.', null);
        }
        $picStatus = strtolower($this->queryString($query, 'pic_status', 12));
        $teamType = strtolower($this->queryString($query, 'team_type', 12));
        if ($teamType === '' && in_array($picStatus, ['task_force', 'dpk'], true)) {
            // Keep older shared/bookmarked URLs working after team type became
            // an independent filter from PIC mapping status.
            $teamType = $picStatus;
            $picStatus = 'all';
        }
        if ($picStatus === '') $picStatus = 'all';
        if ($teamType === '') $teamType = 'all';
        if (!in_array($picStatus, ['all', 'mapped', 'unmapped'], true)) {
            sendResponse(422, 'Filter mapping PIC tidak valid.', null);
        }
        if (!in_array($teamType, ['all', 'task_force', 'dpk'], true)) {
            sendResponse(422, 'Filter tim pengelolaan tidak valid.', null);
        }
        $visitStatus = strtolower($this->queryString($query, 'visit_status', 20));
        if ($visitStatus === '') $visitStatus = 'all';
        if (!in_array($visitStatus, ['all', 'contacted', 'non_contacted', 'visited', 'none'], true)) {
            sendResponse(422, 'Filter status kunjungan tidak valid.', null);
        }
        $visitFrequency = $this->queryString($query, 'visit_frequency', 10);
        if ($visitFrequency === '') $visitFrequency = 'all';
        if (!in_array($visitFrequency, ['all', '0', '1', '2_3', '4_plus', 'visited'], true)) {
            sendResponse(422, 'Filter frekuensi kunjungan tidak valid.', null);
        }
        $promiseActionInput = $this->queryString($query, 'promise_action', 8);
        $promiseAction = strtolower($promiseActionInput) === 'none' ? 'none' : strtoupper($promiseActionInput);
        if ($promiseAction === '' || $promiseAction === 'ALL') $promiseAction = 'all';
        $promiseCodes = ['PTP', 'PET', 'PPK', 'LNS', 'RES'];
        if ($promiseAction !== 'all' && $promiseAction !== 'none' && !in_array($promiseAction, $promiseCodes, true)) {
            sendResponse(422, 'Filter janji bayar tidak valid.', null);
        }
        $promiseTargetsOnly = $this->queryString($query, 'promise_targets', 1);
        if (!in_array($promiseTargetsOnly, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter target janji bayar tidak valid.', null);
        }
        $promiseOnlyInput = $this->queryString($query, 'promise_only', 1);
        if (!in_array($promiseOnlyInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter daftar janji bayar tidak valid.', null);
        }
        $promiseOnly = $promiseOnlyInput === '1';
        $promiseOnlyScope = strtolower($this->queryString($query, 'promise_scope', 20));
        if ($promiseOnlyScope === '') $promiseOnlyScope = 'all';
        if (!in_array($promiseOnlyScope, ['all', 'current_month'], true)) {
            sendResponse(422, 'Cakupan tanggal janji bayar tidak valid.', null);
        }
        $promiseDueFrom = $this->queryString($query, 'promise_due_from', 10);
        $promiseDueTo = $this->queryString($query, 'promise_due_to', 10);
        $hasPromiseDueRange = $promiseDueFrom !== '' || $promiseDueTo !== '';
        if ($hasPromiseDueRange) {
            if ($promiseDueFrom === '' || $promiseDueTo === ''
                || !$this->isValidDate($promiseDueFrom) || !$this->isValidDate($promiseDueTo)
                || $promiseDueTo < $promiseDueFrom) {
                sendResponse(422, 'Rentang tanggal janji bayar tidak valid.', null);
            }
            $promiseTargetsOnly = '1';
        }
        // Account Handle's 7-day target is specifically the PTP result; the general PH recap keeps all promise actions.
        $promiseTargetCodesSql = $hasPromiseDueRange
            ? "'PTP'"
            : "'PTP', 'PET', 'PPK', 'LNS', 'RES'";

        $amountOfficeCodes = array_column($officeFilters['offices'], 'kode_kantor');
        if ($selectedOffice !== '') {
            $amountOfficeCodes = [$selectedOffice];
        } elseif ($selectedKorwil !== '') {
            $amountOfficeCodes = array_values(array_filter(
                $amountOfficeCodes,
                static fn(string $code): bool => (collectionOfficeKorwilByOfficeCode($code)['key'] ?? '') === $selectedKorwil
            ));
        }
        $rangeClosingDate = (new DateTimeImmutable($rangeStart))->modify('-1 day')->format('Y-m-d');
        $amountCall = $this->ensureAmountCallCache($rangeClosingDate, $actualDate, $amountOfficeCodes, true, $fastMode);
        $balanceActualDate = $rangeStartInput !== ''
            ? (new DateTimeImmutable($actualDate))->modify('last day of this month')->format('Y-m-d')
            : $actualDate;
        $balanceAmountCall = $rangeStartInput === ''
            ? $amountCall
            : $this->ensureAmountCallCache($created, $balanceActualDate, $amountOfficeCodes, true, $fastMode);
        $paymentFilterWasReset = $paymentStatus !== 'all' && !$amountCall['ready'];
        if ($paymentFilterWasReset) $paymentStatus = 'all';

        $visitStart = $rangeStart . ' 00:00:00';
        $visitEnd = (new DateTimeImmutable($actualDate))->modify('+1 day')->format('Y-m-d') . ' 00:00:00';
        $promiseMonthValue = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
        $promiseMonthStart = $rangeStartInput !== ''
            ? $rangeStart
            : $promiseMonthValue->modify('first day of this month')->format('Y-m-d');
        $promiseMonthEnd = $rangeStartInput !== ''
            ? (new DateTimeImmutable($actualDate))->modify('+1 day')->format('Y-m-d')
            : $promiseMonthValue->modify('first day of next month')->format('Y-m-d');
        $summaryConditions = $officeFilters['conditions'];
        $summaryBindings = $officeFilters['bindings'];
        $summaryConditions[] = 'p.is_current = 1';
        $summaryConditions[] = 'p.created = :ph_filter_created';
        $summaryBindings[':ph_filter_created'] = $created;
        if ($selectedPicEmployeeId !== '') {
            $summaryConditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic selected_pic
                WHERE selected_pic.kode_kantor = p.kode_kantor
                  AND selected_pic.nomor_rekening = p.nomor_rekening
                  AND selected_pic.employee_id = :ph_filter_pic_employee_id
            )';
            $summaryBindings[':ph_filter_pic_employee_id'] = $selectedPicEmployeeId;
        }
        if ($writeoffYear === 'before_2020') {
            $summaryConditions[] = 'p.tanggal_hapus_buku < :ph_writeoff_year_end';
            $summaryBindings[':ph_writeoff_year_end'] = '2020-01-01';
        } elseif ($writeoffYear !== 'all') {
            $yearStart = $writeoffYear . '-01-01';
            $yearEnd = ((int) $writeoffYear + 1) . '-01-01';
            $summaryConditions[] = 'p.tanggal_hapus_buku >= :ph_writeoff_year_start AND p.tanggal_hapus_buku < :ph_writeoff_year_end';
            $summaryBindings[':ph_writeoff_year_start'] = $yearStart;
            $summaryBindings[':ph_writeoff_year_end'] = $yearEnd;
        }
        foreach ([
            'kabupaten_kota' => $selectedKabupaten,
            'kecamatan' => $selectedKecamatan,
            'desa' => $selectedDesa,
        ] as $field => $value) {
            if ($value !== '') {
                $parameter = ':ph_filter_' . $field;
                $summaryConditions[] = 'p.' . $field . ' = ' . $parameter;
                $summaryBindings[$parameter] = $value;
            }
        }

        $visitCountFilter = '(SELECT COUNT(*) FROM collection_ph_visits vf
            WHERE vf.ph_account_id = p.id AND vf.created_at >= :ph_visit_filter_start
                AND vf.created_at < :ph_visit_filter_end)';
        if ($visitFrequency !== 'all') {
            $summaryBindings[':ph_visit_filter_start'] = $visitStart;
            $summaryBindings[':ph_visit_filter_end'] = $visitEnd;
            $frequencyCondition = match ($visitFrequency) {
                '0' => $visitCountFilter . ' = 0',
                '1' => $visitCountFilter . ' = 1',
                '2_3' => $visitCountFilter . ' BETWEEN 2 AND 3',
                '4_plus' => $visitCountFilter . ' >= 4',
                'visited' => $visitCountFilter . ' > 0',
            };
            $summaryConditions[] = $frequencyCondition;
        }

        $promiseCodeFilter = "(SELECT vp.kode_tindakan FROM collection_ph_visits vp
            WHERE vp.ph_account_id = p.id AND vp.kode_tindakan IN ('PTP', 'PET', 'PPK', 'LNS', 'RES')
                AND vp.tanggal_janji IS NOT NULL
                AND vp.created_at >= :ph_promise_filter_start AND vp.created_at < :ph_promise_filter_end
            ORDER BY vp.created_at DESC, vp.id DESC LIMIT 1)";
        if ($promiseOnly) {
            $promiseOnlyConditions = [
                'promise_only_visit.ph_account_id = p.id',
                "promise_only_visit.kode_tindakan IN ('PTP', 'PET', 'PPK', 'LNS', 'RES')",
                'promise_only_visit.tanggal_janji IS NOT NULL',
                'promise_only_visit.created_at >= :ph_promise_only_created_from',
                'promise_only_visit.created_at < :ph_promise_only_created_before',
            ];
            $summaryBindings[':ph_promise_only_created_from'] = $visitStart;
            $summaryBindings[':ph_promise_only_created_before'] = $visitEnd;
            if ($promiseOnlyScope === 'current_month') {
                $promiseOnlyConditions[] = 'promise_only_visit.tanggal_janji >= :ph_promise_only_due_from';
                $promiseOnlyConditions[] = 'promise_only_visit.tanggal_janji < :ph_promise_only_due_before';
                $summaryBindings[':ph_promise_only_due_from'] = (new DateTimeImmutable($actualDate))->modify('first day of this month')->format('Y-m-d');
                $summaryBindings[':ph_promise_only_due_before'] = (new DateTimeImmutable($actualDate))->modify('first day of next month')->format('Y-m-d');
            }
            $summaryConditions[] = 'EXISTS (SELECT 1 FROM collection_ph_visits promise_only_visit WHERE '
                . implode(' AND ', $promiseOnlyConditions) . ')';
        }
        // The PTP scope controls promise values, not the nominative account list.
        // Keep all accounts in the closing snapshot visible when the month-only
        // promise option is active.
        if ($promiseAction !== 'all') {
            $summaryBindings[':ph_promise_filter_start'] = $visitStart;
            $summaryBindings[':ph_promise_filter_end'] = $visitEnd;
            if ($promiseAction === 'none') {
                $summaryConditions[] = $promiseCodeFilter . ' IS NULL';
            } else {
                $summaryConditions[] = $promiseCodeFilter . ' = :ph_promise_filter_code';
                $summaryBindings[':ph_promise_filter_code'] = $promiseAction;
            }
        }

        $lastVisitIdFilter = "(SELECT last_visit.id
            FROM collection_ph_visits last_visit
            WHERE last_visit.ph_account_id = p.id
            ORDER BY last_visit.created_at DESC, last_visit.id DESC LIMIT 1)";
        $lastVisitStatusFilter = "(SELECT action.status_kunjungan
            FROM collection_ph_visits last_visit
            LEFT JOIN collection_visit_action_catalog action
                ON action.kode_tindakan = last_visit.kode_tindakan
            WHERE last_visit.ph_account_id = p.id
            ORDER BY last_visit.created_at DESC, last_visit.id DESC LIMIT 1)";
        if ($visitStatus === 'none') {
            $summaryConditions[] = $lastVisitIdFilter . ' IS NULL';
        } elseif ($visitStatus === 'visited') {
            $summaryConditions[] = $lastVisitIdFilter . ' IS NOT NULL';
        } elseif ($visitStatus !== 'all') {
            $summaryConditions[] = $lastVisitStatusFilter . ' = :ph_last_visit_status';
            $summaryBindings[':ph_last_visit_status'] = $visitStatus;
        }

        if ($paymentStatus !== 'all') {
            $summaryBindings[':ph_filter_amount_call_cache_key'] = $amountCall['cache_key'];
            $filteredAmountCall = '(SELECT filtered_ac.amount_call
                FROM collection_ph_amount_call_cache_items filtered_ac
                WHERE filtered_ac.cache_key = :ph_filter_amount_call_cache_key
                  AND filtered_ac.kode_kantor = p.kode_kantor
                  AND filtered_ac.no_rekening = p.nomor_rekening
                LIMIT 1)';
            $summaryConditions[] = $paymentStatus === 'paid'
                ? 'COALESCE(' . $filteredAmountCall . ', 0) > 0'
                : 'COALESCE(' . $filteredAmountCall . ', 0) <= 0';
        }
        if ($picStatus === 'mapped') {
            $summaryConditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic mapped_pic
                WHERE mapped_pic.kode_kantor = p.kode_kantor
                  AND mapped_pic.nomor_rekening = p.nomor_rekening
                  AND TRIM(COALESCE(mapped_pic.employee_id, \'\')) <> \'\'
            )';
        } elseif ($picStatus === 'unmapped') {
            $summaryConditions[] = 'NOT EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic mapped_pic
                WHERE mapped_pic.kode_kantor = p.kode_kantor
                  AND mapped_pic.nomor_rekening = p.nomor_rekening
                  AND TRIM(COALESCE(mapped_pic.employee_id, \'\')) <> \'\'
            )';
        }
        if ($teamType === 'dpk') {
            $summaryConditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_dpk_accounts dpk_account
                WHERE dpk_account.kode_kantor = p.kode_kantor
                  AND dpk_account.nomor_rekening = p.nomor_rekening
            )';
        } elseif ($teamType === 'task_force') {
            $summaryConditions[] = 'NOT EXISTS (
                SELECT 1 FROM collection_ph_dpk_accounts task_force_dpk
                WHERE task_force_dpk.kode_kantor = p.kode_kantor
                  AND task_force_dpk.nomor_rekening = p.nomor_rekening
            )';
        }

        $conditions = $summaryConditions;
        $bindings = $summaryBindings;
        if ($search !== '') {
            $like = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $search) . '%';
            $columns = [
                'p.nama_nasabah',
                'p.nomor_rekening',
                'p.nomor_rekening_lama',
                'p.kode_kantor',
                'p.nama_kantor',
                'p.kabupaten_kota',
                'p.kecamatan',
                'p.desa',
                'p.alamat',
            ];
            $searchConditions = [];
            foreach ($columns as $index => $column) {
                $parameter = ':search_' . $index;
                $searchConditions[] = $column . " LIKE {$parameter} ESCAPE '!'";
                $bindings[$parameter] = $like;
            }
            $conditions[] = '(' . implode(' OR ', $searchConditions) . ')';
        }
        $where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
        $promiseSelectRange = $promiseTargetsOnly === '1'
            ? 'vp.tanggal_janji >= %s AND vp.tanggal_janji < %s' . ($hasPromiseDueRange ? ' AND vp.created_at < %s' : '')
            : 'vp.created_at >= %s AND vp.created_at < %s';
        $promiseCodeSelectRange = sprintf($promiseSelectRange,
            ':ph_promise_select_start', ':ph_promise_select_end', ':ph_promise_select_created_before');
        $promiseDateSelectRange = sprintf($promiseSelectRange,
            ':ph_promise_date_start', ':ph_promise_date_end', ':ph_promise_date_created_before');
        $promiseAmountSelectRange = sprintf($promiseSelectRange,
            ':ph_promise_amount_start', ':ph_promise_amount_end', ':ph_promise_amount_created_before');
        $promiseAmountSummaryRange = sprintf($promiseSelectRange,
            ':ph_summary_promise_start', ':ph_summary_promise_end', ':ph_summary_promise_created_before');
        $promiseRangeStart = $hasPromiseDueRange ? $promiseDueFrom : ($promiseTargetsOnly === '1' ? $promiseMonthStart : $visitStart);
        $promiseRangeEnd = $hasPromiseDueRange
            ? (new DateTimeImmutable($promiseDueTo))->modify('+1 day')->format('Y-m-d')
            : ($promiseTargetsOnly === '1' ? $promiseMonthEnd : $visitEnd);

        try {
            $amountCallJoin = $amountCall['ready']
                ? ' LEFT JOIN collection_ph_amount_call_cache_items ac
                      ON ac.cache_key = :ph_amount_call_cache_key
                     AND ac.kode_kantor = p.kode_kantor
                     AND ac.no_rekening = p.nomor_rekening'
                : '';
            $balanceAmountCallJoin = $balanceAmountCall['ready']
                ? ' LEFT JOIN collection_ph_amount_call_cache_items ac_balance
                      ON ac_balance.cache_key = :ph_balance_amount_call_cache_key
                     AND ac_balance.kode_kantor = p.kode_kantor
                     AND ac_balance.no_rekening = p.nomor_rekening'
                : '';
            $amountCallSelect = $amountCall['ready']
                ? 'COALESCE(ac.amount_call, 0.00) AS amount_call,
                   ac.last_payment_date AS last_payment_date,
                   ac.last_payment_amount AS last_payment_amount,'
                : 'NULL AS amount_call, NULL AS last_payment_date, NULL AS last_payment_amount,';
            $balanceAmountCallSelect = $balanceAmountCall['ready']
                ? 'CASE WHEN p.saldo_hapus_buku IS NULL THEN NULL
                        ELSE p.saldo_hapus_buku - COALESCE(ac_balance.amount_call, 0.00) END AS saldo_ph,'
                : 'NULL AS saldo_ph,';
            $picJoin = ' LEFT JOIN collection_ph_debtor_pic pic
                           ON pic.kode_kantor = p.kode_kantor
                          AND pic.nomor_rekening = p.nomor_rekening';
            $joinedFrom = ' FROM collection_ph_unhandled p' . $amountCallJoin . $balanceAmountCallJoin . $picJoin;
            $countBindings = $bindings;
            if ($amountCall['ready']) {
                $countBindings[':ph_amount_call_cache_key'] = $amountCall['cache_key'];
            }
            if ($balanceAmountCall['ready']) {
                $countBindings[':ph_balance_amount_call_cache_key'] = $balanceAmountCall['cache_key'];
            }

            $summary = null;
            if ($includeSummary) {
                $summaryQuery = $this->db->prepare(
                    'SELECT COUNT(*) AS total_accounts,
                        COALESCE(SUM((SELECT COUNT(*) FROM collection_ph_visits cv
                            WHERE cv.ph_account_id = p.id
                                AND cv.created_at >= :ph_summary_visit_start
                                AND cv.created_at < :ph_summary_visit_end)), 0) AS total_visit_count,
                        COALESCE(SUM(COALESCE((SELECT vp.nominal_janji FROM collection_ph_visits vp
                            WHERE vp.ph_account_id = p.id
                                AND vp.kode_tindakan IN (' . $promiseTargetCodesSql . ')
                                AND vp.tanggal_janji IS NOT NULL
                                AND ' . $promiseAmountSummaryRange . '
                            ORDER BY vp.created_at DESC, vp.id DESC LIMIT 1), 0.00)), 0.00) AS total_promise_amount, ' . ($balanceAmountCall['ready']
                        ? 'COALESCE(SUM(CASE WHEN p.saldo_hapus_buku IS NULL THEN 0 ELSE p.saldo_hapus_buku - COALESCE(ac_balance.amount_call, 0.00) END), 0)'
                        : 'NULL') . ' AS total_saldo_ph, ' . ($amountCall['ready']
                        ? 'COALESCE(SUM(COALESCE(ac.amount_call, 0.00)), 0.00) AS total_amount_call,
                           COALESCE(SUM(CASE WHEN YEAR(p.tanggal_hapus_buku) <= 2019 THEN COALESCE(ac.amount_call, 0.00) * 0.15 ELSE 0 END), 0.00) AS reward_before_2020,
                           COALESCE(SUM(CASE WHEN YEAR(p.tanggal_hapus_buku) BETWEEN 2020 AND 2023 THEN COALESCE(ac.amount_call, 0.00) * 0.125 ELSE 0 END), 0.00) AS reward_2020_2023,
                           COALESCE(SUM(CASE WHEN YEAR(p.tanggal_hapus_buku) BETWEEN 2024 AND 2026 THEN COALESCE(ac.amount_call, 0.00) * 0.10 ELSE 0 END), 0.00) AS reward_2024_2026,
                           COALESCE(SUM(COALESCE(ac.amount_call, 0.00) * CASE
                               WHEN YEAR(p.tanggal_hapus_buku) <= 2019 THEN 0.15
                               WHEN YEAR(p.tanggal_hapus_buku) BETWEEN 2020 AND 2023 THEN 0.125
                               WHEN YEAR(p.tanggal_hapus_buku) BETWEEN 2024 AND 2026 THEN 0.10
                               ELSE 0 END), 0.00) AS total_estimated_reward'
                        : 'NULL AS total_amount_call, NULL AS reward_before_2020, NULL AS reward_2020_2023,
                           NULL AS reward_2024_2026, NULL AS total_estimated_reward') . '
                     ' . $joinedFrom .
                    ($summaryConditions ? ' WHERE ' . implode(' AND ', $summaryConditions) : '')
                );
                $summaryBindingsWithAmount = $summaryBindings;
                $summaryBindingsWithAmount[':ph_summary_visit_start'] = $visitStart;
                $summaryBindingsWithAmount[':ph_summary_visit_end'] = $visitEnd;
                $summaryBindingsWithAmount[':ph_summary_promise_start'] = $promiseRangeStart;
                $summaryBindingsWithAmount[':ph_summary_promise_end'] = $promiseRangeEnd;
                if ($hasPromiseDueRange && $promiseTargetsOnly === '1') {
                    $summaryBindingsWithAmount[':ph_summary_promise_created_before'] = (new DateTimeImmutable($actualDate))
                        ->modify('+1 day')->format('Y-m-d') . ' 00:00:00';
                }
                if ($amountCall['ready']) {
                    $summaryBindingsWithAmount[':ph_amount_call_cache_key'] = $amountCall['cache_key'];
                }
                if ($balanceAmountCall['ready']) {
                    $summaryBindingsWithAmount[':ph_balance_amount_call_cache_key'] = $balanceAmountCall['cache_key'];
                }
                $summaryQuery->execute($summaryBindingsWithAmount);
                $summary = $summaryQuery->fetch(PDO::FETCH_ASSOC) ?: [];
                if ($hasPromiseDueRange) {
                    $summaryPromiseDueEnd = (new DateTimeImmutable($promiseDueTo))
                        ->modify('+1 day')->format('Y-m-d');
                    $summary['total_promise_amount'] = $this->sumLatestPhPromiseAmount(
                        $summaryConditions,
                        $summaryBindings,
                        $actualDate,
                        'all',
                        [$promiseDueFrom, $summaryPromiseDueEnd]
                    );
                }
            }

            $totalRows = $includeSummary ? (int) ($summary['total_accounts'] ?? 0) : 0;
            if (!$exportXlsx && (!$includeSummary || $search !== '')) {
                $count = $this->db->prepare('SELECT COUNT(*)' . $joinedFrom . $where);
                $count->execute($countBindings);
                $totalRows = (int) $count->fetchColumn();
            }
            $totalPages = max(1, intdiv($totalRows + $perPage - 1, $perPage));
            $page = min($page, $totalPages);
            $offset = ($page - 1) * $perPage;

            $regionOptions = $lightweight
                ? ['kabupaten_kota' => [], 'kecamatan' => [], 'desa' => []]
                : $this->loadRegionOptions(
                    $officeFilters['conditions'],
                    $officeFilters['bindings'],
                    $created,
                    $selectedKabupaten,
                    $selectedKecamatan,
                    $assignedEmployeeId !== null,
                    $assignedEmployeeId
                );

            $phSortExpressions = [
                'debtor' => 'p.nama_nasabah',
                'account' => 'p.nomor_rekening',
                'old_account' => 'p.nomor_rekening_lama',
                'address' => 'p.alamat',
                'balance' => 'p.saldo_hapus_buku',
                'amount_call' => $amountCall['ready'] ? 'COALESCE(ac.amount_call, 0)' : 'NULL',
                'payment_status' => $amountCall['ready'] ? 'CASE WHEN COALESCE(ac.amount_call, 0) > 0 THEN 1 ELSE 0 END' : 'NULL',
                'visit_status' => '(SELECT action.status_kunjungan FROM collection_ph_visits sv LEFT JOIN collection_visit_action_catalog action ON action.kode_tindakan = sv.kode_tindakan WHERE sv.ph_account_id = p.id ORDER BY sv.created_at DESC, sv.id DESC LIMIT 1)',
                'visit_frequency' => 'visit_frequency',
                'promise' => 'last_promise_at',
                'office' => 'p.kode_kantor',
            ];
            $phOrderBy = $phSortBy !== ''
                ? $phSortExpressions[$phSortBy] . ' ' . strtoupper($phSortDirection) . ', p.source_row ASC'
                : ($promiseTargetsOnly === '1' ? 'last_promise_at ASC, p.source_row ASC' : 'p.source_row ASC');
            $rows = $this->db->prepare(
                'SELECT p.id, p.nomor_rekening, p.nomor_rekening_lama, p.nama_nasabah,
                        p.kode_kantor, p.nama_kantor, p.alamat, p.desa, p.kecamatan,
                        p.kabupaten_kota, p.created, p.tanggal_hapus_buku,
                        :ph_actual_date AS actual_date,
                        p.plafond, p.saldo_hapus_buku,
                        pic.employee_id AS pic_employee_id,
                        pic.employee_name AS pic_employee_name,
                        pic.employee_job_position AS pic_employee_job_position,
                        CASE WHEN EXISTS (
                            SELECT 1 FROM collection_ph_dpk_accounts dpk_team
                            WHERE dpk_team.kode_kantor = p.kode_kantor
                              AND dpk_team.nomor_rekening = p.nomor_rekening
                        ) THEN \'dpk\' ELSE \'task_force\' END AS team_type,
                        ' . $amountCallSelect . '
                        ' . $balanceAmountCallSelect . '
                        COALESCE((SELECT GROUP_CONCAT(sa.nomor_rekening_tabungan ORDER BY sa.nomor_rekening_tabungan SEPARATOR \'|\')
                            FROM collection_ph_savings_accounts sa WHERE sa.ph_account_id = p.id), \'\') AS rekening_tabungan_csv,
                        (SELECT COUNT(*) FROM collection_ph_visits vc
                            WHERE vc.ph_account_id = p.id AND vc.created_at >= :ph_visit_select_start
                                AND vc.created_at < :ph_visit_select_end) AS visit_frequency,
                        (SELECT vp.kode_tindakan FROM collection_ph_visits vp
                            WHERE vp.ph_account_id = p.id AND vp.kode_tindakan IN (' . $promiseTargetCodesSql . ')
                                AND vp.tanggal_janji IS NOT NULL
                                AND ' . $promiseCodeSelectRange . '
                            ORDER BY vp.created_at DESC, vp.id DESC LIMIT 1) AS last_promise_code,
                        (SELECT vp.tanggal_janji FROM collection_ph_visits vp
                            WHERE vp.ph_account_id = p.id AND vp.kode_tindakan IN (' . $promiseTargetCodesSql . ')
                                AND vp.tanggal_janji IS NOT NULL
                                AND ' . $promiseDateSelectRange . '
                            ORDER BY vp.created_at DESC, vp.id DESC LIMIT 1) AS last_promise_at,
                        (SELECT vp.nominal_janji FROM collection_ph_visits vp
                            WHERE vp.ph_account_id = p.id AND vp.kode_tindakan IN (' . $promiseTargetCodesSql . ')
                                AND vp.tanggal_janji IS NOT NULL
                                AND ' . $promiseAmountSelectRange . '
                            ORDER BY vp.created_at DESC, vp.id DESC LIMIT 1) AS last_promise_amount,
                        (SELECT action.status_kunjungan FROM collection_ph_visits lv
                            LEFT JOIN collection_visit_action_catalog action ON action.kode_tindakan = lv.kode_tindakan
                            WHERE lv.ph_account_id = p.id
                            ORDER BY lv.created_at DESC, lv.id DESC LIMIT 1) AS last_visit_status,
                        (SELECT lv.kode_tindakan FROM collection_ph_visits lv
                            WHERE lv.ph_account_id = p.id
                            ORDER BY lv.created_at DESC, lv.id DESC LIMIT 1) AS last_visit_code,
                        (SELECT lv.created_at FROM collection_ph_visits lv
                            WHERE lv.ph_account_id = p.id
                            ORDER BY lv.created_at DESC, lv.id DESC LIMIT 1) AS last_visit_at,
                        (SELECT lv.keterangan FROM collection_ph_visits lv
                            WHERE lv.ph_account_id = p.id
                            ORDER BY lv.created_at DESC, lv.id DESC LIMIT 1) AS last_visit_note
                 ' . $joinedFrom . $where . '
                 ORDER BY ' . $phOrderBy . '
                 ' . ($exportXlsx ? '' : 'LIMIT :limit OFFSET :offset')
            );
            $rowBindings = $bindings + [
                ':ph_visit_select_start' => $visitStart,
                ':ph_visit_select_end' => $visitEnd,
                ':ph_actual_date' => $actualDate,
                ':ph_promise_select_start' => $promiseRangeStart,
                ':ph_promise_select_end' => $promiseRangeEnd,
                ':ph_promise_date_start' => $promiseRangeStart,
                ':ph_promise_date_end' => $promiseRangeEnd,
                ':ph_promise_amount_start' => $promiseRangeStart,
                ':ph_promise_amount_end' => $promiseRangeEnd,
            ];
            if ($hasPromiseDueRange) {
                $promiseCreatedBefore = (new DateTimeImmutable($actualDate))->modify('+1 day')->format('Y-m-d') . ' 00:00:00';
                $rowBindings[':ph_promise_select_created_before'] = $promiseCreatedBefore;
                $rowBindings[':ph_promise_date_created_before'] = $promiseCreatedBefore;
                $rowBindings[':ph_promise_amount_created_before'] = $promiseCreatedBefore;
            }
            if ($amountCall['ready']) {
                $rowBindings[':ph_amount_call_cache_key'] = $amountCall['cache_key'];
            }
            if ($balanceAmountCall['ready']) {
                $rowBindings[':ph_balance_amount_call_cache_key'] = $balanceAmountCall['cache_key'];
            }
            foreach ($rowBindings as $name => $value) {
                $rows->bindValue($name, $value, PDO::PARAM_STR);
            }
            if (!$exportXlsx) {
                $rows->bindValue(':limit', $perPage, PDO::PARAM_INT);
                $rows->bindValue(':offset', $offset, PDO::PARAM_INT);
            }
            $rows->execute();

            if ($exportXlsx) {
                $headings = [
                    'Nama debitur', 'No. rekening', 'Tim pengelolaan', 'Rekening lama', 'Tanggal hapus buku', 'Alamat', 'Desa', 'Kecamatan', 'Kabupaten / kota',
                    'Kode kantor', 'Nama kantor', 'Closing', 'Plafond', 'Saldo hapus buku', 'Saldo PH', 'Amount Collect',
                    'Nominal pembayaran terakhir', 'Tanggal pembayaran terakhir', 'Status bayar', 'Status kunjungan terakhir',
                    'Kode tindakan terakhir', 'Waktu kunjungan terakhir', 'Kunjungan dalam rentang', 'Janji bayar terakhir',
                    'Tanggal janji bayar', 'Nominal janji bayar', 'ID PIC', 'Nama PIC', 'Jabatan PIC', 'Rekening tabungan', 'Actual',
                ];
                $rowNumber = 1;
                $worksheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                    . '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                    . '<cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="22" customWidth="1"/><col min="3" max="3" width="18" customWidth="1"/><col min="4" max="4" width="22" customWidth="1"/><col min="5" max="5" width="18" customWidth="1"/><col min="6" max="6" width="52" customWidth="1"/><col min="7" max="31" width="22" customWidth="1"/></cols><sheetData>'
                    . $this->visitRecapXlsxRow($rowNumber, $headings, true);
                while ($row = $rows->fetch(PDO::FETCH_ASSOC)) {
                    $rowNumber++;
                    $amountCallValue = $row['amount_call'] === null ? null : (string) $row['amount_call'];
                    $paymentStatusLabel = $amountCallValue === null
                        ? 'Tidak tersedia'
                        : ((float) $amountCallValue > 0 ? 'Sudah bayar' : 'Belum bayar');
                    $visitStatusLabel = match ((string) ($row['last_visit_status'] ?? '')) {
                        'contacted' => 'Dihubungi',
                        'non_contacted' => 'Tidak dihubungi',
                        default => 'Belum ada kunjungan',
                    };
                    $worksheet .= $this->visitRecapXlsxRow($rowNumber, [
                        $row['nama_nasabah'], $row['nomor_rekening'], ($row['team_type'] ?? '') === 'dpk' ? 'Tim DPK' : 'Tim Task Force',
                        $row['nomor_rekening_lama'], $row['tanggal_hapus_buku'], $row['alamat'],
                        $row['desa'], $row['kecamatan'], $row['kabupaten_kota'], $row['kode_kantor'], $row['nama_kantor'],
                        $row['created'],
                        ['value' => $row['plafond'], 'numeric' => true],
                        ['value' => $row['saldo_hapus_buku'], 'numeric' => true],
                        ['value' => $row['saldo_ph'], 'numeric' => true],
                        ['value' => $amountCallValue, 'numeric' => true],
                        ['value' => $row['last_payment_amount'], 'numeric' => true],
                        $row['last_payment_date'], $paymentStatusLabel, $visitStatusLabel, $row['last_visit_code'],
                        $row['last_visit_at'], ['value' => $row['visit_frequency'], 'numeric' => true],
                        $row['last_promise_code'], $row['last_promise_at'],
                        ['value' => $row['last_promise_amount'], 'numeric' => true],
                        $row['pic_employee_id'], $row['pic_employee_name'], $row['pic_employee_job_position'],
                        str_replace('|', ', ', (string) ($row['rekening_tabungan_csv'] ?? '')), $row['actual_date'],
                    ]);
                }
                $lastColumn = $this->xlsxColumnName(count($headings));
                $worksheet .= '</sheetData><autoFilter ref="A1:' . $lastColumn . $rowNumber . '"/></worksheet>';
                $xlsx = $this->buildReportXlsx('Daftar Hapus Buku', $worksheet);
                header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                header('Content-Disposition: attachment; filename="daftar-hapus-buku-' . $created . '-' . $actualDate . '.xlsx"');
                header('Cache-Control: private, no-store, no-cache, must-revalidate');
                header('X-Content-Type-Options: nosniff');
                echo $xlsx;
                exit;
            }

            sendResponse(200, 'Daftar PH berhasil dimuat.', [
                'items' => array_map([$this, 'mapPhDebtor'], $rows->fetchAll(PDO::FETCH_ASSOC)),
                'summary' => $summary === null ? null : [
                    'total_accounts' => (int) ($summary['total_accounts'] ?? 0),
                    'total_visit_count' => (int) ($summary['total_visit_count'] ?? 0),
                    'total_promise_amount' => $summary['total_promise_amount'] === null
                        ? null
                        : (string) $summary['total_promise_amount'],
                    'total_saldo_ph' => $summary['total_saldo_ph'] === null
                        ? null
                        : (string) $summary['total_saldo_ph'],
                    'total_amount_call' => $summary['total_amount_call'] === null
                        ? null
                        : (string) $summary['total_amount_call'],
                    'total_estimated_reward' => $summary['total_estimated_reward'] === null
                        ? null
                        : (string) $summary['total_estimated_reward'],
                    'reward_before_2020' => $summary['reward_before_2020'] === null
                        ? null
                        : (string) $summary['reward_before_2020'],
                    'reward_2020_2023' => $summary['reward_2020_2023'] === null
                        ? null
                        : (string) $summary['reward_2020_2023'],
                    'reward_2024_2026' => $summary['reward_2024_2026'] === null
                        ? null
                        : (string) $summary['reward_2024_2026'],
                ],
                'scope' => [
                    'type' => $scope['type'],
                    'label' => $scope['label'],
                ],
                'offices' => $officeFilters['offices'],
                'korwils' => $officeFilters['korwils'],
                'filters' => [
                    'created' => $created,
                    'actual_date' => $actualDate,
                    'range_start' => $rangeStart,
                    'writeoff_year' => $writeoffYear,
                    'kode_kantor' => $selectedOffice,
                    'korwil' => $selectedKorwil,
                    'pic_employee_id' => $selectedPicEmployeeId,
                    'promise_action' => $promiseAction,
                    'promise_only' => $promiseOnly ? '1' : '0',
                    'promise_scope' => $promiseOnlyScope,
                    'visit_frequency' => $visitFrequency,
                    'payment_status' => $paymentStatus,
                    'pic_status' => $picStatus,
                    'team_type' => $teamType,
                    'visit_status' => $visitStatus,
                    'kabupaten_kota' => $selectedKabupaten,
                    'kecamatan' => $selectedKecamatan,
                    'desa' => $selectedDesa,
                ],
                'regions' => $regionOptions,
                'amount_call' => [
                    'available' => $amountCall['ready'],
                    'stale' => $amountCall['stale'],
                    'message' => $paymentFilterWasReset
                        ? 'Data Amount Call belum tersedia. Filter status bayar dikembalikan ke Semua status; daftar PH tetap ditampilkan.'
                        : $amountCall['error'],
                ],
                'balance_amount_call' => [
                    'available' => $balanceAmountCall['ready'],
                    'stale' => $balanceAmountCall['stale'],
                    'message' => $balanceAmountCall['error'],
                ],
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total_rows' => $totalRows,
                    'total_pages' => $totalPages,
                ],
            ]);
        } catch (Throwable $error) {
            error_log('Collection PH list failed: ' . $error->getMessage());
            sendResponse(500, 'Daftar PH gagal dimuat.', null);
        }
    }

    public function listVisits(array $query, array $scope, ?string $assignedEmployeeId = null): void
    {
        $lightweightInput = $this->queryString($query, 'lightweight', 1);
        if (!in_array($lightweightInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter lightweight tidak valid.', null);
        }
        $lightweight = $lightweightInput === '1';
        $summaryOnlyInput = $this->queryString($query, 'summary_only', 1);
        if (!in_array($summaryOnlyInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter summary_only tidak valid.', null);
        }
        $summaryOnly = $summaryOnlyInput === '1';
        if ($summaryOnly) $lightweight = true;
        $search = $this->queryString($query, 'q', 120);
        $employeeId = $assignedEmployeeId === null
            ? $this->queryString($query, 'employee_id', 40)
            : trim($assignedEmployeeId);
        $visitDate = $this->queryString($query, 'visit_date', 10);
        $debtorFilter = $this->queryString($query, 'debtor', 120);
        $accountFilter = $this->queryString($query, 'account', 40);
        if ($visitDate !== '' && !$this->isValidDate($visitDate)) {
            sendResponse(422, 'Tanggal kunjungan tidak valid.', null);
        }
        $visitActionCode = strtoupper($this->queryString($query, 'visit_action_code', 8));
        if ($visitActionCode !== '' && !preg_match('/^[A-Z0-9]{2,8}$/', $visitActionCode)) {
            sendResponse(422, 'Hasil kunjungan tidak valid.', null);
        }
        $visitLocation = $this->queryString($query, 'visit_location', 30);
        if ($visitLocation !== '' && !in_array($visitLocation, ['Rumah', 'Tempat Usaha', 'Kantor'], true)) {
            sendResponse(422, 'Lokasi kunjungan tidak valid.', null);
        }
        $promiseAmountFilter = $this->queryString($query, 'promise_amount', 32);
        $amountCallFilter = $this->queryString($query, 'amount_call', 32);
        $phBalanceFilter = $this->queryString($query, 'ph_balance', 32);
        $officeFilters = $this->resolveOfficeFilters($query, $scope, 'p');
        $selectedOffice = $officeFilters['selected_office'];
        $selectedKorwil = $officeFilters['selected_korwil'];
        $closingDate = $this->queryString($query, 'created', 10);
        if ($closingDate === '') $closingDate = '2026-11-30';
        if (!$this->isValidDate($closingDate)) {
            sendResponse(422, 'Tanggal Closing tidak valid.', null);
        }
        $actualDate = $this->queryString($query, 'actual_date', 10);
        if ($actualDate === '') {
            $actualDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d');
        }
        if (!$this->isValidDate($actualDate) || $actualDate <= $closingDate) {
            sendResponse(422, 'Tanggal Actual harus sesudah tanggal Closing.', null);
        }
        $legacyRangeStart = $this->queryString($query, 'range_start', 10);
        $visitPeriod = $this->queryString($query, 'visit_period', 8);
        if ($visitPeriod !== '' && $visitPeriod !== 'all') {
            sendResponse(422, 'Pilihan periode kunjungan tidak valid.', null);
        }
        $visitFrom = $this->queryString($query, 'visit_from', 10);
        $visitTo = $this->queryString($query, 'visit_to', 10);
        if ($visitPeriod === 'all') {
            $visitFrom = '';
            $visitTo = '';
        } elseif ($visitFrom === '' && $visitTo === '' && $legacyRangeStart !== '') {
            $visitFrom = $legacyRangeStart;
            $visitTo = $actualDate;
        } elseif ($visitFrom === '' && $visitTo === '') {
            $visitFrom = (new DateTimeImmutable($closingDate))->modify('+1 day')->format('Y-m-d');
            $visitTo = $actualDate;
        }
        if ($visitPeriod !== 'all' && (!$this->isValidDate($visitFrom) || !$this->isValidDate($visitTo) || $visitFrom > $visitTo)) {
            sendResponse(422, 'Rentang waktu kunjungan tidak valid.', null);
        }

        $selectedKabupaten = $this->queryString($query, 'kabupaten_kota', 150);
        $selectedKecamatan = $this->queryString($query, 'kecamatan', 150);
        $selectedDesa = $this->queryString($query, 'desa', 150);
        $selectedPicEmployeeId = $this->queryString($query, 'pic_employee_id', 40);
        $currentYear = (int) (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y');
        $writeoffYear = $this->queryString($query, 'writeoff_year', 12);
        if ($writeoffYear === '') $writeoffYear = 'all';
        if ($writeoffYear !== 'all' && $writeoffYear !== 'before_2020'
            && (!preg_match('/^\d{4}$/', $writeoffYear)
                || (int) $writeoffYear < 2020
                || (int) $writeoffYear > $currentYear)) {
            sendResponse(422, 'Filter tahun hapus buku tidak valid.', null);
        }

        $paymentStatus = strtolower($this->queryString($query, 'payment_status', 10));
        if ($paymentStatus === '') $paymentStatus = 'all';
        if (!in_array($paymentStatus, ['all', 'paid', 'unpaid'], true)) {
            sendResponse(422, 'Filter status pembayaran tidak valid.', null);
        }
        $visitStatus = strtolower($this->queryString($query, 'visit_status', 20));
        if ($visitStatus === '') $visitStatus = 'all';
        if (!in_array($visitStatus, ['all', 'contacted', 'non_contacted', 'none'], true)) {
            sendResponse(422, 'Filter status kunjungan tidak valid.', null);
        }
        $visitFrequency = $this->queryString($query, 'visit_frequency', 10);
        if ($visitFrequency === '') $visitFrequency = 'all';
        if (!in_array($visitFrequency, ['all', '0', '1', '2_3', '4_plus'], true)) {
            sendResponse(422, 'Filter frekuensi kunjungan tidak valid.', null);
        }
        $promiseActionInput = $this->queryString($query, 'promise_action', 8);
        $promiseAction = strtolower($promiseActionInput) === 'none' ? 'none' : strtoupper($promiseActionInput);
        if ($promiseAction === '' || $promiseAction === 'ALL') $promiseAction = 'all';
        $promiseCodes = ['PTP', 'PET', 'PPK', 'LNS', 'RES'];
        if ($promiseAction !== 'all' && $promiseAction !== 'none' && !in_array($promiseAction, $promiseCodes, true)) {
            sendResponse(422, 'Filter janji bayar tidak valid.', null);
        }
        $promiseDateScope = strtolower($this->queryString($query, 'promise_date_scope', 16));
        if ($promiseDateScope === '' || $promiseDateScope === 'month_end') $promiseDateScope = 'current_month';
        if (!in_array($promiseDateScope, ['current_month', 'all'], true)) {
            sendResponse(422, 'Batas tanggal janji bayar tidak valid.', null);
        }
        $promiseMonthStart = (new DateTimeImmutable($actualDate))->modify('first day of this month')->format('Y-m-d');
        $promiseMonthEnd = (new DateTimeImmutable($actualDate))->modify('first day of next month')->format('Y-m-d');
        $picStatus = strtolower($this->queryString($query, 'pic_status', 12));
        if ($picStatus === '') $picStatus = 'all';
        if (!in_array($picStatus, ['all', 'mapped', 'unmapped'], true)) {
            sendResponse(422, 'Filter status mapping PH tidak valid.', null);
        }

        $page = $this->positiveInteger($query['page'] ?? '1', 'Halaman');
        $perPage = $this->positiveInteger($query['per_page'] ?? '25', 'Jumlah baris');
        if (!in_array($perPage, [25, 50, 100], true)) {
            sendResponse(422, 'Jumlah baris harus 25, 50, atau 100.', null);
        }
        $visitSortableColumns = ['visitDate', 'debtor', 'account', 'actionCode', 'location', 'promiseAmount', 'amountCall', 'phBalance', 'author'];
        $sortBy = $this->queryString($query, 'sort_by', 24);
        if ($sortBy !== '' && !in_array($sortBy, $visitSortableColumns, true)) {
            sendResponse(422, 'Kolom pengurutan kunjungan tidak valid.', null);
        }
        $sortDirection = strtolower($this->queryString($query, 'sort_dir', 4));
        if ($sortDirection === '') $sortDirection = 'desc';
        if (!in_array($sortDirection, ['asc', 'desc'], true)) {
            sendResponse(422, 'Arah pengurutan kunjungan tidak valid.', null);
        }
        $exportXlsxInput = $this->queryString($query, 'export_xlsx', 1);
        if (!in_array($exportXlsxInput, ['', '0', '1'], true)) {
            sendResponse(422, 'Parameter ekspor Excel tidak valid.', null);
        }
        $exportXlsx = $exportXlsxInput === '1';

        $amountOfficeCodes = array_column($officeFilters['offices'], 'kode_kantor');
        if ($selectedOffice !== '') {
            $amountOfficeCodes = [$selectedOffice];
        } elseif ($selectedKorwil !== '') {
            $amountOfficeCodes = array_values(array_filter(
                $amountOfficeCodes,
                static fn(string $code): bool => (collectionOfficeKorwilByOfficeCode($code)['key'] ?? '') === $selectedKorwil
            ));
        }
        $amountCallClosingDate = $closingDate;
        $amountCall = $summaryOnly
            ? $this->ensureAmountCallCache($amountCallClosingDate, $actualDate, $amountOfficeCodes, true, true)
            : (($lightweight && $paymentStatus === 'all')
                ? ['cache_key' => '', 'ready' => false, 'stale' => false, 'error' => null]
                : $this->ensureAmountCallCache($amountCallClosingDate, $actualDate, $amountOfficeCodes));
        $paymentFilterWasReset = $paymentStatus !== 'all' && !$amountCall['ready'];
        if ($paymentFilterWasReset) $paymentStatus = 'all';
        $visitSortExpressions = [
            'visitDate' => 'v.created_at',
            'debtor' => 'p.nama_nasabah',
            'account' => 'p.nomor_rekening',
            'actionCode' => 'v.kode_tindakan',
            'location' => 'v.lokasi_tindakan',
            'promiseAmount' => 'v.nominal_janji',
            'amountCall' => $amountCall['ready'] ? 'ac.amount_call' : 'NULL',
            'phBalance' => $amountCall['ready'] ? '(p.saldo_hapus_buku - COALESCE(ac.amount_call, 0.00))' : 'NULL',
            'author' => 'v.created_by_name',
        ];

        $visitStart = $visitFrom !== '' ? $visitFrom . ' 00:00:00' : '1000-01-01 00:00:00';
        $visitEnd = $visitTo !== '' ? (new DateTimeImmutable($visitTo))->modify('+1 day')->format('Y-m-d') . ' 00:00:00' : '9999-12-31 23:59:59';

        $conditions = $officeFilters['conditions'];
        $bindings = $officeFilters['bindings'];
        $conditions[] = 'p.is_current = 1';
        $conditions[] = 'p.created = :visit_closing_date';
        $bindings[':visit_closing_date'] = $closingDate;
        if ($visitPeriod !== 'all') {
            $conditions[] = 'v.created_at >= :visit_range_start AND v.created_at < :visit_range_end';
            $bindings[':visit_range_start'] = $visitStart;
            $bindings[':visit_range_end'] = $visitEnd;
        }
        if ($visitDate !== '') {
            $conditions[] = 'v.created_at >= :visit_date_start AND v.created_at < :visit_date_end';
            $bindings[':visit_date_start'] = $visitDate . ' 00:00:00';
            $bindings[':visit_date_end'] = (new DateTimeImmutable($visitDate))->modify('+1 day')->format('Y-m-d') . ' 00:00:00';
        }
        if ($visitActionCode !== '') {
            $conditions[] = 'v.kode_tindakan = :visit_action_code';
            $bindings[':visit_action_code'] = $visitActionCode;
        }
        if ($visitLocation !== '') {
            $conditions[] = 'v.lokasi_tindakan = :visit_location';
            $bindings[':visit_location'] = $visitLocation;
        }
        foreach ([
            'debtor' => [$debtorFilter, ['p.nama_nasabah']],
            'account' => [$accountFilter, ['p.nomor_rekening', 'p.nomor_rekening_lama']],
            'promise_amount' => [$promiseAmountFilter, ['CAST(COALESCE(v.nominal_janji, 0.00) AS CHAR)']],
        ] as $filterKey => [$filterValue, $expressions]) {
            if ($filterValue === '') continue;
            $parameter = ':visit_column_' . $filterKey;
            $conditions[] = '(' . implode(' OR ', array_map(static fn(string $expression): string => $expression . " LIKE {$parameter} ESCAPE '!'", $expressions)) . ')';
            $bindings[$parameter] = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $filterValue) . '%';
        }
        if ($selectedPicEmployeeId !== '') {
            $conditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic mapped_pic
                WHERE mapped_pic.kode_kantor = p.kode_kantor
                  AND mapped_pic.nomor_rekening = p.nomor_rekening
                  AND mapped_pic.employee_id = :visit_pic_employee_id
            )';
            $bindings[':visit_pic_employee_id'] = $selectedPicEmployeeId;
        }
        if ($writeoffYear === 'before_2020') {
            $conditions[] = 'p.tanggal_hapus_buku < :visit_writeoff_year_end';
            $bindings[':visit_writeoff_year_end'] = '2020-01-01';
        } elseif ($writeoffYear !== 'all') {
            $conditions[] = 'p.tanggal_hapus_buku >= :visit_writeoff_year_start AND p.tanggal_hapus_buku < :visit_writeoff_year_end';
            $bindings[':visit_writeoff_year_start'] = $writeoffYear . '-01-01';
            $bindings[':visit_writeoff_year_end'] = ((int) $writeoffYear + 1) . '-01-01';
        }
        foreach ([
            'kabupaten_kota' => $selectedKabupaten,
            'kecamatan' => $selectedKecamatan,
            'desa' => $selectedDesa,
        ] as $field => $value) {
            if ($value !== '') {
                $parameter = ':visit_filter_' . $field;
                $conditions[] = 'p.' . $field . ' = ' . $parameter;
                $bindings[$parameter] = $value;
            }
        }

        $visitCountFilter = '(SELECT COUNT(*) FROM collection_ph_visits vf
            WHERE vf.ph_account_id = p.id AND vf.created_at >= :visit_frequency_start
                AND vf.created_at < :visit_frequency_end)';
        if ($visitFrequency !== 'all') {
            $bindings[':visit_frequency_start'] = $visitStart;
            $bindings[':visit_frequency_end'] = $visitEnd;
            $conditions[] = match ($visitFrequency) {
                '0' => $visitCountFilter . ' = 0',
                '1' => $visitCountFilter . ' = 1',
                '2_3' => $visitCountFilter . ' BETWEEN 2 AND 3',
                '4_plus' => $visitCountFilter . ' >= 4',
            };
        }

        $promiseCodeFilter = "(SELECT vp.kode_tindakan FROM collection_ph_visits vp
            WHERE vp.ph_account_id = p.id AND vp.kode_tindakan IN ('PTP', 'PET', 'PPK', 'LNS', 'RES')
                AND vp.created_at >= :visit_promise_start AND vp.created_at < :visit_promise_end
            ORDER BY vp.created_at DESC, vp.id DESC LIMIT 1)";
        if ($promiseAction !== 'all') {
            $bindings[':visit_promise_start'] = $visitStart;
            $bindings[':visit_promise_end'] = $visitEnd;
            if ($promiseAction === 'none') {
                $conditions[] = $promiseCodeFilter . ' IS NULL';
            } else {
                $conditions[] = $promiseCodeFilter . ' = :visit_promise_code';
                $bindings[':visit_promise_code'] = $promiseAction;
            }
        }

        $lastVisitStatusFilter = "(SELECT action.status_kunjungan
            FROM collection_ph_visits last_visit
            LEFT JOIN collection_visit_action_catalog action
                ON action.kode_tindakan = last_visit.kode_tindakan
            WHERE last_visit.ph_account_id = p.id
            ORDER BY last_visit.created_at DESC, last_visit.id DESC LIMIT 1)";
        if ($visitStatus === 'none') {
            $conditions[] = $lastVisitStatusFilter . ' IS NULL';
        } elseif ($visitStatus !== 'all') {
            $conditions[] = $lastVisitStatusFilter . ' = :visit_last_status';
            $bindings[':visit_last_status'] = $visitStatus;
        }
        if ($paymentStatus !== 'all') {
            $conditions[] = $paymentStatus === 'paid'
                ? 'COALESCE(ac.amount_call, 0) > 0'
                : 'COALESCE(ac.amount_call, 0) <= 0';
        }
        if ($amountCallFilter !== '' || $phBalanceFilter !== '') {
            if (!$amountCall['ready']) {
                sendResponse(409, 'Filter Amount Call dan Saldo PH belum tersedia karena data Amount Call belum siap.', null);
            }
            if ($amountCallFilter !== '') {
                $conditions[] = "CAST(COALESCE(ac.amount_call, 0.00) AS CHAR) LIKE :visit_column_amount_call ESCAPE '!'";
                $bindings[':visit_column_amount_call'] = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $amountCallFilter) . '%';
            }
            if ($phBalanceFilter !== '') {
                $conditions[] = "CAST((p.saldo_hapus_buku - COALESCE(ac.amount_call, 0.00)) AS CHAR) LIKE :visit_column_ph_balance ESCAPE '!'";
                $bindings[':visit_column_ph_balance'] = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $phBalanceFilter) . '%';
            }
        }

        if ($search !== '') {
            $like = '%' . str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $search) . '%';
            $searchColumns = [
                'DATE_FORMAT(v.created_at, "%Y-%m-%d %H:%i:%s")',
                'p.nama_nasabah', 'p.nomor_rekening', 'p.nomor_rekening_lama', 'p.kode_kantor', 'p.nama_kantor',
                'p.alamat', 'p.desa', 'p.kecamatan', 'p.kabupaten_kota',
                'v.kode_tindakan', 'v.jenis_tindakan', 'v.lokasi_tindakan', 'v.orang_ditemui', 'v.nama_orang_ditemui', 'v.telepon_orang_ditemui', 'v.keterangan',
                'CAST(COALESCE(v.nominal_janji, 0.00) AS CHAR)',
                'CAST(COALESCE(p.saldo_hapus_buku, 0.00) AS CHAR)',
                'DATE_FORMAT(v.tanggal_janji, "%Y-%m-%d")',
                'v.created_by_name',
            ];
            if ($amountCall['ready']) {
                $searchColumns[] = 'CAST(COALESCE(ac.amount_call, 0.00) AS CHAR)';
                $searchColumns[] = 'DATE_FORMAT(ac.last_payment_date, "%Y-%m-%d")';
            }
            $searchConditions = [];
            foreach ($searchColumns as $index => $column) {
                $parameter = ':visit_search_' . $index;
                $searchConditions[] = $column . " LIKE {$parameter} ESCAPE '!'";
                $bindings[$parameter] = $like;
            }
            $conditions[] = '(' . implode(' OR ', $searchConditions) . ')';
        }
        if ($employeeId !== '') {
            $conditions[] = 'v.created_by_employee_id = :visit_employee_id';
            $bindings[':visit_employee_id'] = $employeeId;
        }
        $mappingExistsCondition = 'EXISTS (
            SELECT 1 FROM collection_ph_debtor_pic mapped_pic
            WHERE mapped_pic.kode_kantor = p.kode_kantor
              AND mapped_pic.nomor_rekening = p.nomor_rekening
        )';
        $mappingConditions = $conditions;
        $mappingBindings = $bindings;
        if ($picStatus === 'mapped') {
            $conditions[] = $mappingExistsCondition;
        } elseif ($picStatus === 'unmapped') {
            $conditions[] = 'NOT ' . $mappingExistsCondition;
        }
        $where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
        $mappingWhere = $mappingConditions ? ' WHERE ' . implode(' AND ', $mappingConditions) : '';

        try {
            $amountCallJoin = $amountCall['ready']
                ? ' LEFT JOIN collection_ph_amount_call_cache_items ac
                      ON ac.cache_key = :visit_amount_call_cache_key
                     AND ac.kode_kantor COLLATE utf8mb4_unicode_ci = p.kode_kantor COLLATE utf8mb4_unicode_ci
                     AND ac.no_rekening COLLATE utf8mb4_unicode_ci = p.nomor_rekening COLLATE utf8mb4_unicode_ci'
                : '';
            $joinedFrom = ' FROM collection_ph_visits v
                INNER JOIN collection_ph_unhandled p ON p.id = v.ph_account_id' . $amountCallJoin;
            $countBindings = $bindings;
            if ($amountCall['ready']) {
                $countBindings[':visit_amount_call_cache_key'] = $amountCall['cache_key'];
            }
            $snapshotAvailable = false;
            if ($summaryOnly) {
                $snapshotQuery = $this->db->prepare(
                    'SELECT EXISTS (SELECT 1 FROM collection_ph_unhandled p WHERE '
                    . implode(' AND ', [...$officeFilters['conditions'], 'p.is_current = 1', 'p.created = :visit_snapshot_date'])
                    . ')'
                );
                $snapshotQuery->execute($officeFilters['bindings'] + [':visit_snapshot_date' => $closingDate]);
                $snapshotAvailable = (bool) $snapshotQuery->fetchColumn();
            }
            $mappingCountsInMainQuery = $picStatus === 'all';
            $mappingCountSelect = $mappingCountsInMainQuery
                ? ', COALESCE(SUM(CASE WHEN ' . $mappingExistsCondition . ' THEN 1 ELSE 0 END), 0) AS mapped_visit_count'
                : '';
            $count = $this->db->prepare(
                'SELECT COUNT(*) AS visit_count,
                        COUNT(DISTINCT v.ph_account_id) AS debtor_count,
                        COUNT(DISTINCT v.created_by_employee_id) AS employee_count' . $mappingCountSelect . '
                 ' . $joinedFrom . $where
            );
            $count->execute($countBindings);
            $summary = $count->fetch(PDO::FETCH_ASSOC) ?: [];
            if ($mappingCountsInMainQuery) {
                $summary['unmapped_visit_count'] = max(
                    0,
                    (int) ($summary['visit_count'] ?? 0) - (int) ($summary['mapped_visit_count'] ?? 0)
                );
            }

            $nominativePromiseConditions = [
                ...$officeFilters['conditions'],
                'p.is_current = 1',
                'p.created = :visit_promise_closing',
            ];
            $nominativePromiseBindings = $officeFilters['bindings'] + [
                ':visit_promise_closing' => $closingDate,
            ];
            if ($selectedPicEmployeeId !== '') {
                $nominativePromiseConditions[] = 'EXISTS (
                    SELECT 1 FROM collection_ph_debtor_pic promise_pic
                    WHERE promise_pic.kode_kantor = p.kode_kantor
                      AND promise_pic.nomor_rekening = p.nomor_rekening
                      AND promise_pic.employee_id = :visit_promise_pic_employee
                )';
                $nominativePromiseBindings[':visit_promise_pic_employee'] = $selectedPicEmployeeId;
            } elseif ($picStatus === 'mapped' || $picStatus === 'unmapped') {
                $mappingCondition = 'EXISTS (
                    SELECT 1 FROM collection_ph_debtor_pic promise_pic
                    WHERE promise_pic.kode_kantor = p.kode_kantor
                      AND promise_pic.nomor_rekening = p.nomor_rekening
                )';
                $nominativePromiseConditions[] = $picStatus === 'mapped'
                    ? $mappingCondition
                    : 'NOT ' . $mappingCondition;
            }
            foreach ([
                'kabupaten_kota' => $selectedKabupaten,
                'kecamatan' => $selectedKecamatan,
                'desa' => $selectedDesa,
            ] as $field => $value) {
                if ($value === '') continue;
                $parameter = ':visit_promise_' . $field;
                $nominativePromiseConditions[] = 'p.' . $field . ' = ' . $parameter;
                $nominativePromiseBindings[$parameter] = $value;
            }
            if ($writeoffYear === 'before_2020') {
                $nominativePromiseConditions[] = 'p.tanggal_hapus_buku < :visit_promise_writeoff_end';
                $nominativePromiseBindings[':visit_promise_writeoff_end'] = '2020-01-01';
            } elseif ($writeoffYear !== 'all') {
                $nominativePromiseConditions[] = 'p.tanggal_hapus_buku >= :visit_promise_writeoff_start AND p.tanggal_hapus_buku < :visit_promise_writeoff_end';
                $nominativePromiseBindings[':visit_promise_writeoff_start'] = $writeoffYear . '-01-01';
                $nominativePromiseBindings[':visit_promise_writeoff_end'] = ((int) $writeoffYear + 1) . '-01-01';
            }
            $summary['total_promise_amount'] = $this->sumLatestPhPromiseAmount(
                $nominativePromiseConditions,
                $nominativePromiseBindings,
                $actualDate,
                $promiseDateScope,
                null,
                $visitPeriod === 'all' ? null : [$visitStart, $visitEnd]
            );
            $totalRows = (int) ($summary['visit_count'] ?? 0);
            $totalPages = max(1, intdiv($totalRows + $perPage - 1, $perPage));
            $page = min($page, $totalPages);
            $offset = ($page - 1) * $perPage;

            $mappingSummary = $mappingCountsInMainQuery ? $summary : [];
            if (!$mappingCountsInMainQuery) {
                $mappingCountBindings = $mappingBindings;
                if ($amountCall['ready']) {
                    $mappingCountBindings[':visit_amount_call_cache_key'] = $amountCall['cache_key'];
                }
                $mappingCountSql = $this->db->prepare(
                    'SELECT COALESCE(SUM(CASE WHEN ' . $mappingExistsCondition . ' THEN 1 ELSE 0 END), 0) AS mapped_visit_count,
                            COALESCE(SUM(CASE WHEN NOT ' . $mappingExistsCondition . ' THEN 1 ELSE 0 END), 0) AS unmapped_visit_count
                     ' . $joinedFrom . $mappingWhere
                );
                $mappingCountSql->execute($mappingCountBindings);
                $mappingSummary = $mappingCountSql->fetch(PDO::FETCH_ASSOC) ?: [];
            }

            $totalAmountCall = null;
            $totalSaldoPh = null;
            if ($amountCall['ready']) {
                $amountCallTotal = $this->db->prepare(
                    'SELECT COALESCE(SUM(account_amount.amount_call), 0.00) AS total_amount_call,
                            COALESCE(SUM(account_amount.saldo_ph), 0.00) AS total_saldo_ph
                     FROM (
                        SELECT p.id,
                               MAX(COALESCE(ac.amount_call, 0.00)) AS amount_call,
                               CASE WHEN MAX(p.saldo_hapus_buku) IS NULL THEN 0.00
                                    ELSE MAX(p.saldo_hapus_buku) - MAX(COALESCE(ac.amount_call, 0.00)) END AS saldo_ph
                        ' . $joinedFrom . $where . '
                        GROUP BY p.id
                     ) account_amount'
                );
                $amountCallTotal->execute($countBindings);
                $amountCallSummary = $amountCallTotal->fetch(PDO::FETCH_ASSOC) ?: [];
                $totalAmountCall = (string) ($amountCallSummary['total_amount_call'] ?? '0.00');
                $totalSaldoPh = (string) ($amountCallSummary['total_saldo_ph'] ?? '0.00');
            }

            $employees = [];
            if (!$lightweight && !$exportXlsx) {
                $employeeSql = $this->db->prepare(
                    'SELECT v.created_by_employee_id AS id, MAX(v.created_by_name) AS name
                     FROM collection_ph_visits v
                     INNER JOIN collection_ph_unhandled p ON p.id = v.ph_account_id
                     WHERE ' . implode(' AND ', [...$officeFilters['conditions'], 'p.is_current = 1', 'p.created = :visit_employees_closing']) . '
                     GROUP BY v.created_by_employee_id
                     ORDER BY name ASC'
                );
                $employeeSql->execute($officeFilters['bindings'] + [':visit_employees_closing' => $closingDate]);
                $employees = $employeeSql->fetchAll(PDO::FETCH_ASSOC);
            }

            $amountCallSelect = $amountCall['ready']
                ? 'COALESCE(ac.amount_call, 0.00) AS amount_call,
                   ac.last_payment_date AS last_payment_date,
                   CASE WHEN p.saldo_hapus_buku IS NULL THEN NULL
                        ELSE p.saldo_hapus_buku - COALESCE(ac.amount_call, 0.00) END AS saldo_ph'
                : 'NULL AS amount_call, NULL AS last_payment_date, NULL AS saldo_ph';

            $rows = null;
            if (!$summaryOnly || $exportXlsx) {
                $rowsSql =
                    'SELECT v.id, v.ph_account_id, p.nomor_rekening, p.nama_nasabah, p.kode_kantor,
                            p.nama_kantor, p.alamat, p.desa, p.kecamatan, p.kabupaten_kota,
                            CASE WHEN ' . $mappingExistsCondition . ' THEN 1 ELSE 0 END AS is_mapped,
                            v.created_by_employee_id, v.created_by_name, v.kode_tindakan, v.jenis_tindakan,
                            (SELECT action.status_kunjungan FROM collection_visit_action_catalog action
                             WHERE action.kode_tindakan = v.kode_tindakan LIMIT 1) AS action_status,
                            v.lokasi_tindakan, v.orang_ditemui, v.nama_orang_ditemui, v.telepon_orang_ditemui, v.nominal_janji, v.tanggal_janji,
                            v.keterangan, v.latitude, v.longitude, v.created_at, ' . $amountCallSelect . ',
                            (v.foto_data IS NOT NULL) AS has_photo
                     ' . $joinedFrom . $where . '
                     ORDER BY ' . ($sortBy !== '' ? $visitSortExpressions[$sortBy] . ' ' . strtoupper($sortDirection) . ', v.id DESC' : 'v.created_at DESC, v.id DESC');
                if (!$exportXlsx) $rowsSql .= ' LIMIT :limit OFFSET :offset';
                $rows = $this->db->prepare($rowsSql);
                foreach ($countBindings as $name => $value) {
                    $rows->bindValue($name, $value, PDO::PARAM_STR);
                }
                if (!$exportXlsx) {
                    $rows->bindValue(':limit', $perPage, PDO::PARAM_INT);
                    $rows->bindValue(':offset', $offset, PDO::PARAM_INT);
                }
                $rows->execute();
            }

            if ($exportXlsx) {
                $headings = [
                    'Waktu', 'No. rekening', 'Nama debitur', 'Kode kantor', 'Kantor',
                    'Hasil kunjungan', 'Jenis tindakan', 'Lokasi', 'Hubungan orang ditemui', 'Nama orang ditemui', 'Telepon orang ditemui', 'Keterangan',
                    'Nominal janji', 'Tanggal janji', 'Amount Call', 'Tanggal terakhir bayar',
                    'Saldo PH', 'Petugas',
                ];
                $rowNumber = 1;
                $worksheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                    . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                    . '<sheetViews><sheetView showGridLines="0" workbookViewId="0">'
                    . '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                    . '<cols>'
                    . '<col min="1" max="1" width="22" customWidth="1"/><col min="2" max="2" width="20" customWidth="1"/>'
                    . '<col min="3" max="3" width="30" customWidth="1"/><col min="4" max="4" width="14" customWidth="1"/>'
                    . '<col min="5" max="5" width="26" customWidth="1"/><col min="6" max="6" width="20" customWidth="1"/>'
                    . '<col min="7" max="7" width="30" customWidth="1"/><col min="8" max="8" width="20" customWidth="1"/>'
                    . '<col min="9" max="9" width="20" customWidth="1"/><col min="10" max="10" width="30" customWidth="1"/>'
                    . '<col min="11" max="11" width="22" customWidth="1"/><col min="12" max="12" width="52" customWidth="1"/>'
                    . '<col min="13" max="13" width="18" customWidth="1"/><col min="14" max="14" width="20" customWidth="1"/>'
                    . '<col min="15" max="15" width="22" customWidth="1"/><col min="16" max="16" width="20" customWidth="1"/><col min="17" max="17" width="20" customWidth="1"/><col min="18" max="18" width="30" customWidth="1"/>'
                    . '</cols><sheetData>' . $this->visitRecapXlsxRow($rowNumber, $headings, true);
                while ($row = $rows->fetch(PDO::FETCH_ASSOC)) {
                    $visit = $this->mapVisit($row);
                    $rowNumber++;
                    $worksheet .= $this->visitRecapXlsxRow($rowNumber, [
                        $visit['createdAt'], $visit['account'], $visit['debtorName'], $visit['branchCode'],
                        $visit['branchName'], $visit['actionCode'], $visit['actionType'], $visit['location'],
                        $visit['personMet'], $visit['personName'], $visit['personPhone'], $visit['note'],
                        ['value' => $visit['promiseAmount'], 'numeric' => true], $visit['promiseDate'],
                        ['value' => $visit['amountCall'], 'numeric' => true], $visit['lastPaymentDate'],
                        ['value' => $visit['phBalance'], 'numeric' => true], $visit['author'],
                    ]);
                }
                $worksheet .= '</sheetData><autoFilter ref="A1:R' . $rowNumber . '"/></worksheet>';
                $xlsx = $this->buildMappingXlsx([
                    '[Content_Types].xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                        . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                        . '<Default Extension="xml" ContentType="application/xml"/>'
                        . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                        . '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                        . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                        . '</Types>',
                    '_rels/.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                        . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
                        . '</Relationships>',
                    'xl/workbook.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                        . '<sheets><sheet name="Rekap Kunjungan PH" sheetId="1" r:id="rId1"/></sheets></workbook>',
                    'xl/_rels/workbook.xml.rels' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                        . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
                        . '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
                        . '</Relationships>',
                    'xl/styles.xml' => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                        . '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                        . '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
                        . '<fills count="1"><fill><patternFill patternType="none"/></fill></fills>'
                        . '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
                        . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
                        . '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
                        . '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
                        . '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
                        . '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
                        . '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
                    'xl/worksheets/sheet1.xml' => $worksheet,
                ]);
                header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                header('Content-Disposition: attachment; filename="rekap-kunjungan-ph-' . $closingDate . '-' . $actualDate . '.xlsx"');
                header('Cache-Control: private, no-store, no-cache, must-revalidate');
                header('X-Content-Type-Options: nosniff');
                echo $xlsx;
                exit;
            }

            sendResponse(200, 'Rekap kunjungan PH berhasil dimuat.', [
                'items' => $summaryOnly ? [] : array_map([$this, 'mapVisit'], $rows->fetchAll(PDO::FETCH_ASSOC)),
                'summary' => [
                    'visit_count' => $totalRows,
                    'debtor_count' => (int) ($summary['debtor_count'] ?? 0),
                    'employee_count' => (int) ($summary['employee_count'] ?? 0),
                    'total_promise_amount' => (string) ($summary['total_promise_amount'] ?? '0.00'),
                    'total_amount_call' => $totalAmountCall,
                    'total_saldo_ph' => $totalSaldoPh,
                    'mapped_visit_count' => (int) ($mappingSummary['mapped_visit_count'] ?? 0),
                    'unmapped_visit_count' => (int) ($mappingSummary['unmapped_visit_count'] ?? 0),
                ],
                'employees' => $employees,
                'offices' => $officeFilters['offices'],
                'korwils' => $officeFilters['korwils'],
                'regions' => $lightweight
                    ? ['kabupaten_kota' => [], 'kecamatan' => [], 'desa' => []]
                    : $this->loadRegionOptions(
                        $officeFilters['conditions'],
                        $officeFilters['bindings'],
                        $closingDate,
                        $selectedKabupaten,
                        $selectedKecamatan
                    ),
                'filters' => [
                    'kode_kantor' => $selectedOffice,
                    'korwil' => $selectedKorwil,
                    'pic_employee_id' => $selectedPicEmployeeId,
                    'created' => $closingDate,
                    'actual_date' => $actualDate,
                    'visit_from' => $visitFrom,
                    'visit_to' => $visitTo,
                    'visit_period' => $visitPeriod === 'all' ? 'all' : '',
                    'writeoff_year' => $writeoffYear,
                    'payment_status' => $paymentStatus,
                    'visit_status' => $visitStatus,
                    'promise_action' => $promiseAction,
                    'promise_date_scope' => $promiseDateScope,
                    'pic_status' => $picStatus,
                    'visit_frequency' => $visitFrequency,
                    'kabupaten_kota' => $selectedKabupaten,
                    'kecamatan' => $selectedKecamatan,
                    'desa' => $selectedDesa,
                    'employee_id' => $employeeId,
                    'visit_date' => $visitDate,
                    'visit_action_code' => $visitActionCode,
                    'visit_location' => $visitLocation,
                ],
                'amount_call' => [
                    'available' => $amountCall['ready'],
                    'stale' => $amountCall['stale'],
                    'message' => $paymentFilterWasReset
                        ? 'Data Amount Call belum tersedia. Filter status bayar dikembalikan ke Semua status.'
                        : $amountCall['error'],
                ],
                'scope' => ['type' => $scope['type'], 'label' => $scope['label']],
                'snapshot_available' => $summaryOnly ? $snapshotAvailable : null,
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total_rows' => $totalRows,
                    'total_pages' => $totalPages,
                ],
            ]);
        } catch (Throwable $error) {
            error_log('Collection PH visit list failed: ' . $error->getMessage());
            sendResponse(500, 'Rekap kunjungan PH gagal dimuat.', null);
        }
    }

    public function visitHistory(array $query, array $scope, ?string $assignedEmployeeId = null): void
    {
        $account = $this->queryString($query, 'account', 50);
        if ($account === '') {
            sendResponse(422, 'Nomor rekening wajib diisi.', null);
        }

        $page = $this->positiveInteger($query['page'] ?? '1', 'Halaman');
        $perPage = $this->positiveInteger($query['per_page'] ?? '25', 'Jumlah baris');
        if (!in_array($perPage, [25, 50, 100], true)) {
            sendResponse(422, 'Jumlah baris harus 25, 50, atau 100.', null);
        }

        [$scopeConditions, $scopeBindings] = $this->scopeConditions($scope, 'p');
        $accountConditions = ['p.nomor_rekening = :history_account', ...$scopeConditions];
        $accountBindings = [':history_account' => $account, ...$scopeBindings];
        if ($assignedEmployeeId !== null) {
            $accountConditions[] = 'p.is_current = 1';
            $accountConditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic assigned_pic
                WHERE assigned_pic.kode_kantor = p.kode_kantor
                  AND assigned_pic.nomor_rekening = p.nomor_rekening
                  AND assigned_pic.employee_id = :history_assigned_employee_id
            )';
            $accountBindings[':history_assigned_employee_id'] = $assignedEmployeeId;
        }
        $accountSql = $this->db->prepare(
            'SELECT p.id FROM collection_ph_unhandled p WHERE ' . implode(' AND ', $accountConditions) . ' ORDER BY p.id ASC'
        );

        try {
            $accountSql->execute($accountBindings);
            $accountIds = array_map('intval', $accountSql->fetchAll(PDO::FETCH_COLUMN));
            if (!$accountIds) {
                sendResponse(404, 'Rekening PH tidak ditemukan.', null);
            }

            $placeholders = [];
            $bindings = [];
            foreach ($accountIds as $index => $accountId) {
                $parameter = ':history_ph_id_' . $index;
                $placeholders[] = $parameter;
                $bindings[$parameter] = $accountId;
            }
            [$visitScopeConditions, $visitScopeBindings] = $this->scopeConditions($scope, 'v');
            $conditions = ['v.ph_account_id IN (' . implode(', ', $placeholders) . ')', ...$visitScopeConditions];
            $bindings += $visitScopeBindings;
            if ($assignedEmployeeId !== null) {
                $conditions[] = 'v.created_by_employee_id = :history_created_by_employee';
                $bindings[':history_created_by_employee'] = trim($assignedEmployeeId);
            }
            $where = ' WHERE ' . implode(' AND ', $conditions);

            $count = $this->db->prepare('SELECT COUNT(*) FROM collection_ph_visits v' . $where);
            $count->execute($bindings);
            $totalRows = (int) $count->fetchColumn();
            $totalPages = max(1, intdiv($totalRows + $perPage - 1, $perPage));
            $page = min($page, $totalPages);

            $rows = $this->db->prepare(
                'SELECT v.id, v.ph_account_id, v.nomor_rekening, v.nama_nasabah, v.kode_kantor,
                        v.created_by_employee_id, v.created_by_name, v.kode_tindakan, v.jenis_tindakan,
                        v.lokasi_tindakan, v.orang_ditemui, v.nama_orang_ditemui, v.telepon_orang_ditemui, v.nominal_janji, v.tanggal_janji,
                        v.keterangan, v.latitude, v.longitude, v.created_at,
                        (v.foto_data IS NOT NULL) AS has_photo
                 FROM collection_ph_visits v' . $where . '
                 ORDER BY v.created_at DESC, v.id DESC
                 LIMIT :limit OFFSET :offset'
            );
            foreach ($bindings as $name => $value) {
                $rows->bindValue($name, $value, is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR);
            }
            $rows->bindValue(':limit', $perPage, PDO::PARAM_INT);
            $rows->bindValue(':offset', ($page - 1) * $perPage, PDO::PARAM_INT);
            $rows->execute();

            sendResponse(200, 'Riwayat kunjungan PH berhasil dimuat.', [
                'items' => array_map([$this, 'mapVisit'], $rows->fetchAll(PDO::FETCH_ASSOC)),
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total_rows' => $totalRows,
                    'total_pages' => $totalPages,
                ],
            ]);
        } catch (Throwable $error) {
            error_log('Collection PH visit history failed: ' . $error->getMessage());
            sendResponse(500, 'Riwayat kunjungan PH gagal dimuat.', null);
        }
    }

    public function visitDetail($visitId, array $scope, ?string $assignedEmployeeId = null): void
    {
        $id = $this->positiveInteger($visitId, 'ID kunjungan');
        [$scopeConditions, $bindings] = $this->scopeConditions($scope, 'v');
        $conditions = ['v.id = :visit_id', ...$scopeConditions];
        $bindings[':visit_id'] = $id;
        if ($assignedEmployeeId !== null) {
            $conditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic assigned_pic
                WHERE assigned_pic.kode_kantor = v.kode_kantor
                  AND assigned_pic.nomor_rekening = v.nomor_rekening
                  AND assigned_pic.employee_id = :visit_assigned_employee_id
            )';
            $bindings[':visit_assigned_employee_id'] = $assignedEmployeeId;
            $conditions[] = 'v.created_by_employee_id = :visit_created_by_employee_id';
            $bindings[':visit_created_by_employee_id'] = trim($assignedEmployeeId);
        }

        try {
            $statement = $this->db->prepare(
                'SELECT v.id, v.ph_account_id, v.nomor_rekening, v.nama_nasabah, v.kode_kantor,
                        v.created_by_employee_id, v.created_by_name, v.kode_tindakan, v.jenis_tindakan,
                        v.lokasi_tindakan, v.orang_ditemui, v.nama_orang_ditemui, v.telepon_orang_ditemui, v.nominal_janji, v.tanggal_janji,
                        v.keterangan, v.latitude, v.longitude, v.created_at,
                        (v.foto_data IS NOT NULL) AS has_photo
                 FROM collection_ph_visits v WHERE ' . implode(' AND ', $conditions) . ' LIMIT 1'
            );
            $statement->execute($bindings);
            $visit = $statement->fetch(PDO::FETCH_ASSOC);
            if (!$visit) {
                sendResponse(404, 'Catatan kunjungan tidak ditemukan.', null);
            }

            sendResponse(200, 'Detail kunjungan PH berhasil dimuat.', $this->mapVisit($visit));
        } catch (Throwable $error) {
            error_log('Collection PH visit detail failed: ' . $error->getMessage());
            sendResponse(500, 'Detail kunjungan PH gagal dimuat.', null);
        }
    }

    public function createVisit(array $input, array $scope, array $actor, ?string $assignedEmployeeId = null): void
    {
        $phAccountId = $this->positiveInteger($input['ph_account_id'] ?? '', 'ID rekening');
        $submittedAccount = $this->inputString($input, 'nomor_rekening');
        $actionCode = strtoupper($this->inputString($input, 'kode_tindakan'));
        $actionType = $this->inputString($input, 'jenis_tindakan');
        $location = $this->inputString($input, 'lokasi_tindakan');
        $personMet = $this->inputString($input, 'orang_ditemui');
        $personName = $this->inputString($input, 'nama_orang_ditemui');
        $personPhone = $this->inputString($input, 'telepon_orang_ditemui');
        $note = $this->inputString($input, 'keterangan');

        $validActionTypes = ['Kunjungan', 'Telepon', 'Lainnya'];
        $validLocations = ['Rumah', 'Tempat Usaha', 'Kantor'];
        try {
            $actionStatement = $this->db->prepare(
                'SELECT kode_tindakan FROM collection_visit_action_catalog
                 WHERE kode_tindakan = :kode_tindakan AND is_active = 1 LIMIT 1'
            );
            $actionStatement->execute([':kode_tindakan' => $actionCode]);
            $catalogAction = $actionStatement->fetch(PDO::FETCH_ASSOC);
        } catch (Throwable $error) {
            error_log('Collection PH action validation failed: ' . $error->getMessage());
            sendResponse(500, 'Katalog tindakan kunjungan tidak tersedia.', null);
        }
        if (!$catalogAction) {
            sendResponse(422, 'Kode tindakan tidak valid.', null);
        }
        if (!in_array($actionType, $validActionTypes, true)) {
            sendResponse(422, 'Jenis tindakan tidak valid.', null);
        }
        if (!in_array($location, $validLocations, true)) {
            sendResponse(422, 'Lokasi tindakan tidak valid.', null);
        }
        if ($actionCode === 'RKS') {
            $personMet = 'Tidak Ada';
            $personName = '';
        } else {
            try {
                $validPerson = collectionVisitPersonIsActive($this->db, $personMet);
            } catch (Throwable $error) {
                error_log('Collection PH person validation failed: ' . $error->getMessage());
                sendResponse(500, 'Katalog orang ditemui tidak tersedia.', null);
            }
            if (!$validPerson) sendResponse(422, 'Orang yang ditemui tidak valid.', null);
        }
        if ($personMet !== 'Tidak Ada' && ($personName === '' || strlen($personName) > 150)) {
            sendResponse(422, 'Nama orang yang ditemui wajib diisi dan maksimal 150 karakter.', null);
        }
        if ($personPhone !== '') {
            $phoneDigits = preg_replace('/\D+/', '', $personPhone);
            if (strlen($personPhone) > 30 || !preg_match('/^\+?[0-9][0-9\s().-]{4,28}$/', $personPhone)
                || !is_string($phoneDigits) || strlen($phoneDigits) < 6 || strlen($phoneDigits) > 20) {
                sendResponse(422, 'Nomor telepon orang ditemui tidak valid.', null);
            }
        }
        if ($note === '' || strlen($note) > 65535) {
            sendResponse(422, 'Keterangan wajib diisi dan maksimal 65 KB.', null);
        }

        $closingDate = $this->inputString($input, 'closing_date');
        $actualDate = $this->inputString($input, 'actual_date');
        $promiseCodes = ['PTP', 'PET', 'PPK', 'LNS', 'RES'];
        $promiseAmount = null;
        $promiseDate = null;
        if (in_array($actionCode, $promiseCodes, true)) {
            $amountInput = $this->inputString($input, 'nominal_janji');
            $promiseDate = $this->inputString($input, 'tanggal_janji');
            if ($amountInput === '' || !is_numeric($amountInput) || (float) $amountInput < 0) {
                sendResponse(422, 'Nominal janji bayar wajib diisi dengan nilai nol atau lebih.', null);
            }
            if (!$this->isValidDate($promiseDate)) {
                sendResponse(422, 'Tanggal janji bayar wajib diisi dengan format YYYY-MM-DD.', null);
            }
            $promiseAmount = $amountInput;
        }

        $latitude = $this->inputString($input, 'latitude');
        $longitude = $this->inputString($input, 'longitude');
        if ($latitude === '' || $longitude === '') {
            sendResponse(422, 'Lokasi perangkat wajib diambil sebelum kunjungan disimpan.', null);
        }
        if (($latitude === '') !== ($longitude === '')) {
            sendResponse(422, 'Latitude dan longitude harus dikirim berpasangan.', null);
        }
        if ($latitude !== '' && (!is_numeric($latitude) || !is_numeric($longitude)
            || (float) $latitude < -90 || (float) $latitude > 90
            || (float) $longitude < -180 || (float) $longitude > 180)) {
            sendResponse(422, 'Koordinat lokasi tidak valid.', null);
        }

        [$accountScopeConditions, $accountScopeBindings] = $this->scopeConditions($scope, 'p');
        $accountConditions = ['p.id = :ph_account_id', 'p.is_current = 1', ...$accountScopeConditions];
        $accountBindings = [':ph_account_id' => $phAccountId, ...$accountScopeBindings];
        if ($assignedEmployeeId !== null) {
            $accountConditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic assigned_pic
                WHERE assigned_pic.kode_kantor = p.kode_kantor
                  AND assigned_pic.nomor_rekening = p.nomor_rekening
                  AND assigned_pic.employee_id = :create_assigned_employee_id
            )';
            $accountBindings[':create_assigned_employee_id'] = $assignedEmployeeId;
        }
        try {
            $accountStatement = $this->db->prepare(
                'SELECT p.id, p.nomor_rekening, p.nama_nasabah, p.kode_kantor,
                        p.created, p.saldo_hapus_buku
                 FROM collection_ph_unhandled p
                 WHERE ' . implode(' AND ', $accountConditions) . ' LIMIT 1'
            );
            $accountStatement->execute($accountBindings);
            $account = $accountStatement->fetch(PDO::FETCH_ASSOC);
            if (!$account) {
                sendResponse(404, 'Rekening PH tidak ditemukan pada cakupan akun ini.', null);
            }
            if ($submittedAccount !== '' && $submittedAccount !== (string) $account['nomor_rekening']) {
                sendResponse(422, 'Nomor rekening tidak cocok dengan data PH.', null);
            }

            if (!$this->isValidDate($closingDate)
                || $closingDate !== (string) $account['created']
                || !$this->isValidDate($actualDate)
                || $actualDate <= $closingDate) {
                sendResponse(422, 'Tanggal Closing dan Actual tidak cocok dengan data rekening PH.', null);
            }
            if ($account['saldo_hapus_buku'] === null) {
                sendResponse(503, 'Saldo PH setelah pembayaran belum tersedia untuk memverifikasi kelayakan kunjungan.', null);
            }

            $amountCallCache = $this->ensureAmountCallCache(
                $closingDate,
                $actualDate,
                [(string) $account['kode_kantor']],
                true
            );
            if (!$amountCallCache['ready'] || !empty($amountCallCache['stale'])) {
                sendResponse(503, 'Saldo PH setelah pembayaran belum dapat diverifikasi.', null);
            }

            $amountCallStatement = $this->db->prepare(
                'SELECT amount_call
                 FROM collection_ph_amount_call_cache_items
                 WHERE cache_key = :cache_key
                   AND kode_kantor = :kode_kantor
                   AND no_rekening = :no_rekening
                 LIMIT 1'
            );
            $amountCallStatement->execute([
                ':cache_key' => $amountCallCache['cache_key'],
                ':kode_kantor' => (string) $account['kode_kantor'],
                ':no_rekening' => (string) $account['nomor_rekening'],
            ]);
            $amountCallValue = $amountCallStatement->fetchColumn();
            $amountCallTotal = $amountCallValue === false ? 0.0 : (float) $amountCallValue;
            $endingBalance = (float) $account['saldo_hapus_buku'] - $amountCallTotal;
            if ($endingBalance <= 0.0) {
                sendResponse(422, 'Saldo PH rekening ini sudah lunas. Kunjungan tidak dapat dicatat.', [
                    'saldo_ph' => (string) max(0.0, $endingBalance),
                ]);
            }

            if ($promiseAmount !== null) {
                $maxPromiseAmount = $endingBalance;
                if ((float) $promiseAmount > $maxPromiseAmount) {
                    sendResponse(
                        422,
                        'Nominal janji bayar tidak boleh melebihi saldo PH setelah pembayaran.',
                        ['max_nominal_janji' => (string) $maxPromiseAmount]
                    );
                }
            }

            $employeeId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
            $employeeName = trim((string) ($actor['full_name'] ?? $actor['name'] ?? ''));
            if ($employeeId === '') {
                sendResponse(401, 'Identitas pegawai pada sesi tidak tersedia.', null);
            }
            if ($employeeName === '') {
                $employeeName = $employeeId;
            }

            $photoData = null;
            $photoMime = $this->inputString($input, 'foto_mime_type');
            $photoBase64 = $this->inputString($input, 'foto_base64');
            if ($photoBase64 === '' || $photoMime === '') {
                sendResponse(422, 'Foto kunjungan wajib dilampirkan sebelum kunjungan disimpan.', null);
            }
            if ($photoBase64 !== '' || $photoMime !== '') {
                if (!in_array($photoMime, ['image/webp', 'image/jpeg', 'image/png'], true)) {
                    sendResponse(422, 'Format foto kunjungan tidak didukung.', null);
                }
                $encoded = preg_replace('#^data:' . preg_quote($photoMime, '#') . ';base64,#i', '', $photoBase64);
                $decodedPhoto = is_string($encoded) ? base64_decode($encoded, true) : false;
                if ($decodedPhoto === false || $decodedPhoto === '' || strlen($decodedPhoto) >= 1024 * 1024) {
                    sendResponse(422, 'Foto tidak valid atau harus berukuran di bawah 1 MB.', null);
                }
                $image = function_exists('getimagesizefromstring') ? @getimagesizefromstring($decodedPhoto) : false;
                if (!is_array($image) || ($image['mime'] ?? '') !== $photoMime) {
                    sendResponse(422, 'Isi file foto tidak cocok dengan tipe yang dikirim.', null);
                }
                $photoData = $decodedPhoto;
            } else {
                $photoMime = '';
            }

            $insert = $this->db->prepare(
                'INSERT INTO collection_ph_visits
                    (ph_account_id, nomor_rekening, nama_nasabah, kode_kantor,
                     created_by_employee_id, created_by_name, kode_tindakan, jenis_tindakan,
                     lokasi_tindakan, orang_ditemui, nama_orang_ditemui, telepon_orang_ditemui, nominal_janji, tanggal_janji, keterangan,
                     latitude, longitude, foto_mime_type, foto_data)
                 VALUES
                    (:ph_account_id, :nomor_rekening, :nama_nasabah, :kode_kantor,
                     :employee_id, :employee_name, :kode_tindakan, :jenis_tindakan,
                     :lokasi_tindakan, :orang_ditemui, :nama_orang_ditemui, :telepon_orang_ditemui, :nominal_janji, :tanggal_janji, :keterangan,
                     :latitude, :longitude, :foto_mime_type, :foto_data)'
            );
            $insert->bindValue(':ph_account_id', (int) $account['id'], PDO::PARAM_INT);
            $insert->bindValue(':nomor_rekening', (string) $account['nomor_rekening'], PDO::PARAM_STR);
            $insert->bindValue(':nama_nasabah', (string) ($account['nama_nasabah'] ?? ''), PDO::PARAM_STR);
            $insert->bindValue(':kode_kantor', (string) ($account['kode_kantor'] ?? ''), PDO::PARAM_STR);
            $insert->bindValue(':employee_id', $employeeId, PDO::PARAM_STR);
            $insert->bindValue(':employee_name', $employeeName, PDO::PARAM_STR);
            $insert->bindValue(':kode_tindakan', $actionCode, PDO::PARAM_STR);
            $insert->bindValue(':jenis_tindakan', $actionType, PDO::PARAM_STR);
            $insert->bindValue(':lokasi_tindakan', $location, PDO::PARAM_STR);
            $insert->bindValue(':orang_ditemui', $personMet, PDO::PARAM_STR);
            $insert->bindValue(':nama_orang_ditemui', $personName === '' ? null : $personName, $personName === '' ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $insert->bindValue(':telepon_orang_ditemui', $personPhone === '' ? null : $personPhone, $personPhone === '' ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $insert->bindValue(':nominal_janji', $promiseAmount, $promiseAmount === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $insert->bindValue(':tanggal_janji', $promiseDate, $promiseDate === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $insert->bindValue(':keterangan', $note, PDO::PARAM_STR);
            $insert->bindValue(':latitude', $latitude === '' ? null : $latitude, $latitude === '' ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $insert->bindValue(':longitude', $longitude === '' ? null : $longitude, $longitude === '' ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $insert->bindValue(':foto_mime_type', $photoData === null ? null : $photoMime, $photoData === null ? PDO::PARAM_NULL : PDO::PARAM_STR);
            $insert->bindValue(':foto_data', $photoData, $photoData === null ? PDO::PARAM_NULL : PDO::PARAM_LOB);
            $insert->execute();

            $visitId = (int) $this->db->lastInsertId();
            visitinAuditLogWrite($actor, 'collection.ph_visit_created', 'collection_ph_visit', (string) $visitId, 'Kunjungan PH dicatat', [
                'visit_action' => $actionCode,
                'visit_type' => $actionType,
                'visit_location' => $location,
                'office_code' => (string) ($account['kode_kantor'] ?? ''),
            ]);
            $this->visitDetail($visitId, $scope, $assignedEmployeeId);
        } catch (Throwable $error) {
            error_log('Collection PH visit create failed: ' . $error->getMessage());
            sendResponse(500, 'Catatan kunjungan PH gagal disimpan.', null);
        }
    }

    public function streamVisitPhoto($visitId, array $scope, ?string $assignedEmployeeId = null): void
    {
        $id = $this->positiveInteger($visitId, 'ID kunjungan');
        [$scopeConditions, $bindings] = $this->scopeConditions($scope, 'v');
        $conditions = ['v.id = :visit_id', 'v.foto_data IS NOT NULL', ...$scopeConditions];
        $bindings[':visit_id'] = $id;
        if ($assignedEmployeeId !== null) {
            $conditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic assigned_pic
                WHERE assigned_pic.kode_kantor = v.kode_kantor
                  AND assigned_pic.nomor_rekening = v.nomor_rekening
                  AND assigned_pic.employee_id = :photo_assigned_employee_id
            )';
            $bindings[':photo_assigned_employee_id'] = $assignedEmployeeId;
            $conditions[] = 'v.created_by_employee_id = :photo_created_by_employee_id';
            $bindings[':photo_created_by_employee_id'] = trim($assignedEmployeeId);
        }
        try {
            $statement = $this->db->prepare(
                'SELECT v.foto_mime_type, v.foto_data
                 FROM collection_ph_visits v WHERE ' . implode(' AND ', $conditions) . ' LIMIT 1'
            );
            $statement->execute($bindings);
            $photo = $statement->fetch(PDO::FETCH_ASSOC);
            if (!$photo) {
                sendResponse(404, 'Foto kunjungan tidak ditemukan.', null);
            }

            $mime = in_array($photo['foto_mime_type'], ['image/jpeg', 'image/png', 'image/webp'], true)
                ? $photo['foto_mime_type']
                : 'application/octet-stream';
            header('Content-Type: ' . $mime);
            header('Content-Length: ' . strlen((string) $photo['foto_data']));
            header('Cache-Control: private, no-store');
            header('X-Content-Type-Options: nosniff');
            echo $photo['foto_data'];
            exit;
        } catch (Throwable $error) {
            error_log('Collection PH visit photo read failed: ' . $error->getMessage());
            sendResponse(500, 'Foto kunjungan gagal dimuat.', null);
        }
    }

    private function scopeConditions(array $scope, string $alias): array
    {
        if (!in_array($alias, ['v', 'p'], true)) {
            sendResponse(500, 'Query cakupan kunjungan tidak valid.', null);
        }

        if (($scope['type'] ?? '') === 'pusat') {
            return [[], []];
        }
        if (($scope['type'] ?? '') === 'cabang') {
            $code = trim((string) ($scope['kode_kantor'] ?? ''));
            if ($code === '') {
                sendResponse(403, 'Cakupan kantor akun tidak dapat ditentukan.', null);
            }
            return [[$alias . '.kode_kantor = :visit_scope_branch'], [':visit_scope_branch' => $code]];
        }
        if (($scope['type'] ?? '') === 'korwil') {
            $codes = array_values(array_unique(array_filter(array_map(
                static fn($code): string => trim((string) $code),
                is_array($scope['codes'] ?? null) ? $scope['codes'] : []
            ), static fn(string $code): bool => $code !== '')));
            if (!$codes) {
                sendResponse(403, 'Daftar kantor untuk wilayah akun belum tersedia.', null);
            }
            $placeholders = [];
            $bindings = [];
            foreach ($codes as $index => $code) {
                $parameter = ':visit_scope_kode_' . $index;
                $placeholders[] = $parameter;
                $bindings[$parameter] = $code;
            }
            return [[$alias . '.kode_kantor IN (' . implode(', ', $placeholders) . ')'], $bindings];
        }

        sendResponse(403, 'Cakupan akun tidak dapat ditentukan.', null);
    }

    private function accessibleKorwils(array $scope): array
    {
        $groups = collectionOfficeKorwilGroups();
        $type = (string) ($scope['type'] ?? '');

        if ($type === 'pusat') {
            return array_values(array_map(
                static fn(array $group): array => [
                    'key' => $group['key'],
                    'label' => $group['label'],
                    'start' => $group['start'],
                    'end' => $group['end'],
                ],
                $groups
            ));
        }

        if ($type === 'korwil') {
            $key = (string) ($scope['korwil'] ?? '');
            if ($key === '' && !empty($scope['codes'][0])) {
                $key = collectionOfficeKorwilByOfficeCode((string) $scope['codes'][0])['key'] ?? '';
            }
            $group = $key !== '' ? collectionOfficeKorwilGroup($key) : null;
            return $group === null ? [] : [[
                'key' => $group['key'],
                'label' => $group['label'],
                'start' => $group['start'],
                'end' => $group['end'],
            ]];
        }

        if ($type === 'cabang') {
            $group = collectionOfficeKorwilByOfficeCode((string) ($scope['kode_kantor'] ?? ''));
            return $group === null ? [] : [[
                'key' => $group['key'],
                'label' => $group['label'],
                'start' => $group['start'],
                'end' => $group['end'],
            ]];
        }

        return [];
    }

    private function loadRegionOptions(
        array $officeConditions,
        array $officeBindings,
        string $created,
        string $selectedKabupaten,
        string $selectedKecamatan,
        bool $includeUnscopedKecamatan = false,
        ?string $assignedEmployeeId = null
    ): array {
        $baseConditions = [...$officeConditions, 'p.is_current = 1', 'p.created = :ph_geo_created'];
        $baseBindings = $officeBindings + [':ph_geo_created' => $created];
        if ($assignedEmployeeId !== null) {
            $baseConditions[] = 'EXISTS (
                SELECT 1 FROM collection_ph_debtor_pic geo_pic
                WHERE geo_pic.kode_kantor = p.kode_kantor
                    AND geo_pic.nomor_rekening = p.nomor_rekening
                    AND geo_pic.employee_id = :ph_geo_assigned_employee
            )';
            $baseBindings[':ph_geo_assigned_employee'] = $assignedEmployeeId;
        }

        $kecamatanConditions = $baseConditions;
        $kecamatanBindings = $baseBindings;
        if ($selectedKabupaten !== '') {
            $kecamatanConditions[] = 'p.kabupaten_kota = :ph_geo_kecamatan_kabupaten';
            $kecamatanBindings[':ph_geo_kecamatan_kabupaten'] = $selectedKabupaten;
        }

        $desaConditions = $kecamatanConditions;
        $desaBindings = $kecamatanBindings;
        if ($selectedKecamatan !== '') {
            $desaConditions[] = 'p.kecamatan = :ph_geo_desa_kecamatan';
            $desaBindings[':ph_geo_desa_kecamatan'] = $selectedKecamatan;
        }

        return [
            'kabupaten_kota' => $this->distinctRegionValues('kabupaten_kota', $baseConditions, $baseBindings),
            'kecamatan' => $selectedKabupaten === '' && !$includeUnscopedKecamatan
                ? []
                : $this->distinctRegionValues('kecamatan', $kecamatanConditions, $kecamatanBindings),
            'desa' => ($selectedKabupaten === '' && !$includeUnscopedKecamatan) || $selectedKecamatan === ''
                ? []
                : $this->distinctRegionValues('desa', $desaConditions, $desaBindings),
        ];
    }

    private function distinctRegionValues(string $column, array $conditions, array $bindings): array
    {
        if (!in_array($column, ['kabupaten_kota', 'kecamatan', 'desa'], true)) {
            throw new InvalidArgumentException('Kolom wilayah PH tidak valid.');
        }

        $where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
        $statement = $this->db->prepare(
            'SELECT DISTINCT TRIM(p.' . $column . ') AS region_name
             FROM collection_ph_unhandled p' . $where .
            ' AND p.' . $column . ' IS NOT NULL AND TRIM(p.' . $column . ') <> \'\'
             ORDER BY region_name ASC'
        );
        $statement->execute($bindings);
        return array_values(array_map('strval', $statement->fetchAll(PDO::FETCH_COLUMN)));
    }

    private function sumLatestPhPromiseAmount(
        array $accountConditions,
        array $accountBindings,
        string $actualDate,
        string $promiseDateScope,
        ?array $promiseDueRange = null,
        ?array $promiseCreatedRange = null
    ): string {
        $promiseDueCondition = '';
        if ($promiseDueRange !== null || $promiseDateScope === 'current_month') {
            $promiseDueCondition = ' AND promise_visit.tanggal_janji >= :ph_total_promise_due_start
              AND promise_visit.tanggal_janji < :ph_total_promise_due_end';
        }
        $promiseCreatedCondition = $promiseCreatedRange !== null
            ? ' AND promise_visit.created_at >= :ph_total_promise_created_from
              AND promise_visit.created_at < :ph_total_promise_created_to'
            : ' AND promise_visit.created_at < :ph_total_promise_created_before';
        $statement = $this->db->prepare(
            'SELECT COALESCE(SUM(COALESCE((
                SELECT promise_visit.nominal_janji
                FROM collection_ph_visits promise_visit
                WHERE promise_visit.ph_account_id = p.id
                  AND promise_visit.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\')
                  AND promise_visit.tanggal_janji IS NOT NULL
                  ' . $promiseCreatedCondition . '
                  ' . $promiseDueCondition . '
                ORDER BY promise_visit.created_at DESC, promise_visit.id DESC
                LIMIT 1
            ), 0.00)), 0.00)
             FROM collection_ph_unhandled p
             WHERE ' . implode(' AND ', $accountConditions)
        );
        $bindings = $accountBindings;
        if ($promiseCreatedRange !== null) {
            $bindings[':ph_total_promise_created_from'] = $promiseCreatedRange[0];
            $bindings[':ph_total_promise_created_to'] = $promiseCreatedRange[1];
        } else {
            $bindings[':ph_total_promise_created_before'] = (new DateTimeImmutable($actualDate))
                ->modify('+1 day')->format('Y-m-d') . ' 00:00:00';
        }
        if ($promiseDueRange !== null) {
            $bindings[':ph_total_promise_due_start'] = $promiseDueRange[0];
            $bindings[':ph_total_promise_due_end'] = $promiseDueRange[1];
        } elseif ($promiseDateScope === 'current_month') {
            $month = new DateTimeImmutable($actualDate);
            $bindings[':ph_total_promise_due_start'] = $month->modify('first day of this month')->format('Y-m-d');
            $bindings[':ph_total_promise_due_end'] = $month->modify('first day of next month')->format('Y-m-d');
        }
        $statement->execute($bindings);
        return (string) ($statement->fetchColumn() ?? '0.00');
    }

    private function addDecimalAmounts(string $left, string $right): string
    {
        return number_format((float) $left + (float) $right, 2, '.', '');
    }

    private function resolveOfficeFilters(array $query, array $scope, string $alias, ?string $snapshotDate = null): array
    {
        $selectedOffice = $this->queryString($query, 'kode_kantor', 10);
        $requestedKorwil = $this->queryString($query, 'korwil', 40);
        $selectedKorwil = $requestedKorwil === '' || strtolower($requestedKorwil) === 'all'
            ? ''
            : collectionOfficeResolveKorwilKey($requestedKorwil);
        if ($requestedKorwil !== '' && strtolower($requestedKorwil) !== 'all' && $selectedKorwil === null) {
            sendResponse(422, 'Filter Korwil tidak valid.', null);
        }
        $selectedKorwil = $selectedKorwil ?? '';

        $offices = $this->accessibleOffices($scope, $snapshotDate);
        $officeCodes = array_column($offices, 'kode_kantor');
        if ($selectedOffice !== '' && !in_array($selectedOffice, $officeCodes, true)) {
            sendResponse(403, 'Kantor yang dipilih berada di luar cakupan akses akun.', null);
        }

        $korwils = $this->accessibleKorwils($scope);
        $availableKorwilKeys = array_column($korwils, 'key');
        if ($selectedKorwil !== '' && !in_array($selectedKorwil, $availableKorwilKeys, true)) {
            sendResponse(403, 'Korwil yang dipilih berada di luar cakupan akses akun.', null);
        }

        [$conditions, $bindings] = $this->scopeConditions($scope, $alias);
        if ($selectedKorwil !== '') {
            $group = collectionOfficeKorwilGroup($selectedKorwil);
            if ($group === null) {
                sendResponse(422, 'Filter Korwil tidak valid.', null);
            }
            if ($selectedOffice !== '' && !in_array($selectedOffice, $group['codes'], true)) {
                sendResponse(403, 'Kantor tidak termasuk dalam Korwil yang dipilih.', null);
            }

            $placeholders = [];
            foreach ($group['codes'] as $index => $code) {
                $parameter = ':filter_' . $alias . '_korwil_' . $index;
                $placeholders[] = $parameter;
                $bindings[$parameter] = $code;
            }
            $conditions[] = $alias . '.kode_kantor IN (' . implode(', ', $placeholders) . ')';
        }

        if ($selectedOffice !== '') {
            $parameter = ':filter_' . $alias . '_office';
            $conditions[] = $alias . '.kode_kantor = ' . $parameter;
            $bindings[$parameter] = $selectedOffice;
        }

        return [
            'selected_office' => $selectedOffice,
            'selected_korwil' => $selectedKorwil,
            'conditions' => $conditions,
            'bindings' => $bindings,
            'offices' => $offices,
            'korwils' => $korwils,
        ];
    }

    private function accessibleOffices(array $scope, ?string $snapshotDate = null): array
    {
        [$conditions, $bindings] = $this->scopeConditions($scope, 'p');
        $conditions[] = 'p.is_current = 1';
        if ($snapshotDate !== null) {
            $conditions[] = 'p.created = :accessible_office_snapshot_date';
            $bindings[':accessible_office_snapshot_date'] = $snapshotDate;
        }
        try {
            $statement = $this->db->prepare(
                'SELECT p.kode_kantor,
                        COALESCE(MIN(k.nama_kantor COLLATE utf8mb4_unicode_ci), CONCAT("Kantor ", p.kode_kantor)) AS nama_kantor
                 FROM collection_ph_unhandled p
                 LEFT JOIN kode_kantor k
                   ON CONVERT(k.kode_kantor USING utf8mb4) COLLATE utf8mb4_unicode_ci
                    = CONVERT(p.kode_kantor USING utf8mb4) COLLATE utf8mb4_unicode_ci
                 WHERE ' . implode(' AND ', $conditions) .
                ' GROUP BY p.kode_kantor ORDER BY p.kode_kantor ASC'
            );
            $statement->execute($bindings);
            return array_map(static function (array $row): array {
                $code = (string) ($row['kode_kantor'] ?? '');
                $group = collectionOfficeKorwilByOfficeCode($code);
                return [
                    'kode_kantor' => $code,
                    'nama_kantor' => (string) ($row['nama_kantor'] ?? ''),
                    'korwil' => $group['key'] ?? null,
                    'korwil_label' => $group['label'] ?? null,
                ];
            }, $statement->fetchAll(PDO::FETCH_ASSOC));
        } catch (Throwable $error) {
            error_log('Collection PH office filter options failed: ' . $error->getMessage());
            sendResponse(500, 'Pilihan kantor PH gagal dimuat.', null);
        }
    }

    private function mapVisit(array $row): array
    {
        return [
            'id' => (string) $row['id'],
            'phAccountId' => (int) $row['ph_account_id'],
            'account' => (string) $row['nomor_rekening'],
            'debtorName' => (string) ($row['nama_nasabah'] ?? ''),
            'branchCode' => (string) ($row['kode_kantor'] ?? ''),
            'branchName' => isset($row['nama_kantor']) ? (string) $row['nama_kantor'] : null,
            'isMapped' => array_key_exists('is_mapped', $row) ? (bool) $row['is_mapped'] : null,
            'address' => isset($row['alamat']) ? (string) $row['alamat'] : null,
            'village' => isset($row['desa']) ? (string) $row['desa'] : null,
            'district' => isset($row['kecamatan']) ? (string) $row['kecamatan'] : null,
            'regency' => isset($row['kabupaten_kota']) ? (string) $row['kabupaten_kota'] : null,
            'amountCall' => isset($row['amount_call']) && $row['amount_call'] !== '' ? (string) $row['amount_call'] : null,
            'lastPaymentDate' => isset($row['last_payment_date']) && $row['last_payment_date'] !== '' ? (string) $row['last_payment_date'] : null,
            'phBalance' => isset($row['saldo_ph']) && $row['saldo_ph'] !== '' ? (string) $row['saldo_ph'] : null,
            'employeeId' => (string) $row['created_by_employee_id'],
            'author' => (string) $row['created_by_name'],
            'actionCode' => (string) $row['kode_tindakan'],
            'actionStatus' => isset($row['action_status']) && in_array($row['action_status'], ['contacted', 'non_contacted'], true)
                ? (string) $row['action_status']
                : null,
            'actionType' => (string) $row['jenis_tindakan'],
            'location' => (string) $row['lokasi_tindakan'],
            'personMet' => (string) $row['orang_ditemui'],
            'personName' => isset($row['nama_orang_ditemui']) && trim((string) $row['nama_orang_ditemui']) !== '' ? (string) $row['nama_orang_ditemui'] : null,
            'personPhone' => isset($row['telepon_orang_ditemui']) && trim((string) $row['telepon_orang_ditemui']) !== '' ? (string) $row['telepon_orang_ditemui'] : null,
            'note' => (string) $row['keterangan'],
            'promiseAmount' => $row['nominal_janji'] === null ? null : (string) $row['nominal_janji'],
            'promiseDate' => $row['tanggal_janji'] === null ? null : (string) $row['tanggal_janji'],
            'latitude' => $row['latitude'] === null ? null : (float) $row['latitude'],
            'longitude' => $row['longitude'] === null ? null : (float) $row['longitude'],
            'hasPhoto' => (bool) ($row['has_photo'] ?? false),
            'createdAt' => (string) $row['created_at'],
        ];
    }

    private function mapPhDebtor(array $row): array
    {
        $savingsAccounts = trim((string) ($row['rekening_tabungan_csv'] ?? ''));
        unset($row['rekening_tabungan_csv']);
        $row['id'] = (int) ($row['id'] ?? 0);
        $row['visit_frequency'] = (int) ($row['visit_frequency'] ?? 0);
        $row['rekening_tabungan'] = $savingsAccounts === '' ? [] : explode('|', $savingsAccounts);
        $row['last_promise_code'] = isset($row['last_promise_code']) && $row['last_promise_code'] !== ''
            ? (string) $row['last_promise_code']
            : null;
        $row['last_promise_at'] = isset($row['last_promise_at']) && $row['last_promise_at'] !== ''
            ? (string) $row['last_promise_at']
            : null;
        $row['last_promise_amount'] = isset($row['last_promise_amount']) && $row['last_promise_amount'] !== ''
            ? (string) $row['last_promise_amount']
            : null;
        $row['last_visit_note'] = isset($row['last_visit_note']) && trim((string) $row['last_visit_note']) !== ''
            ? trim((string) $row['last_visit_note'])
            : null;
        $row['amount_call'] = isset($row['amount_call']) && $row['amount_call'] !== ''
            ? (string) $row['amount_call']
            : null;
        $row['saldo_ph'] = isset($row['saldo_ph']) && $row['saldo_ph'] !== ''
            ? (string) $row['saldo_ph']
            : null;
        $row['payment_status'] = $row['amount_call'] === null
            ? 'unknown'
            : ((float) $row['amount_call'] > 0 ? 'paid' : 'unpaid');
        $row['pic_employee_id'] = isset($row['pic_employee_id']) && $row['pic_employee_id'] !== ''
            ? (string) $row['pic_employee_id']
            : null;
        $row['pic_employee_name'] = isset($row['pic_employee_name']) && $row['pic_employee_name'] !== ''
            ? (string) $row['pic_employee_name']
            : null;
        $row['pic_employee_job_position'] = isset($row['pic_employee_job_position']) && $row['pic_employee_job_position'] !== ''
            ? (string) $row['pic_employee_job_position']
            : null;
        if (array_key_exists('team_type', $row)) {
            $row['team_type'] = $row['team_type'] === 'dpk' ? 'dpk' : 'task_force';
        }
        $row['last_visit_status'] = isset($row['last_visit_status']) && $row['last_visit_status'] !== ''
            ? (string) $row['last_visit_status']
            : null;
        $row['last_visit_code'] = isset($row['last_visit_code']) && $row['last_visit_code'] !== ''
            ? (string) $row['last_visit_code']
            : null;
        $row['last_visit_at'] = isset($row['last_visit_at']) && $row['last_visit_at'] !== ''
            ? (string) $row['last_visit_at']
            : null;
        $lastPaymentDate = trim((string) ($row['last_payment_date'] ?? ''));
        $lastPaymentAmount = $row['last_payment_amount'] ?? null;
        $row['last_payment'] = $lastPaymentDate !== '' && $lastPaymentAmount !== null
            ? [
                'transaction_date' => $lastPaymentDate,
                'amount' => (string) $lastPaymentAmount,
            ]
            : null;
        unset($row['last_payment_date'], $row['last_payment_amount']);
        return $row;
    }

    /**
     * Load a bulk Amount Call response once for a set of offices and dates, then reuse it
     * for search, pagination, and local joins until the configured cache expires.
     *
     * @return array{cache_key:string,ready:bool,stale:bool,error:?string}
     */
    private function ensureAmountCallCache(
        string $closingDate,
        string $actualDate,
        array $officeCodes,
        bool $allowFreshSuperset = false,
        bool $skipRemoteRefresh = false
    ): array
    {
        $officeCodes = array_values(array_unique(array_filter(array_map(
            static fn($code): string => trim((string) $code),
            $officeCodes
        ), static fn(string $code): bool => $code !== '')));
        sort($officeCodes, SORT_STRING);

        $cacheKey = hash('sha256', json_encode([
            'closing_date' => $closingDate,
            'actual_date' => $actualDate,
            'kode_kantor' => $officeCodes,
        ], JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));

        if ($officeCodes === []) {
            return ['cache_key' => $cacheKey, 'ready' => true, 'stale' => false, 'error' => null];
        }

        $cachedSet = null;
        try {
            $cacheQuery = $this->db->prepare(
                'SELECT fetched_at FROM collection_ph_amount_call_cache_sets WHERE cache_key = :cache_key LIMIT 1'
            );
            $cacheQuery->execute([':cache_key' => $cacheKey]);
            $cachedSet = $cacheQuery->fetch(PDO::FETCH_ASSOC) ?: null;
        } catch (Throwable $error) {
            error_log('Collection PH Amount Call cache lookup failed: ' . $error->getMessage());
            return ['cache_key' => $cacheKey, 'ready' => false, 'stale' => false, 'error' => 'Cache Amount Call belum siap.'];
        }

        $fetchedAt = (string) ($cachedSet['fetched_at'] ?? '');
        $ttl = max(0, (int) env('COLLECTION_PH_AMOUNT_CALL_CACHE_TTL_SECONDS', 300));
        $isFresh = $fetchedAt !== '' && $ttl > 0
            && (time() - (strtotime($fetchedAt) ?: 0)) < $ttl;
        if ($isFresh) {
            return ['cache_key' => $cacheKey, 'ready' => true, 'stale' => false, 'error' => null];
        }

        if ($allowFreshSuperset && $ttl > 0) {
            try {
                $coveringSets = $this->db->prepare(
                    'SELECT cache_key, kode_kantor_json, fetched_at
                     FROM collection_ph_amount_call_cache_sets
                     WHERE closing_date = :cover_closing_date AND actual_date = :cover_actual_date
                     ORDER BY fetched_at DESC LIMIT 50'
                );
                $coveringSets->execute([
                    ':cover_closing_date' => $closingDate,
                    ':cover_actual_date' => $actualDate,
                ]);
                foreach ($coveringSets->fetchAll(PDO::FETCH_ASSOC) as $coveringSet) {
                    $coverFetchedAt = strtotime((string) ($coveringSet['fetched_at'] ?? '')) ?: 0;
                    if ($coverFetchedAt === 0 || (time() - $coverFetchedAt) >= $ttl) continue;
                    $coverOfficeCodes = json_decode((string) ($coveringSet['kode_kantor_json'] ?? ''), true);
                    if (!is_array($coverOfficeCodes)) continue;
                    $coverOfficeCodes = array_map('strval', $coverOfficeCodes);
                    if (array_diff($officeCodes, $coverOfficeCodes) !== []) continue;
                    return [
                        'cache_key' => (string) $coveringSet['cache_key'],
                        'ready' => true,
                        'stale' => false,
                        'error' => null,
                    ];
                }
            } catch (Throwable $error) {
                error_log('Collection PH covering Amount Call cache lookup failed: ' . $error->getMessage());
            }
        }

        if ($skipRemoteRefresh) {
            return [
                'cache_key' => $cacheKey,
                'ready' => $cachedSet !== null,
                'stale' => $cachedSet !== null,
                'error' => 'Data Amount Call sedang diperbarui.',
            ];
        }

        try {
            $baseUrl = rtrim((string) env('SSO_API_BASE', ''), '/');
            $appCode = trim((string) env('SSO_APP_CODE', ''));
            $appToken = trim((string) env('SSO_APP_TOKEN', ''));
            if ($baseUrl === '' || $appCode === '' || $appToken === '') {
                throw new RuntimeException('Konfigurasi Amount Call server-side belum lengkap.');
            }

            $response = httpRequest(
                'POST',
                $baseUrl . '/amount-call-ph/',
                [
                    'closing_date' => $closingDate,
                    'actual_date' => $actualDate,
                    'kode_kantor' => $officeCodes,
                ],
                ['App: ' . $appCode, 'X-App-Token: ' . $appToken]
            );
            $body = $response['body'] ?? [];
            if ((int) ($response['status'] ?? 0) !== 200
                || (int) ($body['status'] ?? 0) !== 200
                || !is_array($body['data']['items'] ?? null)) {
                throw new RuntimeException('Endpoint Amount Call mengembalikan respons yang tidak sesuai.');
            }

            $items = [];
            foreach ($body['data']['items'] as $item) {
                if (!is_array($item)
                    || !is_string($item['kode_kantor'] ?? null)
                    || !is_string($item['no_rekening'] ?? null)
                    || trim($item['kode_kantor']) === ''
                    || trim($item['no_rekening']) === '') {
                    throw new RuntimeException('Identitas rekening pada respons Amount Call tidak valid.');
                }

                $officeCode = trim($item['kode_kantor']);
                $accountNumber = trim($item['no_rekening']);
                if (!in_array($officeCode, $officeCodes, true)) {
                    continue;
                }
                if (!is_scalar($item['amount_call'] ?? null) || !is_numeric((string) $item['amount_call'])) {
                    throw new RuntimeException('Nominal Amount Call pada respons tidak valid.');
                }

                $lastPaymentDate = null;
                $lastPaymentAmount = null;
                if (isset($item['last_payment']) && $item['last_payment'] !== null) {
                    $lastPayment = $item['last_payment'];
                    if (!is_array($lastPayment)
                        || !is_string($lastPayment['tanggal_transaksi'] ?? null)
                        || !$this->isValidDate($lastPayment['tanggal_transaksi'])
                        || !is_scalar($lastPayment['total'] ?? null)
                        || !is_numeric((string) $lastPayment['total'])) {
                        throw new RuntimeException('Pembayaran terakhir pada respons Amount Call tidak valid.');
                    }
                    $lastPaymentDate = $lastPayment['tanggal_transaksi'];
                    $lastPaymentAmount = (string) $lastPayment['total'];
                }

                $items[] = [
                    $cacheKey,
                    $officeCode,
                    $accountNumber,
                    (string) $item['amount_call'],
                    $lastPaymentDate,
                    $lastPaymentAmount,
                ];
            }

            $this->db->beginTransaction();
            $saveSet = $this->db->prepare(
                'INSERT INTO collection_ph_amount_call_cache_sets
                    (cache_key, closing_date, actual_date, kode_kantor_json, fetched_at)
                 VALUES (:cache_key, :closing_date, :actual_date, :kode_kantor_json, CURRENT_TIMESTAMP)
                 ON DUPLICATE KEY UPDATE
                    closing_date = VALUES(closing_date), actual_date = VALUES(actual_date),
                    kode_kantor_json = VALUES(kode_kantor_json), fetched_at = CURRENT_TIMESTAMP'
            );
            $saveSet->execute([
                ':cache_key' => $cacheKey,
                ':closing_date' => $closingDate,
                ':actual_date' => $actualDate,
                ':kode_kantor_json' => json_encode($officeCodes, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
            ]);

            $delete = $this->db->prepare('DELETE FROM collection_ph_amount_call_cache_items WHERE cache_key = :cache_key');
            $delete->execute([':cache_key' => $cacheKey]);
            foreach (array_chunk($items, 500) as $chunk) {
                $values = [];
                $bindings = [];
                foreach ($chunk as $index => $item) {
                    $parameters = [];
                    foreach ($item as $columnIndex => $value) {
                        $name = ':v_' . $index . '_' . $columnIndex;
                        $parameters[] = $name;
                        $bindings[$name] = $value;
                    }
                    $values[] = '(' . implode(', ', $parameters) . ')';
                }
                $insert = $this->db->prepare(
                    'INSERT INTO collection_ph_amount_call_cache_items
                        (cache_key, kode_kantor, no_rekening, amount_call, last_payment_date, last_payment_amount)
                     VALUES ' . implode(', ', $values)
                );
                $insert->execute($bindings);
            }
            $this->db->commit();

            return ['cache_key' => $cacheKey, 'ready' => true, 'stale' => false, 'error' => null];
        } catch (Throwable $error) {
            if ($this->db->inTransaction()) {
                $this->db->rollBack();
            }
            error_log('Collection PH Amount Call refresh failed: ' . $error->getMessage());
            return [
                'cache_key' => $cacheKey,
                'ready' => $cachedSet !== null,
                'stale' => $cachedSet !== null,
                'error' => 'Data Amount Call belum dapat diperbarui.',
            ];
        }
    }

    private function queryString(array $query, string $key, int $maxLength): string
    {
        $value = $query[$key] ?? '';
        if (!is_string($value)) {
            sendResponse(422, 'Parameter ' . $key . ' tidak valid.', null);
        }
        $value = trim($value);
        $length = function_exists('mb_strlen') ? mb_strlen($value, 'UTF-8') : strlen($value);
        if ($length > $maxLength) {
            sendResponse(422, 'Parameter ' . $key . ' terlalu panjang.', null);
        }
        return $value;
    }

    private function inputString(array $input, string $key): string
    {
        $value = $input[$key] ?? '';
        if (!is_string($value) && !is_numeric($value)) {
            return '';
        }
        return trim((string) $value);
    }

    private function isValidDate(string $value): bool
    {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            return false;
        }
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        return $date !== false && $date->format('Y-m-d') === $value;
    }

    private function positiveInteger($value, string $label): int
    {
        if (!is_scalar($value) || !preg_match('/^[1-9][0-9]*$/', (string) $value)) {
            sendResponse(422, $label . ' tidak valid.', null);
        }

        $integer = filter_var((string) $value, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($integer === false) {
            sendResponse(422, $label . ' tidak valid.', null);
        }

        return (int) $integer;
    }

    private static function normalizeText(string $value): string
    {
        $value = trim($value);
        return function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
    }
}

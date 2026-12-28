<?php
declare(strict_types=1);
require_once __DIR__ . '/../helpers/collection_office_filter.php';
require_once __DIR__ . '/../helpers/collection_visit_person_catalog.php';

class CollectionCreditVisitController
{
    private PDO $db;
    private PDO $visitinDb;
    private array $authorNameCache = [];

    public function __construct()
    {
        // The existing AO Kredit controller owns creation and migration of this table.
        new AoCreditPortfolioController();
        $this->db = Database::getDpk();
        $this->visitinDb = Database::getVisitin();
    }

    public function list(array $query, array $actor, array $scope, string $token, array $allowedSegments): void
    {
        $lightweightInput = $query['lightweight'] ?? '';
        if (!is_string($lightweightInput) || !in_array($lightweightInput, ['', '0', '1'], true)) {
            sendResponse(400, 'Parameter lightweight tidak valid.', null);
        }
        $lightweight = $lightweightInput === '1';
        $allowedSegments = array_values(array_intersect(['SC', 'FE', 'BE'], array_map('strtoupper', $allowedSegments)));
        if (!$allowedSegments) sendResponse(403, 'Akun ini tidak memiliki akses ke segment Collection Kredit.', null);
        $segmentFilter = strtoupper(trim((string) ($query['segment'] ?? '')));
        if ($segmentFilter !== '' && !in_array($segmentFilter, $allowedSegments, true)) {
            sendResponse(403, 'Akun ini tidak memiliki akses ke segment ' . $segmentFilter . '.', null);
        }

        $where = [];
        $bindings = [];
        $this->applyScope($where, $bindings, $actor, $scope);
        $officeFilters = $this->availableOfficeFilters($scope);

        $defaultActualDate = $this->todayWib();
        $defaultClosingDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->modify('last day of previous month')->format('Y-m-d');
        $closingDate = $this->dateValue($query, 'closing_date', $defaultClosingDate);
        $actualDate = $this->dateValue($query, 'actual_date', $defaultActualDate);
        $this->validateClosingDate($closingDate);
        if ($actualDate < $closingDate) sendResponse(400, 'Tanggal actual tidak boleh sebelum tanggal closing.', null);
        $dateAllInput = trim((string) ($query['date_all'] ?? ''));
        if (!in_array($dateAllInput, ['', '0', '1'], true)) sendResponse(400, 'Parameter rentang tanggal tidak valid.', null);
        $dateAll = $dateAllInput === '1';
        if (!$dateAll) {
            $createdFrom = trim((string) ($query['created_from'] ?? ''));
            $createdTo = trim((string) ($query['created_to'] ?? ''));
            if ($createdFrom !== '' || $createdTo !== '') {
                if ($createdFrom === '' || $createdTo === '') sendResponse(400, 'Rentang tanggal kunjungan harus diisi lengkap.', null);
                $createdFrom = $this->dateValue(['created_from' => $createdFrom], 'created_from', '');
                $createdTo = $this->dateValue(['created_to' => $createdTo], 'created_to', '');
                if ($createdTo < $createdFrom) sendResponse(400, 'Tanggal akhir kunjungan tidak boleh sebelum tanggal awal.', null);
            } else {
                $createdFrom = (new DateTimeImmutable($closingDate, new DateTimeZone('Asia/Jakarta')))->modify('+1 day')->format('Y-m-d');
                $createdTo = $actualDate;
            }
            $where[] = 'a.created_at >= :visit_created_start';
            $where[] = 'a.created_at < DATE_ADD(:visit_created_end, INTERVAL 1 DAY)';
            $bindings[':visit_created_start'] = $createdFrom;
            $bindings[':visit_created_end'] = $createdTo;
        }

        $segmentPlaceholders = [];
        foreach ($allowedSegments as $index => $allowedSegment) {
            $placeholder = ':visit_allowed_segment_' . $index;
            $segmentPlaceholders[] = $placeholder;
            $bindings[$placeholder] = $allowedSegment;
        }
        $where[] = '(a.segment IN (' . implode(', ', $segmentPlaceholders) . ') OR a.segment IS NULL)';
        if ($segmentFilter !== '') {
            $where[] = '(a.segment = :visit_filter_segment OR a.segment IS NULL)';
            $bindings[':visit_filter_segment'] = $segmentFilter;
        }

        $columnFilters = [
            'visit_date' => ['a.created_at', 'date'],
            'debtor' => ['a.nama_nasabah', 'text'],
            'account' => ['a.no_rekening', 'text'],
            'action_type_filter' => ['a.jenis_tindakan', 'exact'],
            'location' => ['a.lokasi_tindakan', 'text'],
            'promise_amount' => ["(SELECT promise.nominal_janji FROM ao_credit_portfolio_activities promise
                WHERE promise.no_rekening = a.no_rekening AND promise.kode_kantor = a.kode_kantor
                  AND promise.kode_tindakan IN ('PTP', 'PET', 'PPK', 'LNS', 'RES') AND promise.tanggal_janji IS NOT NULL
                ORDER BY promise.created_at DESC, promise.id DESC LIMIT 1)", 'text'],
            'amount_collect' => ['a.total_transaksi_kredit', 'text'],
            'baki_debet' => ['a.nominal_actual', 'text'],
            'branch' => ['CONCAT(COALESCE(a.kode_kantor, \'\'), \' \, COALESCE(a.nama_kantor, \'\'))', 'text'],
            'ao' => ['a.kode_ao', 'text'],
            'author' => ['CONCAT(COALESCE(a.created_by, \'\'), \' \, COALESCE(a.created_by_name, \'\'))', 'text'],
        ];
        foreach ($columnFilters as $filterKey => [$expression, $filterType]) {
            $value = trim((string) ($query[$filterKey] ?? ''));
            if ($value === '') continue;
                $parameter = ':visit_column_' . $filterKey;
            if ($filterType === 'date') {
                $value = $this->dateValue([$filterKey => $value], $filterKey, '');
                    $startParameter = $parameter . '_start';
                    $endParameter = $parameter . '_end';
                    $where[] = $expression . ' >= ' . $startParameter . ' AND ' . $expression . ' < DATE_ADD(' . $endParameter . ', INTERVAL 1 DAY)';
                    $bindings[$startParameter] = $value;
                    $bindings[$endParameter] = $value;
            } else {
                if (strlen($value) > 100) sendResponse(400, 'Nilai filter kolom terlalu panjang.', null);
                $where[] = $filterType === 'exact' ? $expression . ' = ' . $parameter : $expression . ' LIKE ' . $parameter;
                $bindings[$parameter] = $filterType === 'exact' ? strtoupper($value) : '%' . $value . '%';
            }
        }

        $search = trim((string) ($query['q'] ?? ''));
        if (strlen($search) > 100) sendResponse(400, 'Pencarian maksimal 100 karakter.', null);
        if ($search !== '') {
            $where[] = '(a.no_rekening LIKE :visit_search_account OR a.nama_nasabah LIKE :visit_search_name OR a.alamat LIKE :visit_search_address OR a.kode_kantor LIKE :visit_search_office OR a.kode_ao LIKE :visit_search_ao OR a.created_by LIKE :visit_search_author OR a.created_by_name LIKE :visit_search_author_name OR a.kode_tindakan LIKE :visit_search_action OR a.keterangan LIKE :visit_search_note)';
            foreach (['account', 'name', 'address', 'office', 'ao', 'author', 'author_name', 'action', 'note'] as $key) {
                $bindings[':visit_search_' . $key] = '%' . $search . '%';
            }
        }

        $actionType = strtoupper(trim((string) ($query['jenis_tindakan'] ?? '')));
        if (strlen($actionType) > 20) sendResponse(400, 'Jenis tindakan tidak valid.', null);
        if ($actionType !== '') {
            $where[] = 'a.jenis_tindakan = :visit_action_type';
            $bindings[':visit_action_type'] = $actionType;
        }

        $actionCode = strtoupper(trim((string) ($query['kode_tindakan'] ?? '')));
        if ($actionCode !== '' && (!preg_match('/^[A-Z0-9_-]{1,10}$/', $actionCode))) {
            sendResponse(400, 'Kode hasil kunjungan tidak valid.', null);
        }
        if ($actionCode !== '') {
            $where[] = 'a.kode_tindakan = :visit_filter_action_code';
            $bindings[':visit_filter_action_code'] = $actionCode;
        }

        $office = trim((string) ($query['kode_kantor'] ?? ''));
        if (strtolower($office) === 'all') $office = '';
        if ($office !== '') {
            if (!preg_match('/^[0-9]{1,10}$/', $office)) sendResponse(400, 'Kode kantor tidak valid.', null);
            $allowed = $this->scopeOfficeCodes($scope);
            if ($allowed !== null && !in_array($office, $allowed, true)) {
                sendResponse(403, 'Kantor yang dipilih berada di luar cakupan akses akun.', null);
            }
            $where[] = 'a.kode_kantor = :visit_filter_office';
            $bindings[':visit_filter_office'] = $office;
        }

        $requestedKorwil = trim((string) ($query['korwil'] ?? ''));
        $selectedKorwil = '';
        if ($requestedKorwil !== '' && strtolower($requestedKorwil) !== 'all') {
            $selectedKorwil = collectionOfficeResolveKorwilKey($requestedKorwil) ?? '';
            if ($selectedKorwil === '') sendResponse(400, 'Filter Korwil tidak valid.', null);
        }
        if ($selectedKorwil !== '') {
            $group = collectionOfficeKorwilGroup($selectedKorwil);
            if ($group === null) sendResponse(400, 'Filter Korwil tidak valid.', null);
            $allowed = $this->scopeOfficeCodes($scope);
            if ($allowed !== null && !array_intersect($group['codes'], $allowed)) {
                sendResponse(403, 'Korwil yang dipilih berada di luar cakupan akses akun.', null);
            }
            if ($office !== '' && !in_array(str_pad($office, 3, '0', STR_PAD_LEFT), $group['codes'], true)) {
                sendResponse(403, 'Kantor yang dipilih tidak termasuk Korwil tersebut.', null);
            }
            $placeholders = [];
            foreach ($group['codes'] as $index => $code) {
                $placeholder = ':visit_filter_korwil_' . $index;
                $placeholders[] = $placeholder;
                $bindings[$placeholder] = $code;
            }
            $where[] = 'LPAD(a.kode_kantor, 3, \'0\') IN (' . implode(', ', $placeholders) . ')';
        }

        $sortBy = trim((string) ($query['sort_by'] ?? ''));
        $sortExpressions = [
            'visitDate' => 'a.created_at', 'debtor' => 'a.nama_nasabah', 'account' => 'a.no_rekening',
            'segment' => 'a.segment', 'actionCode' => 'a.kode_tindakan', 'location' => 'a.lokasi_tindakan',
            'promiseAmount' => 'a.nominal_janji', 'amountCall' => 'a.total_transaksi_kredit',
            'phBalance' => 'a.nominal_actual', 'amountCollect' => 'a.total_transaksi_kredit',
            'bakiDebet' => 'a.nominal_actual', 'branch' => 'a.nama_kantor', 'ao' => 'a.kode_ao', 'author' => 'a.created_by_name',
        ];
        if ($sortBy !== '' && !isset($sortExpressions[$sortBy])) sendResponse(400, 'Kolom urutan tidak valid.', null);
        $sortDirection = strtolower(trim((string) ($query['sort_dir'] ?? 'desc')));
        if (!in_array($sortDirection, ['asc', 'desc'], true)) sendResponse(400, 'Arah urutan tidak valid.', null);
        $orderBy = $sortBy !== '' ? $sortExpressions[$sortBy] . ' ' . strtoupper($sortDirection) . ', a.id DESC' : 'a.created_at DESC, a.id DESC';

        $page = $this->positiveInteger($query['page'] ?? 1, 'Halaman', 2147483647);
        $perPage = $this->positiveInteger($query['per_page'] ?? 25, 'Jumlah baris', 100);
        if (!in_array($perPage, [25, 50, 100], true)) sendResponse(400, 'Jumlah baris harus 25, 50, atau 100.', null);
        $offset = ($page - 1) * $perPage;
        $whereSql = $where ? ' WHERE ' . implode(' AND ', $where) : '';

        try {
            $summary = $this->db->prepare('SELECT COUNT(*) AS visit_count, COUNT(DISTINCT a.no_rekening) AS debtor_count, COUNT(DISTINCT NULLIF(a.created_by, \'\')) AS employee_count FROM ao_credit_portfolio_activities a' . $whereSql);
            $summary->execute($bindings);
            $summaryRow = $summary->fetch(PDO::FETCH_ASSOC) ?: [];
            $total = (int) ($summaryRow['visit_count'] ?? 0);

            $latestPromiseSelect = $lightweight
                ? 'NULL AS latest_promise_amount, NULL AS latest_promise_date'
                : '(SELECT p.nominal_janji FROM ao_credit_portfolio_activities p
                     WHERE p.no_rekening = a.no_rekening AND p.kode_kantor = a.kode_kantor
                       AND p.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\') AND p.tanggal_janji IS NOT NULL
                     ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_promise_amount,
                    (SELECT p.tanggal_janji FROM ao_credit_portfolio_activities p
                     WHERE p.no_rekening = a.no_rekening AND p.kode_kantor = a.kode_kantor
                       AND p.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\') AND p.tanggal_janji IS NOT NULL
                     ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_promise_date';

            $statement = $this->db->prepare('SELECT a.id, a.no_rekening, a.kode_kantor, a.kode_ao, a.ao_employee_id, a.jenis_tindakan, a.kode_tindakan, a.lokasi_tindakan, a.orang_ditemui, a.nominal_janji, a.tanggal_janji, a.keterangan, a.geo_address, a.foto_path, a.created_by, a.created_by_name, a.created_at,
                    a.nama_nasabah, a.alamat, a.nama_kantor, a.segment, a.closing_date, a.actual_date, a.nominal_actual, a.total_transaksi_kredit,
                    ' . $latestPromiseSelect . '
                FROM ao_credit_portfolio_activities a' . $whereSql . ' ORDER BY ' . $orderBy . ' LIMIT :visit_limit OFFSET :visit_offset');
            foreach ($bindings as $key => $value) $statement->bindValue($key, $value);
            $statement->bindValue(':visit_limit', $perPage, PDO::PARAM_INT);
            $statement->bindValue(':visit_offset', $offset, PDO::PARAM_INT);
            $statement->execute();
            $rows = $statement->fetchAll(PDO::FETCH_ASSOC);
        } catch (PDOException $error) {
            error_log('Credit visit recap failed: ' . $error->getMessage());
            sendResponse(503, 'Data kunjungan kredit belum tersedia.', null);
        }

        if (!$lightweight) $this->hydrateAuthorNames($rows, $actor);
        $segmentController = new CollectionSegmentController();
        $accountLookups = [];
        $items = [];
        foreach ($rows as $row) {
            if ($lightweight) {
                $items[] = $this->mapVisit($row);
                continue;
            }
            $storedSegment = strtoupper(trim((string) ($row['segment'] ?? '')));
            $lookupSegments = $storedSegment !== '' ? [$storedSegment] : ($segmentFilter !== '' ? [$segmentFilter] : $allowedSegments);
            $snapshotMatches = ($row['closing_date'] ?? null) === $closingDate && ($row['actual_date'] ?? null) === $actualDate;
            $needsLookup = $storedSegment === '' || empty($row['nama_nasabah']) || !$snapshotMatches;
            if ($needsLookup) {
                $lookupKey = implode('|', [$lookupSegments[0] ?? '', $row['kode_kantor'], $row['no_rekening'], $closingDate, $actualDate]);
                if (!array_key_exists($lookupKey, $accountLookups)) {
                    $accountLookups[$lookupKey] = $segmentController->lookupVisitAccountForRecap(
                        $lookupSegments,
                        (string) $row['kode_kantor'],
                        (string) $row['no_rekening'],
                        $closingDate,
                        $actualDate,
                        $token
                    );
                }
                $account = $accountLookups[$lookupKey];
                if ($account !== null) {
                    $row['segment'] = $account['segment'];
                    foreach (['nama_nasabah', 'alamat', 'nama_kantor', 'kode_ao'] as $field) {
                        if (!empty($account[$field])) $row[$field] = $account[$field];
                    }
                    $row['nominal_actual'] = $account['nominal_actual'] ?? null;
                    $row['total_transaksi_kredit'] = $account['total_transaksi_kredit'] ?? null;
                    $row['closing_date'] = $closingDate;
                    $row['actual_date'] = $actualDate;
                    $this->saveAccountSnapshot((int) $row['id'], $account, $closingDate, $actualDate);
                } elseif ($storedSegment === '' && (count($allowedSegments) < 3 || $segmentFilter !== '')) {
                    // A legacy row with no segment must not leak into a line the
                    // current user cannot verify or the selected filter excludes.
                    continue;
                }
            }
            if ($segmentFilter !== '' && ($row['segment'] ?? '') !== $segmentFilter) continue;
            $items[] = $this->mapVisit($row);
        }

        sendResponse(200, 'Rekap kunjungan kredit berhasil dimuat.', [
            'items' => $items,
            'summary' => [
                'visit_count' => (int) ($summaryRow['visit_count'] ?? 0),
                'debtor_count' => (int) ($summaryRow['debtor_count'] ?? 0),
                'employee_count' => (int) ($summaryRow['employee_count'] ?? 0),
            ],
            'scope' => [
                'type' => (string) ($scope['type'] ?? ''),
                'label' => (string) ($scope['label'] ?? 'Cakupan akun'),
                'office_codes' => $scope['type'] === 'cabang' ? [(string) $scope['kode_kantor']] : ($scope['codes'] ?? []),
            ],
            'offices' => $officeFilters['offices'],
            'korwils' => $officeFilters['korwils'],
            'allowed_segments' => $allowedSegments,
            'filters' => [
                'kode_kantor' => $office,
                'korwil' => $selectedKorwil ?? '',
                'jenis_tindakan' => $actionType,
                'kode_tindakan' => $actionCode,
                'segment' => $segmentFilter,
                'closing_date' => $closingDate,
                'actual_date' => $actualDate,
                'created_from' => $dateAll ? '' : ($createdFrom ?? ''),
                'created_to' => $dateAll ? '' : ($createdTo ?? ''),
                'date_all' => $dateAll,
                'sort_by' => $sortBy,
                'sort_dir' => $sortDirection,
            ],
            'pagination' => ['page' => $page, 'per_page' => $perPage, 'total_rows' => $total, 'total_pages' => max(1, (int) ceil($total / $perPage))],
        ]);
    }

    public function detail(string $id, array $actor, array $scope): void
    {
        if (!preg_match('/^[0-9]+$/', $id) || (int) $id < 1) sendResponse(400, 'Nomor kunjungan tidak valid.', null);
        $where = ['a.id = :visit_id'];
        $bindings = [':visit_id' => (int) $id];
        $this->applyScope($where, $bindings, $actor, $scope);
        try {
            $statement = $this->db->prepare('SELECT a.id, a.no_rekening, a.kode_kantor, a.kode_ao, a.ao_employee_id, a.jenis_tindakan, a.kode_tindakan, a.lokasi_tindakan, a.orang_ditemui, a.nominal_janji, a.tanggal_janji, a.keterangan, a.latitude, a.longitude, a.geo_address, a.foto_path, a.created_by, a.created_by_name, a.created_at,
                    a.nama_nasabah, a.alamat, a.nama_kantor, a.segment, a.closing_date, a.actual_date, a.nominal_actual, a.total_transaksi_kredit,
                    (SELECT p.nominal_janji FROM ao_credit_portfolio_activities p
                     WHERE p.no_rekening = a.no_rekening AND p.kode_kantor = a.kode_kantor
                       AND p.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\') AND p.tanggal_janji IS NOT NULL
                     ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_promise_amount,
                    (SELECT p.tanggal_janji FROM ao_credit_portfolio_activities p
                     WHERE p.no_rekening = a.no_rekening AND p.kode_kantor = a.kode_kantor
                       AND p.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\') AND p.tanggal_janji IS NOT NULL
                     ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_promise_date
                FROM ao_credit_portfolio_activities a
                WHERE ' . implode(' AND ', $where) . ' LIMIT 1');
            $statement->execute($bindings);
            $visit = $statement->fetch(PDO::FETCH_ASSOC);
        } catch (PDOException $error) {
            error_log('Credit visit detail failed: ' . $error->getMessage());
            sendResponse(503, 'Data kunjungan kredit belum tersedia.', null);
        }
        if (!$visit) sendResponse(404, 'Catatan kunjungan kredit tidak ditemukan.', null);
        $visitRows = [$visit];
        $this->hydrateAuthorNames($visitRows, $actor);
        $visit = $visitRows[0];
        sendResponse(200, 'Detail kunjungan kredit berhasil dimuat.', $this->mapVisit($visit, true));
    }

    public function actionCatalog(): void
    {
        try {
            $statement = $this->visitinDb->query(
                'SELECT kode_tindakan, nama_tindakan, status_kunjungan, urutan
                 FROM collection_visit_action_catalog
                 WHERE is_active = 1
                 ORDER BY urutan ASC, kode_tindakan ASC'
            );
            $items = $statement->fetchAll(PDO::FETCH_ASSOC);
            $peopleMet = collectionVisitPersonOptions($this->visitinDb);
        } catch (PDOException $error) {
            error_log('Credit visit action catalog failed: ' . $error->getMessage());
            sendResponse(503, 'Katalog tindakan kunjungan belum tersedia.', null);
        }
        sendResponse(200, 'Katalog tindakan kunjungan berhasil dimuat.', ['items' => $items, 'people_met' => $peopleMet]);
    }

    public function history(array $query, array $actor, array $scope, string $token): void
    {
        $segment = $this->segmentValue($query['segment'] ?? '');
        $office = trim((string) ($query['kode_kantor'] ?? ''));
        $account = trim((string) ($query['no_rekening'] ?? ''));
        $defaultClosingDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->modify('last day of previous month')->format('Y-m-d');
        $closingDate = $this->dateValue($query, 'closing_date', $defaultClosingDate);
        $actualDate = $this->dateValue($query, 'actual_date', $this->todayWib());
        $this->validateClosingDate($closingDate);
        if ($actualDate < $closingDate) sendResponse(400, 'Tanggal actual tidak boleh sebelum tanggal closing.', null);
        $this->validateAccountKeys($office, $account);
        $accountRow = $this->assertAccountVisible($segment, $office, $account, $closingDate, $actualDate, $actor, $scope, $token);

        $where = ['a.no_rekening = :visit_history_account', 'a.kode_kantor = :visit_history_office'];
        $bindings = [':visit_history_account' => $account, ':visit_history_office' => $office];
        $this->applyScope($where, $bindings, $actor, $scope);
        $countBindings = $bindings;
        $bindings[':history_debtor_name'] = trim((string) ($accountRow['nama_nasabah'] ?? ''));
        $bindings[':history_debtor_address'] = trim((string) ($accountRow['alamat'] ?? ''));
        $bindings[':history_branch_name'] = trim((string) ($accountRow['nama_kantor'] ?? ''));
        $bindings[':history_segment'] = $segment;
        $bindings[':history_closing_date'] = $closingDate;
        $bindings[':history_actual_date'] = $actualDate;
        $bindings[':history_nominal_actual'] = $accountRow['nominal_actual'] ?? null;
        $bindings[':history_amount_collect'] = $accountRow['total_transaksi_kredit'] ?? null;
        $page = $this->positiveInteger($query['page'] ?? 1, 'Halaman', 2147483647);
        $perPage = $this->positiveInteger($query['per_page'] ?? 25, 'Jumlah baris', 100);
        if (!in_array($perPage, [25, 50, 100], true)) sendResponse(400, 'Jumlah baris harus 25, 50, atau 100.', null);
        $offset = ($page - 1) * $perPage;
        $whereSql = ' WHERE ' . implode(' AND ', $where);

        try {
            $count = $this->db->prepare('SELECT COUNT(*) FROM ao_credit_portfolio_activities a' . $whereSql);
            $count->execute($countBindings);
            $total = (int) $count->fetchColumn();

            $statement = $this->db->prepare('SELECT a.id, a.no_rekening, a.kode_kantor, a.kode_ao, a.ao_employee_id, a.jenis_tindakan, a.kode_tindakan, a.lokasi_tindakan, a.orang_ditemui, a.nominal_janji, a.tanggal_janji, a.keterangan, a.geo_address, a.foto_path, a.created_by, a.created_by_name, a.created_at,
                    COALESCE(NULLIF(a.nama_nasabah, \'\'), :history_debtor_name) AS nama_nasabah,
                    COALESCE(NULLIF(a.alamat, \'\'), :history_debtor_address) AS alamat,
                    COALESCE(NULLIF(a.nama_kantor, \'\'), :history_branch_name) AS nama_kantor,
                    COALESCE(a.segment, :history_segment) AS segment,
                    COALESCE(a.closing_date, :history_closing_date) AS closing_date,
                    COALESCE(a.actual_date, :history_actual_date) AS actual_date,
                    COALESCE(a.nominal_actual, :history_nominal_actual) AS nominal_actual,
                    COALESCE(a.total_transaksi_kredit, :history_amount_collect) AS total_transaksi_kredit,
                    (SELECT p.nominal_janji FROM ao_credit_portfolio_activities p
                     WHERE p.no_rekening = a.no_rekening AND p.kode_kantor = a.kode_kantor
                       AND p.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\') AND p.tanggal_janji IS NOT NULL
                     ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_promise_amount,
                    (SELECT p.tanggal_janji FROM ao_credit_portfolio_activities p
                     WHERE p.no_rekening = a.no_rekening AND p.kode_kantor = a.kode_kantor
                       AND p.kode_tindakan IN (\'PTP\', \'PET\', \'PPK\', \'LNS\', \'RES\') AND p.tanggal_janji IS NOT NULL
                     ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_promise_date
                FROM ao_credit_portfolio_activities a' . $whereSql . ' ORDER BY a.created_at DESC, a.id DESC LIMIT :visit_limit OFFSET :visit_offset');
            foreach ($bindings as $key => $value) $statement->bindValue($key, $value);
            $statement->bindValue(':visit_limit', $perPage, PDO::PARAM_INT);
            $statement->bindValue(':visit_offset', $offset, PDO::PARAM_INT);
            $statement->execute();
            $items = $statement->fetchAll(PDO::FETCH_ASSOC);
            $this->hydrateAuthorNames($items, $actor);
            $items = array_map([$this, 'mapVisit'], $items);
        } catch (PDOException $error) {
            error_log('Credit visit history failed: ' . $error->getMessage());
            sendResponse(503, 'Riwayat kunjungan kredit belum tersedia.', null);
        }

        sendResponse(200, 'Riwayat kunjungan kredit berhasil dimuat.', [
            'items' => $items,
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total_rows' => $total,
                'total_pages' => max(1, (int) ceil($total / $perPage)),
            ],
        ]);
    }

    public function create(array $input, array $actor, array $scope, string $token): void
    {
        $segment = $this->segmentValue($input['segment'] ?? '');
        $office = trim((string) ($input['kode_kantor'] ?? ''));
        $account = trim((string) ($input['no_rekening'] ?? ''));
        $closingDate = trim((string) ($input['closing_date'] ?? ''));
        $actualDate = trim((string) ($input['actual_date'] ?? ''));
        $this->validateAccountKeys($office, $account);
        $this->validateClosingDate($closingDate);
        if (!$this->isValidDate($actualDate) || $actualDate < $closingDate) {
            sendResponse(400, 'Tanggal actual tidak valid atau sebelum closing.', null);
        }
        $accountRow = $this->assertAccountVisible($segment, $office, $account, $closingDate, $actualDate, $actor, $scope, $token);

        $actionType = strtoupper(trim((string) ($input['jenis_tindakan'] ?? '')));
        $actionCode = strtoupper(trim((string) ($input['kode_tindakan'] ?? '')));
        $location = trim((string) ($input['lokasi_tindakan'] ?? ''));
        $personMet = trim((string) ($input['orang_ditemui'] ?? ''));
        $note = trim((string) ($input['keterangan'] ?? ''));
        if (!in_array($actionType, ['KUNJUNGAN', 'TELEPON', 'LAINNYA'], true)) sendResponse(422, 'Jenis tindakan tidak valid.', null);
        if (!in_array($location, ['Rumah', 'Tempat Usaha', 'Kantor'], true)) sendResponse(422, 'Lokasi tindakan tidak valid.', null);
        if ($actionCode === 'RKS') {
            $personMet = 'Tidak Ada';
        } else {
            try {
                $validPerson = collectionVisitPersonIsActive($this->visitinDb, $personMet);
            } catch (Throwable $error) {
                error_log('Credit visit person validation failed: ' . $error->getMessage());
                sendResponse(503, 'Katalog orang ditemui belum tersedia.', null);
            }
            if (!$validPerson) sendResponse(422, 'Orang yang ditemui tidak valid.', null);
        }
        if ($note === '' || strlen($note) > 65535) sendResponse(422, 'Keterangan wajib diisi dan maksimal 65 KB.', null);
        try {
            $actionStatement = $this->visitinDb->prepare('SELECT kode_tindakan FROM collection_visit_action_catalog WHERE kode_tindakan = :action_code AND is_active = 1 LIMIT 1');
            $actionStatement->execute([':action_code' => $actionCode]);
            if (!$actionStatement->fetchColumn()) sendResponse(422, 'Kode tindakan tidak valid.', null);
        } catch (PDOException $error) {
            error_log('Credit visit action validation failed: ' . $error->getMessage());
            sendResponse(503, 'Katalog tindakan kunjungan belum tersedia.', null);
        }

        $promiseCodes = ['PTP', 'PET', 'PPK', 'LNS', 'RES'];
        $promiseAmount = '0';
        $promiseDate = null;
        if (in_array($actionCode, $promiseCodes, true)) {
            $promiseAmount = trim((string) ($input['nominal_janji'] ?? ''));
            $promiseDate = trim((string) ($input['tanggal_janji'] ?? ''));
            if (!preg_match('/^\d{1,16}(?:\.\d{1,2})?$/', $promiseAmount)) sendResponse(422, 'Nominal janji bayar wajib diisi dengan nilai nol atau lebih.', null);
            if (!$this->isValidDate($promiseDate)) sendResponse(422, 'Tanggal janji bayar wajib diisi.', null);
        }

        $latitude = $input['latitude'] ?? null;
        $longitude = $input['longitude'] ?? null;
        if (($latitude === null) !== ($longitude === null)) sendResponse(422, 'Latitude dan longitude harus dikirim berpasangan.', null);
        if ($latitude !== null && (!is_numeric($latitude) || !is_numeric($longitude)
            || (float) $latitude < -90 || (float) $latitude > 90
            || (float) $longitude < -180 || (float) $longitude > 180)) {
            sendResponse(422, 'Koordinat lokasi tidak valid.', null);
        }

        $employeeId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
        if ($employeeId === '') sendResponse(401, 'Identitas pegawai pada sesi tidak tersedia.', null);
        $employeeName = $this->resolveAuthorName($employeeId, $actor);
        $photoPath = $this->savePhoto($input);
        try {
            $statement = $this->db->prepare('INSERT INTO ao_credit_portfolio_activities
                (no_rekening, kode_kantor, nama_nasabah, alamat, nama_kantor, segment, closing_date, actual_date, nominal_actual, total_transaksi_kredit, kode_ao, ao_employee_id, jenis_tindakan, kode_tindakan, lokasi_tindakan, orang_ditemui, nominal_janji, tanggal_janji, keterangan, latitude, longitude, geo_address, foto_path, created_by, created_by_name)
                VALUES (:account, :office, :debtor_name, :address, :branch_name, :segment, :closing_date, :actual_date, :nominal_actual, :total_transaksi_kredit, :ao_code, :ao_employee_id, :action_type, :action_code, :location, :person_met, :promise_amount, :promise_date, :note, :latitude, :longitude, :geo_address, :photo_path, :created_by, :created_by_name)');
            $statement->execute([
                ':account' => $account,
                ':office' => $office,
                ':debtor_name' => trim((string) ($accountRow['nama_nasabah'] ?? '')) ?: null,
                ':address' => trim((string) ($accountRow['alamat'] ?? '')) ?: null,
                ':branch_name' => trim((string) ($accountRow['nama_kantor'] ?? '')) ?: null,
                ':segment' => $segment,
                ':closing_date' => $closingDate,
                ':actual_date' => $actualDate,
                ':nominal_actual' => $accountRow['nominal_actual'] ?? null,
                ':total_transaksi_kredit' => $accountRow['total_transaksi_kredit'] ?? null,
                ':ao_code' => ($accountRow['kode_ao'] ?? '') !== '' ? $accountRow['kode_ao'] : null,
                ':ao_employee_id' => ($accountRow['ao_employee_id'] ?? '') !== '' ? $accountRow['ao_employee_id'] : null,
                ':action_type' => $actionType,
                ':action_code' => $actionCode,
                ':location' => $location,
                ':person_met' => $personMet,
                ':promise_amount' => $promiseAmount,
                ':promise_date' => $promiseDate,
                ':note' => $note,
                ':latitude' => $latitude,
                ':longitude' => $longitude,
                ':geo_address' => trim((string) ($input['geo_address'] ?? '')) ?: null,
                ':photo_path' => $photoPath,
                ':created_by' => $employeeId,
                ':created_by_name' => $employeeName,
            ]);
            $id = (string) $this->db->lastInsertId();
        } catch (PDOException $error) {
            if ($photoPath !== null) $this->deleteSavedPhoto($photoPath);
            error_log('Credit visit creation failed: ' . $error->getMessage());
            sendResponse(503, 'Kunjungan kredit gagal disimpan.', null);
        }

        sendResponse(201, 'Kunjungan kredit berhasil disimpan.', [
            'id' => $id,
            'account' => (string) $accountRow['no_rekening'],
            'segment' => $segment,
            'debtor_name' => $accountRow['nama_nasabah'] ?? null,
            'address' => $accountRow['alamat'] ?? null,
            'nominal_actual' => $accountRow['nominal_actual'] ?? null,
            'total_transaksi_kredit' => $accountRow['total_transaksi_kredit'] ?? null,
            'baki_debet_actual' => $accountRow['nominal_actual'] ?? null,
            'amount_collect' => $accountRow['total_transaksi_kredit'] ?? null,
            'latest_promise_amount' => in_array($actionCode, $promiseCodes, true) ? $promiseAmount : null,
            'latest_promise_date' => in_array($actionCode, $promiseCodes, true) ? $promiseDate : null,
            'closing_date' => $closingDate,
            'actual_date' => $actualDate,
            'branch_code' => $office,
            'branch_name' => $accountRow['nama_kantor'] ?? null,
            'ao_code' => $accountRow['kode_ao'] ?? null,
            'ao_employee_id' => $accountRow['ao_employee_id'] ?? null,
            'action_type' => $actionType,
            'action_code' => $actionCode,
            'location' => $location,
            'person_met' => $personMet,
            'promise_amount' => $promiseAmount,
            'promise_date' => $promiseDate,
            'note' => $note,
            'latitude' => $latitude === null ? null : (float) $latitude,
            'longitude' => $longitude === null ? null : (float) $longitude,
            'geo_address' => trim((string) ($input['geo_address'] ?? '')) ?: null,
            'has_photo' => $photoPath !== null,
            'photo_path' => $photoPath,
            'author_id' => $employeeId,
            'author_name' => $employeeName,
            'created_at' => date('Y-m-d H:i:s'),
        ]);
    }

    private function applyScope(array &$where, array &$bindings, array $actor, array $scope, bool $limitToAuthor = true): void
    {
        $codes = $this->scopeOfficeCodes($scope);
        if ($codes !== null) {
            if (!$codes) sendResponse(403, 'Cakupan kantor akun tidak tersedia.', null);
            $placeholders = [];
            foreach ($codes as $index => $code) {
                $name = ':visit_scope_' . $index;
                $placeholders[] = $name;
                $bindings[$name] = $code;
            }
            $where[] = 'a.kode_kantor IN (' . implode(', ', $placeholders) . ')';
        }

        $permissions = is_array($actor['permissions'] ?? null) ? $actor['permissions'] : [];
        $isAoCredit = in_array('AO_KREDIT', $permissions, true) || ($actor['role'] ?? '') === 'ao_kredit';
        if ($limitToAuthor && $isAoCredit && !in_array($actor['role'] ?? '', ['developer', 'superuser'], true)) {
            $employeeId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
            if ($employeeId === '') sendResponse(403, 'Identitas AO tidak tersedia.', null);
            $where[] = 'a.created_by = :visit_scope_employee';
            $bindings[':visit_scope_employee'] = $employeeId;
        }
    }

    private function scopeOfficeCodes(array $scope): ?array
    {
        if (($scope['type'] ?? '') === 'pusat') return null;
        if (($scope['type'] ?? '') === 'cabang') {
            $code = trim((string) ($scope['kode_kantor'] ?? ''));
            return $code === '' ? [] : [$code];
        }
        if (($scope['type'] ?? '') === 'korwil') {
            return array_values(array_unique(array_filter(array_map('strval', $scope['codes'] ?? []))));
        }
        return [];
    }

    private function availableOfficeFilters(array $scope): array
    {
        $codes = $this->scopeOfficeCodes($scope);
        $conditions = [];
        $bindings = [];

        if ($codes !== null) {
            $codes = array_values(array_unique(array_map(
                static fn($code): string => preg_match('/^[0-9]{1,3}$/', (string) $code)
                    ? str_pad((string) $code, 3, '0', STR_PAD_LEFT)
                    : (string) $code,
                $codes
            )));
            if (!$codes) return ['offices' => [], 'korwils' => []];
            $placeholders = [];
            foreach ($codes as $index => $code) {
                $placeholder = ':credit_office_scope_' . $index;
                $placeholders[] = $placeholder;
                $bindings[$placeholder] = $code;
            }
            $conditions[] = "LPAD(TRIM(CAST(k.kode_kantor AS CHAR)), 3, '0') IN (" . implode(', ', $placeholders) . ')';
        }

        try {
            $sql = "SELECT LPAD(TRIM(CAST(k.kode_kantor AS CHAR)), 3, '0') AS kode_kantor,
                           COALESCE(MIN(NULLIF(k.nama_kantor, '')), CONCAT('Kantor ', LPAD(TRIM(CAST(k.kode_kantor AS CHAR)), 3, '0'))) AS nama_kantor
                    FROM kode_kantor k";
            if ($conditions) $sql .= ' WHERE ' . implode(' AND ', $conditions);
            $sql .= " GROUP BY LPAD(TRIM(CAST(k.kode_kantor AS CHAR)), 3, '0') ORDER BY kode_kantor ASC";
            $statement = $this->db->prepare($sql);
            $statement->execute($bindings);
            $offices = array_map(static function (array $row): array {
                $code = (string) ($row['kode_kantor'] ?? '');
                $group = collectionOfficeKorwilByOfficeCode($code);
                return [
                    'kode_kantor' => $code,
                    'nama_kantor' => (string) ($row['nama_kantor'] ?? ('Kantor ' . $code)),
                    'korwil' => $group['key'] ?? null,
                    'korwil_label' => $group['label'] ?? null,
                ];
            }, $statement->fetchAll(PDO::FETCH_ASSOC));

            $availableOfficeGroups = array_unique(array_filter(array_column($offices, 'korwil')));
            $korwils = array_values(array_map(
                static fn(array $group): array => [
                    'key' => $group['key'],
                    'label' => $group['label'],
                    'start' => $group['start'],
                    'end' => $group['end'],
                ],
                array_filter(
                    collectionOfficeKorwilGroups(),
                    static fn(array $group): bool => in_array($group['key'], $availableOfficeGroups, true)
                )
            ));

            return ['offices' => $offices, 'korwils' => $korwils];
        } catch (PDOException $error) {
            error_log('Credit visit office filter options failed: ' . $error->getMessage());
            return ['offices' => [], 'korwils' => []];
        }
    }

    private function segmentValue($value): string
    {
        $segment = strtoupper(trim((string) $value));
        if (!in_array($segment, ['BE', 'FE', 'SC'], true)) sendResponse(400, 'Segment harus BE, FE, atau SC.', null);
        return $segment;
    }

    private function validateAccountKeys(string $office, string $account): void
    {
        if ($office === '' || strlen($office) > 10 || !preg_match('/^[0-9]+$/', $office)) sendResponse(400, 'Kode kantor tidak valid.', null);
        if ($account === '' || strlen($account) > 40 || !preg_match('/^[A-Za-z0-9._-]+$/', $account)) sendResponse(400, 'Nomor rekening tidak valid.', null);
    }

    private function validateClosingDate(string $closingDate): void
    {
        if (!$this->isValidDate($closingDate)) sendResponse(400, 'Tanggal closing tidak valid.', null);
        $date = new DateTimeImmutable($closingDate);
        if ($closingDate !== $date->format('Y-m-t')) sendResponse(400, 'Tanggal closing harus akhir bulan.', null);
    }

    private function isValidDate(string $value): bool
    {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) return false;
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        $errors = DateTimeImmutable::getLastErrors();
        return $date !== false
            && ($errors === false || ($errors['warning_count'] === 0 && $errors['error_count'] === 0))
            && $date->format('Y-m-d') === $value;
    }

    private function assertAccountVisible(
        string $segment,
        string $office,
        string $account,
        string $closingDate,
        string $actualDate,
        array $actor,
        array $scope,
        string $token
    ): array {
        $officeCodes = $this->scopeOfficeCodes($scope);
        if ($officeCodes !== null && !in_array($office, $officeCodes, true)) {
            sendResponse(403, 'Kantor rekening berada di luar cakupan akses akun.', null);
        }

        $row = (new CollectionSegmentController())->verifiedVisitAccount(
            $segment,
            $office,
            $account,
            $closingDate,
            $actualDate,
            $token
        );

        if ($segment === 'SC') {
            $permissions = is_array($actor['permissions'] ?? null) ? $actor['permissions'] : [];
            $isAoCredit = in_array('AO_KREDIT', $permissions, true) || ($actor['role'] ?? '') === 'ao_kredit';
            $isAdmin = function_exists('visitinRbacIsAdmin') && visitinRbacIsAdmin($actor);
            if ($isAoCredit && !$isAdmin) {
                $employeeId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
                if ($employeeId === '') sendResponse(403, 'Identitas AO tidak tersedia.', null);
                if (trim((string) ($row['kode_group2'] ?? '')) !== $employeeId) {
                    sendResponse(404, 'Rekening tidak tersedia pada cakupan AO ini.', null);
                }
            }
        }

        $row['kode_ao'] = $row['kode_group2'] ?? $row['kode_ao'] ?? null;
        $row['ao_employee_id'] = null;
        return $row;
    }

    private function savePhoto(array $input): ?string
    {
        $mimeType = trim((string) ($input['foto_mime_type'] ?? ''));
        $dataUrl = trim((string) ($input['foto_base64'] ?? ''));
        if ($mimeType === '' && $dataUrl === '') return null;
        if (!in_array($mimeType, ['image/webp', 'image/jpeg', 'image/png'], true)
            || !preg_match('#^data:(image/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $matches)
            || $matches[1] !== $mimeType) {
            sendResponse(422, 'Format foto kunjungan tidak didukung.', null);
        }
        $binary = base64_decode($matches[2], true);
        if ($binary === false || strlen($binary) === 0 || strlen($binary) > 900 * 1024) {
            sendResponse(422, 'Ukuran foto WebP harus di bawah 1 MB.', null);
        }
        $image = function_exists('getimagesizefromstring') ? @getimagesizefromstring($binary) : false;
        if ($image === false || ($image['mime'] ?? '') !== $mimeType) sendResponse(422, 'Isi foto tidak cocok dengan tipe yang dikirim.', null);

        $folder = __DIR__ . '/../../uploads/collection_credit_visits/';
        if (!is_dir($folder) && !mkdir($folder, 0755, true) && !is_dir($folder)) {
            sendResponse(500, 'Folder foto kunjungan tidak dapat dibuat.', null);
        }
        $extension = match ($mimeType) { 'image/jpeg' => 'jpg', 'image/png' => 'png', default => 'webp' };
        $filename = 'credit_visit_' . date('Ymd_His') . '_' . bin2hex(random_bytes(6)) . '.' . $extension;
        if (file_put_contents($folder . $filename, $binary, LOCK_EX) === false) sendResponse(500, 'Foto kunjungan gagal disimpan.', null);
        return 'uploads/collection_credit_visits/' . $filename;
    }

    private function deleteSavedPhoto(string $path): void
    {
        if (!preg_match('#^uploads/collection_credit_visits/[A-Za-z0-9_.-]+\.(?:webp|jpg|png)$#', $path)) return;
        $fullPath = __DIR__ . '/../../' . $path;
        if (is_file($fullPath)) @unlink($fullPath);
    }

    private function dateValue(array $query, string $key, string $default): string
    {
        $value = trim((string) ($query[$key] ?? $default));
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) sendResponse(400, 'Format tanggal tidak valid.', null);
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        $errors = DateTimeImmutable::getLastErrors();
        if (!$date || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0)) || $date->format('Y-m-d') !== $value) {
            sendResponse(400, 'Tanggal tidak valid.', null);
        }
        return $value;
    }

    private function todayWib(): string
    {
        return (new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta')))->format('Y-m-d');
    }

    private function positiveInteger($value, string $label, int $max): int
    {
        if (!is_scalar($value) || !preg_match('/^[0-9]+$/', (string) $value)) sendResponse(400, $label . ' harus berupa bilangan positif.', null);
        $number = (int) $value;
        if ($number < 1 || $number > $max) sendResponse(400, $label . ' di luar batas.', null);
        return $number;
    }

    private function saveAccountSnapshot(int $activityId, array $account, string $closingDate, string $actualDate): void
    {
        try {
            $statement = $this->db->prepare('UPDATE ao_credit_portfolio_activities SET
                segment = :segment,
                closing_date = :closing_date,
                actual_date = :actual_date,
                nama_nasabah = COALESCE(NULLIF(:debtor_name, \'\'), nama_nasabah),
                alamat = COALESCE(NULLIF(:address, \'\'), alamat),
                nama_kantor = COALESCE(NULLIF(:branch_name, \'\'), nama_kantor),
                kode_ao = COALESCE(NULLIF(:ao_code, \'\'), kode_ao),
                nominal_actual = :nominal_actual,
                total_transaksi_kredit = :total_transaksi_kredit
                WHERE id = :activity_id');
            $statement->execute([
                ':segment' => $account['segment'] ?? null,
                ':closing_date' => $closingDate,
                ':actual_date' => $actualDate,
                ':debtor_name' => trim((string) ($account['nama_nasabah'] ?? '')),
                ':address' => trim((string) ($account['alamat'] ?? '')),
                ':branch_name' => trim((string) ($account['nama_kantor'] ?? '')),
                ':ao_code' => trim((string) ($account['kode_ao'] ?? '')),
                ':nominal_actual' => $account['nominal_actual'] ?? null,
                ':total_transaksi_kredit' => $account['total_transaksi_kredit'] ?? null,
                ':activity_id' => $activityId,
            ]);
        } catch (PDOException $error) {
            error_log('Credit visit snapshot refresh failed: ' . $error->getMessage());
        }
    }

    private function mapVisit(array $row, bool $includePhotoPath = false): array
    {
        return [
            'id' => (string) ($row['id'] ?? ''),
            'account' => (string) ($row['no_rekening'] ?? ''),
            'segment' => $row['segment'] ?? null,
            'debtor_name' => $row['nama_nasabah'] ?? null,
            'address' => $row['alamat'] ?? null,
            'closing_date' => $row['closing_date'] ?? null,
            'actual_date' => $row['actual_date'] ?? null,
            'baki_debet_actual' => isset($row['nominal_actual']) ? (string) $row['nominal_actual'] : null,
            'amount_collect' => isset($row['total_transaksi_kredit']) ? (string) $row['total_transaksi_kredit'] : null,
            'latest_promise_amount' => isset($row['latest_promise_amount']) ? (string) $row['latest_promise_amount'] : null,
            'latest_promise_date' => $row['latest_promise_date'] ?? null,
            'branch_code' => (string) ($row['kode_kantor'] ?? ''),
            'branch_name' => $row['nama_kantor'] ?? null,
            'ao_code' => $row['kode_ao'] ?? null,
            'ao_employee_id' => $row['ao_employee_id'] ?? null,
            'action_type' => $row['jenis_tindakan'] ?? null,
            'action_code' => $row['kode_tindakan'] ?? null,
            'location' => $row['lokasi_tindakan'] ?? null,
            'person_met' => $row['orang_ditemui'] ?? null,
            'promise_amount' => isset($row['nominal_janji']) ? (string) $row['nominal_janji'] : null,
            'promise_date' => $row['tanggal_janji'] ?? null,
            'note' => $row['keterangan'] ?? null,
            'latitude' => isset($row['latitude']) ? (float) $row['latitude'] : null,
            'longitude' => isset($row['longitude']) ? (float) $row['longitude'] : null,
            'geo_address' => $row['geo_address'] ?? null,
            'has_photo' => !empty($row['foto_path']),
            'photo_path' => $includePhotoPath ? ($row['foto_path'] ?? null) : null,
            'author_id' => $row['created_by'] ?? null,
            'author_name' => $row['created_by_name'] ?? null,
            'created_at' => $row['created_at'] ?? null,
        ];
    }

    private function hydrateAuthorNames(array &$rows, array $actor = []): void
    {
        $updated = [];
        $missingIds = [];
        $actorId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
        $actorName = trim((string) ($actor['full_name'] ?? $actor['name'] ?? ''));
        foreach ($rows as &$row) {
            $employeeId = trim((string) ($row['created_by'] ?? ''));
            $name = trim((string) ($row['created_by_name'] ?? ''));
            if ($name !== '' || $employeeId === '') continue;
            if ($employeeId === $actorId && $actorName !== '') {
                $this->authorNameCache[$employeeId] = $actorName;
            } elseif (!array_key_exists($employeeId, $this->authorNameCache)) {
                $missingIds[$employeeId] = true;
            }
        }
        unset($row);

        if ($missingIds) {
            $ids = array_keys($missingIds);
            $placeholders = [];
            $bindings = [];
            foreach ($ids as $index => $id) {
                $placeholder = ':author_id_' . $index;
                $placeholders[] = $placeholder;
                $bindings[$placeholder] = $id;
                $this->authorNameCache[$id] = null;
            }
            try {
                $statement = Database::getSimpeg()->prepare(
                    'SELECT p.id_peg AS employee_id, p.nama AS full_name
                     FROM tb_pegawai p
                     WHERE p.id_peg IN (' . implode(', ', $placeholders) . ')'
                );
                $statement->execute($bindings);
                foreach ($statement->fetchAll(PDO::FETCH_ASSOC) as $employee) {
                    $id = trim((string) ($employee['employee_id'] ?? ''));
                    $name = trim((string) ($employee['full_name'] ?? ''));
                    if ($id !== '' && $name !== '' && $this->authorNameCache[$id] === null) {
                        $this->authorNameCache[$id] = $name;
                    }
                }
            } catch (Throwable $error) {
                error_log('Credit visit author lookup failed: ' . $error->getMessage());
            }
        }

        foreach ($rows as &$row) {
            $employeeId = trim((string) ($row['created_by'] ?? ''));
            $name = trim((string) ($row['created_by_name'] ?? ''));
            if ($name === '' && $employeeId !== '') {
                $name = (string) ($this->authorNameCache[$employeeId] ?? '');
                if ($name !== '') $updated[(string) ($row['id'] ?? '')] = $name;
            }
            $row['created_by_name'] = $name !== '' ? $name : null;
        }
        unset($row);

        if (!$updated) return;
        try {
            $statement = $this->db->prepare('UPDATE ao_credit_portfolio_activities SET created_by_name = :author_name WHERE id = :activity_id AND (created_by_name IS NULL OR created_by_name = \'\')');
            foreach ($updated as $id => $name) {
                if ($id === '') continue;
                $statement->execute([':author_name' => $name, ':activity_id' => $id]);
            }
        } catch (PDOException $error) {
            error_log('Credit visit author name backfill failed: ' . $error->getMessage());
        }
    }

    private function resolveAuthorName(string $employeeId, array $actor = []): ?string
    {
        $employeeId = trim($employeeId);
        if ($employeeId === '') return null;
        $actorId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
        if ($actorId === $employeeId) {
            $actorName = trim((string) ($actor['full_name'] ?? $actor['name'] ?? ''));
            if ($actorName !== '') return $actorName;
        }
        if (array_key_exists($employeeId, $this->authorNameCache)) return $this->authorNameCache[$employeeId];

        try {
            $employee = Database::getPegawaiById($employeeId);
            $name = trim((string) ($employee['full_name'] ?? ''));
            $this->authorNameCache[$employeeId] = $name !== '' ? $name : null;
        } catch (Throwable $error) {
            error_log('Credit visit author lookup failed: ' . $error->getMessage());
            $this->authorNameCache[$employeeId] = null;
        }
        return $this->authorNameCache[$employeeId];
    }
}

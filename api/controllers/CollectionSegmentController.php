<?php
declare(strict_types=1);

class CollectionSegmentController
{
    private const ITEM_FIELDS = [
        'kode_kantor', 'no_rekening', 'nama_nasabah', 'nama_kantor',
        'kode_ao', 'nama_ao', 'job_position_ao',
        'hari_menunggak_closing', 'hari_menunggak_actual',
        'nominal_closing', 'nominal_actual', 'selisih_nominal', 'hitung_berdasarkan',
        'kolektibilitas', 'nilai_ckpn', 'tunggakan_pokok', 'tunggakan_bunga',
        'hari_menunggak_pokok', 'hari_menunggak_bunga', 'alamat',
        'kode_group1', 'nama_kankas', 'kode_group2', 'tgl_jatuh_tempo',
        'va_mandiri', 'va_permata', 'kewajiban_angsuran_pokok', 'kewajiban_angsuran_bunga',
        'angsuran_pokok_periode', 'angsuran_bunga_periode', 'angsuran_denda_periode',
        'diskon_bunga_periode', 'total_transaksi_kredit', 'status_pembayaran',
        'status_portofolio', 'wajib_cleansing', 'keterangan_cleansing',
    ];

    private const STRING_AMOUNT_FIELDS = [
        'nominal_closing', 'nominal_actual', 'selisih_nominal', 'nilai_ckpn',
        'tunggakan_pokok', 'tunggakan_bunga', 'kewajiban_angsuran_pokok',
        'kewajiban_angsuran_bunga', 'angsuran_pokok_periode', 'angsuran_bunga_periode',
        'angsuran_denda_periode', 'diskon_bunga_periode', 'total_transaksi_kredit',
        'total_nominal_closing', 'total_nominal_actual',
        'total_kewajiban_angsuran_pokok', 'total_kewajiban_angsuran_bunga',
    ];

    public function list(string $segment, array $query, string $token): void
    {
        $segment = $this->validateSegment($segment);
        $params = $this->validateQuery($query);
        $url = $this->bankApiBaseUrl() . '/api/v1/visitin/collection/' . rawurlencode($segment) . '/debiturs'
            . '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);

        $response = $this->requestBankApi($url, $token);
        $source = $this->successfulData($response, 'Daftar rekening');
        $items = is_array($source['items'] ?? null) ? $source['items'] : [];
        $summarySource = is_array($source['summary'] ?? null) ? $source['summary'] : [];
        $paginationSource = is_array($source['pagination'] ?? null) ? $source['pagination'] : [];

        $items = array_values(array_map(fn ($item) => $this->filterItem(is_array($item) ? $item : []), $items));
        $summary = [];
        foreach ([
            'total_noa', 'total_nominal_closing', 'total_nominal_actual', 'selisih_nominal',
            'total_transaksi_kredit', 'total_kewajiban_angsuran_pokok', 'total_kewajiban_angsuran_bunga',
        ] as $key) {
            $summary[$key] = $this->preserveAmount($key, $summarySource[$key] ?? null);
        }
        foreach ($summarySource as $key => $value) {
            if (is_string($key) && str_ends_with($key, '_missing_count')) {
                $summary[$key] = $value;
            }
        }

        $pagination = [];
        foreach (['page', 'limit', 'total', 'total_pages'] as $key) {
            $pagination[$key] = $paginationSource[$key] ?? null;
        }

        sendResponse(200, 'Daftar rekening Collection berhasil dimuat.', [
            'segment' => $segment,
            'items' => $items,
            'summary' => $summary,
            'pagination' => $pagination,
            'closing_date' => $source['closing_date'] ?? null,
            'actual_date' => $source['actual_date'] ?? null,
            'kewajiban_snapshot_date' => $source['kewajiban_snapshot_date'] ?? null,
            'scope' => $this->filterScope($source['scope'] ?? null),
        ]);
    }

    public function detail(string $segment, string $kodeKantor, string $noRekening, array $query, string $token): void
    {
        $segment = $this->validateSegment($segment);
        if ($kodeKantor === '' || strlen($kodeKantor) > 10 || !preg_match('/^[0-9]+$/', $kodeKantor)) {
            sendResponse(400, 'Kode kantor tidak valid.', null);
        }
        if ($noRekening === '' || strlen($noRekening) > 40 || !preg_match('/^[A-Za-z0-9._-]+$/', $noRekening)) {
            sendResponse(400, 'Nomor rekening tidak valid.', null);
        }

        $params = $this->validateQuery($query, false);
        $url = $this->bankApiBaseUrl() . '/api/v1/visitin/collection/' . rawurlencode($segment)
            . '/debiturs/' . rawurlencode($kodeKantor) . '/' . rawurlencode($noRekening)
            . '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);

        $response = $this->requestBankApi($url, $token);
        $source = $this->successfulData($response, 'Detail rekening');
        $itemSource = $source['item'] ?? $source['debitur'] ?? $source;
        if (!is_array($itemSource)) {
            sendResponse(502, 'Format detail rekening dari Bank API tidak dikenali.', null);
        }

        $item = $this->filterItem($itemSource);
        if ($item['kode_kantor'] === null) $item['kode_kantor'] = $kodeKantor;
        if ($item['no_rekening'] === null) $item['no_rekening'] = $noRekening;

        sendResponse(200, 'Detail rekening Collection berhasil dimuat.', [
            'segment' => $segment,
            'item' => $item,
            'closing_date' => $source['closing_date'] ?? null,
            'actual_date' => $source['actual_date'] ?? null,
            'kewajiban_snapshot_date' => $source['kewajiban_snapshot_date'] ?? null,
            'scope' => $this->filterScope($source['scope'] ?? null),
        ]);
    }

    public function verifiedVisitAccount(
        string $segment,
        string $kodeKantor,
        string $noRekening,
        string $closingDate,
        string $actualDate,
        string $token
    ): array {
        $segment = $this->validateSegment($segment);
        if (!in_array($segment, ['BE', 'FE', 'SC'], true)) {
            sendResponse(400, 'Segment kunjungan harus BE, FE, atau SC.', null);
        }
        if ($kodeKantor === '' || strlen($kodeKantor) > 10 || !preg_match('/^[0-9]+$/', $kodeKantor)) {
            sendResponse(400, 'Kode kantor tidak valid.', null);
        }
        if ($noRekening === '' || strlen($noRekening) > 40 || !preg_match('/^[A-Za-z0-9._-]+$/', $noRekening)) {
            sendResponse(400, 'Nomor rekening tidak valid.', null);
        }

        $params = $this->validateQuery([
            'closing_date' => $closingDate,
            'actual_date' => $actualDate,
            'hitung_berdasarkan' => 'baki_debet',
        ], false);
        $url = $this->bankApiBaseUrl() . '/api/v1/visitin/collection/' . rawurlencode($segment)
            . '/debiturs/' . rawurlencode($kodeKantor) . '/' . rawurlencode($noRekening)
            . '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);

        $response = $this->requestBankApi($url, $token);
        $source = $this->successfulData($response, 'Verifikasi rekening');
        $itemSource = $source['item'] ?? $source['debitur'] ?? $source;
        if (!is_array($itemSource)) {
            sendResponse(502, 'Format verifikasi rekening dari Bank API tidak dikenali.', null);
        }

        $item = $this->filterItem($itemSource);
        $returnedAccount = $item['no_rekening'];
        $returnedOffice = $item['kode_kantor'];
        if ($returnedAccount !== null && (string) $returnedAccount !== $noRekening) {
            sendResponse(502, 'Nomor rekening dari Bank API tidak cocok.', null);
        }
        if ($returnedOffice !== null && (string) $returnedOffice !== $kodeKantor) {
            sendResponse(502, 'Kode kantor dari Bank API tidak cocok.', null);
        }

        $item['no_rekening'] = $noRekening;
        $item['kode_kantor'] = $kodeKantor;
        return $item;
    }

    /**
     * Resolve activity rows saved before the credit segment and account snapshot
     * were added locally. This reuses the existing Bank API detail contract.
     */
    public function lookupVisitAccountForRecap(
        array $segments,
        string $kodeKantor,
        string $noRekening,
        string $closingDate,
        string $actualDate,
        string $token
    ): ?array {
        $params = $this->validateQuery([
            'closing_date' => $closingDate,
            'actual_date' => $actualDate,
            'hitung_berdasarkan' => 'baki_debet',
        ], false);

        foreach (array_values(array_unique($segments)) as $segmentValue) {
            $segment = strtoupper(trim((string) $segmentValue));
            if (!in_array($segment, ['BE', 'FE', 'SC'], true)) continue;
            $url = $this->bankApiBaseUrl() . '/api/v1/visitin/collection/' . rawurlencode($segment)
                . '/debiturs/' . rawurlencode($kodeKantor) . '/' . rawurlencode($noRekening)
                . '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);

            $response = $this->requestBankApi($url, $token, true);
            if ($response === null) continue;
            $source = $this->successfulData($response, 'Verifikasi rekening');
            $itemSource = $source['item'] ?? $source['debitur'] ?? $source;
            if (!is_array($itemSource)) continue;

            $item = $this->filterItem($itemSource);
            if (empty($item['nama_nasabah']) && $item['nominal_actual'] === null && $item['total_transaksi_kredit'] === null) continue;
            if ($item['no_rekening'] !== null && (string) $item['no_rekening'] !== $noRekening) continue;
            if ($item['kode_kantor'] !== null && (string) $item['kode_kantor'] !== $kodeKantor) continue;
            $item['no_rekening'] = $noRekening;
            $item['kode_kantor'] = $kodeKantor;
            $item['kode_ao'] = $item['kode_group2'] ?? $item['kode_ao'] ?? null;
            $item['segment'] = $segment;
            return $item;
        }

        return null;
    }

    private function validateSegment(string $segment): string
    {
        $segment = strtoupper(trim($segment));
        if (!in_array($segment, ['ALL', 'SC', 'FE', 'BE'], true)) {
            sendResponse(400, 'Segment harus ALL, SC, FE, atau BE.', null);
        }
        return $segment;
    }

    private function validateQuery(array $query, bool $includeFilters = true): array
    {
        $closingDate = $this->queryString($query, 'closing_date');
        $actualDate = $this->queryString($query, 'actual_date');
        $basis = $this->queryString($query, 'hitung_berdasarkan', 'baki_debet');
        $closing = $this->parseDate($closingDate);
        $actual = $this->parseDate($actualDate);

        if (!$closing || !$actual || $closing->format('Y-m-d') !== $closing->format('Y-m-t')) {
            sendResponse(400, 'closing_date dan actual_date wajib valid; closing_date harus akhir bulan.', null);
        }
        if ($actual < $closing) {
            sendResponse(400, 'actual_date tidak boleh sebelum closing_date.', null);
        }
        if ($basis !== 'baki_debet') {
            sendResponse(400, 'Collection kredit hanya menggunakan basis baki debet.', null);
        }

        $params = [
            'closing_date' => $closingDate,
            'actual_date' => $actualDate,
            'hitung_berdasarkan' => $basis,
        ];

        if ($includeFilters) {
            $office = $this->queryString($query, 'kode_kantor');
            if ($office !== '') {
                if (strlen($office) > 10 || !preg_match('/^[0-9]+$/', $office)) sendResponse(400, 'kode_kantor tidak valid.', null);
                $params['kode_kantor'] = $office;
            }

            $ao = $this->queryString($query, 'kode_ao');
            if ($ao !== '') {
                if (strlen($ao) > 50) sendResponse(400, 'kode_ao maksimal 50 karakter.', null);
                $params['kode_ao'] = $ao;
            }

            $paymentStatus = $this->queryString($query, 'status_pembayaran', 'semua');
            if (!in_array($paymentStatus, ['semua', 'sudah_bayar', 'belum_bayar'], true)) {
                sendResponse(400, 'status_pembayaran tidak valid.', null);
            }
            $params['status_pembayaran'] = $paymentStatus;

            $search = $this->queryString($query, 'search');
            $searchLength = function_exists('mb_strlen') ? mb_strlen($search, 'UTF-8') : strlen($search);
            if ($searchLength > 100) sendResponse(400, 'search maksimal 100 karakter.', null);
            if ($search !== '') $params['search'] = $search;

            $page = $this->positiveInt($query, 'page', 1, 2147483647);
            $limit = $this->positiveInt($query, 'limit', 20, 100);
            $params['page'] = $page;
            $params['limit'] = $limit;
        }

        return $params;
    }

    private function queryString(array $query, string $key, string $default = ''): string
    {
        if (!array_key_exists($key, $query)) return $default;
        if (!is_scalar($query[$key])) sendResponse(400, $key . ' tidak valid.', null);
        return trim((string) $query[$key]);
    }

    private function positiveInt(array $query, string $key, int $default, int $max): int
    {
        $value = $this->queryString($query, $key, (string) $default);
        if (!preg_match('/^[0-9]+$/', $value)) sendResponse(400, $key . ' harus berupa angka positif.', null);
        $number = (int) $value;
        if ($number < 1 || $number > $max) sendResponse(400, $key . ' di luar batas yang diizinkan.', null);
        return $number;
    }

    private function parseDate(string $value): ?DateTimeImmutable
    {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) return null;
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
        $errors = DateTimeImmutable::getLastErrors();
        if (!$date || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))) return null;
        return $date->format('Y-m-d') === $value ? $date : null;
    }

    private function bankApiBaseUrl(): string
    {
        $baseUrl = trim((string) env('BANK_API_BASE_URL', ''));
        if ($baseUrl === '') $baseUrl = trim((string) env('SSO_API_BASE', ''));
        $baseUrl = rtrim($baseUrl, '/');
        [$app, $appToken] = $this->bankApiCredentials();
        if ($baseUrl === '' || $app === '' || $appToken === '' || !filter_var($baseUrl, FILTER_VALIDATE_URL)) {
            sendResponse(503, 'Koneksi Bank API Collection belum dikonfigurasi di server Visitin.', null);
        }
        return $baseUrl;
    }

    private function bankApiCredentials(): array
    {
        $app = trim((string) env('BANK_API_APP', ''));
        $appToken = trim((string) env('BANK_API_APP_TOKEN', ''));
        if ($app === '') $app = trim((string) env('SSO_APP_CODE', ''));
        if ($appToken === '') $appToken = trim((string) env('SSO_APP_TOKEN', ''));
        return [$app, $appToken];
    }

    private function requestBankApi(string $url, string $token, bool $ignoreInaccessibleAccount = false): ?array
    {
        [$app, $appToken] = $this->bankApiCredentials();
        if ($token === '' || $token === 'session-authenticated') {
            sendResponse(401, 'Token pegawai tidak tersedia untuk Bank API.', null);
        }

        $response = httpRequest('GET', $url, null, [
            'App: ' . $app,
            'X-App-Token: ' . $appToken,
            'Authorization: Bearer ' . $token,
        ]);
        $status = (int) ($response['status'] ?? 0);
        $body = is_array($response['body'] ?? null) ? $response['body'] : [];
        $bodyStatus = is_numeric($body['status'] ?? null) ? (int) $body['status'] : 0;
        $effectiveStatus = $status >= 200 && $status < 300 ? ($bodyStatus >= 400 ? $bodyStatus : $status) : $status;
        if ($effectiveStatus < 200 || $effectiveStatus >= 300) {
            if ($ignoreInaccessibleAccount && in_array($effectiveStatus, [403, 404], true)) return null;
            $mappedStatus = match ($effectiveStatus) {
                400 => 400,
                401 => 401,
                403 => 403,
                404 => 404,
                503 => 503,
                default => $effectiveStatus >= 500 || $effectiveStatus === 0 ? 503 : 502,
            };
            $message = match ($mappedStatus) {
                400 => trim((string) ($body['message'] ?? 'Parameter Bank API tidak valid.')) ?: 'Parameter Bank API tidak valid.',
                401 => 'Bank API menolak autentikasi aplikasi atau pegawai.',
                403 => 'Pegawai tidak memiliki akses ke data rekening yang diminta.',
                404 => 'Snapshot atau rekening tidak tersedia pada Bank API.',
                503 => 'Database DPK atau Bank API sedang tidak tersedia.',
                default => 'Bank API Collection gagal merespons.',
            };
            sendResponse($mappedStatus, $message, null);
        }
        return $body;
    }

    private function successfulData(array $response, string $label): array
    {
        $source = $response['data'] ?? null;
        if (!is_array($source)) $source = $response;
        if (!is_array($source)) sendResponse(502, $label . ' dari Bank API tidak valid.', null);
        return $source;
    }

    private function filterItem(array $source): array
    {
        $item = [];
        foreach (self::ITEM_FIELDS as $field) {
            $value = $source[$field] ?? null;
            if ($field === 'kode_kantor' || $field === 'no_rekening') {
                $value = $value === null ? null : (string) $value;
            } elseif (in_array($field, self::STRING_AMOUNT_FIELDS, true)) {
                $value = $this->preserveAmount($field, $value);
            }
            $item[$field] = $value;
        }
        return $item;
    }

    private function filterScope($source): ?array
    {
        if (!is_array($source)) return null;
        $scope = [];
        foreach (['type', 'office_codes', 'group_code', 'region_name'] as $key) {
            if (!array_key_exists($key, $source)) continue;
            if ($key === 'office_codes' && is_array($source[$key])) {
                $scope[$key] = array_values(array_map('strval', $source[$key]));
            } elseif ($key !== 'office_codes') {
                $scope[$key] = $source[$key] === null ? null : (string) $source[$key];
            }
        }
        return $scope;
    }

    private function preserveAmount(string $field, $value)
    {
        if ($value === null || !in_array($field, self::STRING_AMOUNT_FIELDS, true)) return $value;
        return is_scalar($value) ? (string) $value : null;
    }
}

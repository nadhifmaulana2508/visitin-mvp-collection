<?php
// Wrapper HTTP untuk memanggil API eksternal (SIMPEG).

if (!function_exists('httpRequest')) {
    /**
     * @param string $method GET|POST|PUT|DELETE
     * @param string $url Full URL
     * @param array|null $body Body JSON (untuk POST/PUT)
     * @param array $headers Extra headers (format "Key: Value")
     * @return array{status:int, body:array, raw:string}
     */
    function httpRequest(string $method, string $url, ?array $body = null, array $headers = []): array
    {
        $timeout = max(1, (int) env('HTTP_TIMEOUT', 30));
        $connectTimeout = max(1, (int) env('HTTP_CONNECT_TIMEOUT', 10));
        $verifySsl = env_bool('HTTP_SSL_VERIFY', true);
        $ipResolve = trim((string) env('HTTP_IP_RESOLVE', '4'));
        $proxy = trim((string) env('HTTP_PROXY', ''));

        $defaultHeaders = ['Accept: application/json'];
        if ($body !== null) {
            $defaultHeaders[] = 'Content-Type: application/json';
        }
        $finalHeaders = array_merge($defaultHeaders, $headers);

        // XAMPP Apache may not load php_curl.dll when its Windows DLL
        // dependencies are unavailable. Keep SSO/API requests usable via the
        // native HTTP stream wrapper in that case.
        if (!function_exists('curl_init')) {
            $httpOptions = [
                'method' => strtoupper($method),
                'header' => implode("\r\n", $finalHeaders),
                'timeout' => $timeout,
                'ignore_errors' => true,
                'follow_location' => 1,
                'max_redirects' => 5,
                'protocol_version' => 1.1,
            ];

            if ($body !== null) {
                $httpOptions['content'] = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            }

            $sslOptions = [
                'verify_peer' => $verifySsl,
                'verify_peer_name' => $verifySsl,
                'allow_self_signed' => !$verifySsl,
            ];
            $caFile = trim((string)(ini_get('openssl.cafile') ?: ini_get('curl.cainfo')));
            if ($caFile !== '' && is_file($caFile)) {
                $sslOptions['cafile'] = $caFile;
            }

            $contextOptions = [
                'http' => $httpOptions,
                'ssl' => $sslOptions,
            ];
            if ($proxy !== '') {
                $proxyUrl = parse_url($proxy);
                if (!is_array($proxyUrl) || empty($proxyUrl['host'])) {
                    $proxyUrl = parse_url('http://' . $proxy);
                }
                if (is_array($proxyUrl) && !empty($proxyUrl['host'])) {
                    $proxyScheme = strtolower((string)($proxyUrl['scheme'] ?? 'http'));
                    $proxyPort = (int)($proxyUrl['port'] ?? ($proxyScheme === 'https' ? 443 : 80));
                    if ($proxyPort > 0) {
                        $contextOptions['http']['proxy'] = 'tcp://' . $proxyUrl['host'] . ':' . $proxyPort;
                        $contextOptions['http']['request_fulluri'] = true;
                        if (isset($proxyUrl['user'])) {
                            $proxyCredentials = rawurldecode((string)$proxyUrl['user']) . ':' . rawurldecode((string)($proxyUrl['pass'] ?? ''));
                            $contextOptions['http']['header'] .= "\r\nProxy-Authorization: Basic " . base64_encode($proxyCredentials);
                        }
                    }
                }
            }

            $context = stream_context_create($contextOptions);
            $raw = @file_get_contents($url, false, $context);
            $status = 0;
            foreach (($http_response_header ?? []) as $responseHeader) {
                if (preg_match('/^HTTP\/\S+\s+(\d{3})/', $responseHeader, $matches)) {
                    $status = (int)$matches[1];
                }
            }

            if ($raw === false) {
                $lastError = error_get_last();
                return [
                    'status' => $status,
                    'body' => ['message' => (string)($lastError['message'] ?? 'HTTP stream request failed.')],
                    'raw' => '',
                ];
            }

            $decoded = json_decode($raw, true);
            return [
                'status' => $status,
                'body' => is_array($decoded) ? $decoded : ['message' => $raw],
                'raw' => $raw,
            ];
        }

        $ch = curl_init();
        curl_setopt_array($ch, [
            CURLOPT_URL            => $url,
            CURLOPT_CUSTOMREQUEST  => strtoupper($method),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_CONNECTTIMEOUT => $connectTimeout,
            CURLOPT_HTTPHEADER     => $finalHeaders,
            CURLOPT_SSL_VERIFYPEER => $verifySsl,
            CURLOPT_SSL_VERIFYHOST => $verifySsl ? 2 : 0,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_NOSIGNAL       => true,
        ]);

        if ($ipResolve === '4' && defined('CURL_IPRESOLVE_V4')) {
            curl_setopt($ch, CURLOPT_IPRESOLVE, CURL_IPRESOLVE_V4);
        } elseif ($ipResolve === '6' && defined('CURL_IPRESOLVE_V6')) {
            curl_setopt($ch, CURLOPT_IPRESOLVE, CURL_IPRESOLVE_V6);
        }

        if ($proxy !== '') {
            curl_setopt($ch, CURLOPT_PROXY, $proxy);
        }

        if ($body !== null) {
            curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE));
        }

        $raw    = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $errno  = curl_errno($ch);
        $err    = curl_error($ch);
        curl_close($ch);

        if ($errno !== 0) {
            return [
                'status' => 0,
                'body'   => ['message' => "cURL error ({$errno}): {$err}"],
                'raw'    => '',
            ];
        }

        $decoded = json_decode((string) $raw, true);
        return [
            'status' => $status,
            'body'   => is_array($decoded) ? $decoded : ['message' => (string) $raw],
            'raw'    => (string) $raw,
        ];
    }
}

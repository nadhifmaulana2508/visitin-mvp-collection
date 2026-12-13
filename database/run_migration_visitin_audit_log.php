<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';

$environment = strtolower(trim((string) env('APP_ENV', '')));
if (!in_array($environment, ['local', 'development', 'dev', 'prod', 'production'], true)) {
    fwrite(STDERR, "Migration audit log perlu APP_ENV=local, development, atau production.\n");
    exit(1);
}

require_once __DIR__ . '/../api/config/database.php';
$pdo = Database::getVisitin();
$databaseName = (string) $pdo->query('SELECT DATABASE()')->fetchColumn();
if (stripos($databaseName, 'monbis') !== false) {
    fwrite(STDERR, "Migration ditolak: database yang dipilih terdeteksi sebagai database Monbis.\n");
    exit(1);
}

$sql = file_get_contents(__DIR__ . '/create_tables_visitin_audit_log.sql');
if (!is_string($sql) || trim($sql) === '') {
    throw new RuntimeException('File skema audit log tidak dapat dibaca.');
}
$pdo->exec($sql);
fwrite(STDOUT, "Tabel visitin_audit_log siap di database {$databaseName}.\n");

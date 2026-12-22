<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/config/database.php';

$db = Database::getVisitin();
$databaseName = (string) $db->query('SELECT DATABASE()')->fetchColumn();
$configuredDatabase = trim((string) env('DB_NAME', 'visitin_ao_native_local'));

if ($databaseName === ''
    || $databaseName !== $configuredDatabase
    || stripos($databaseName, 'visitin') === false
    || stripos($databaseName, 'monbis') !== false) {
    fwrite(STDERR, "Migration Kredit ditolak: koneksi harus persis ke DB_NAME Visitin, bukan Monbis.\n");
    exit(1);
}

$sqlPath = __DIR__ . '/create_tables_credit_workflow.sql';
$sql = file_get_contents($sqlPath);
if (!is_string($sql) || trim($sql) === '') {
    throw new RuntimeException('File schema workflow Kredit tidak dapat dibaca.');
}

foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) {
    $db->exec($statement);
}

fwrite(STDOUT, "Tabel workflow Kredit siap di database {$databaseName}.\n");

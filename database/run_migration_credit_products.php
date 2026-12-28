<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/config/database.php';

$db = Database::getVisitin();
$databaseName = (string)$db->query('SELECT DATABASE()')->fetchColumn();
$configuredDatabase = trim((string)env('DB_NAME', 'visitin_ao_native_local'));
if ($databaseName === '' || $databaseName !== $configuredDatabase || stripos($databaseName, 'visitin') === false || stripos($databaseName, 'monbis') !== false) {
    fwrite(STDERR, "Migrasi Master Produk ditolak: koneksi harus persis ke DB_NAME Visitin.\n");
    exit(1);
}

$sql = file_get_contents(__DIR__ . '/create_tables_credit_products.sql');
if (!is_string($sql) || trim($sql) === '') throw new RuntimeException('Schema Master Produk tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) $db->exec($statement);
fwrite(STDOUT, "Tabel Master Produk siap di database {$databaseName}.\n");

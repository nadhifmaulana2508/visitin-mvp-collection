<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/config/database.php';

$db = Database::getVisitin();
$databaseName = (string)$db->query('SELECT DATABASE()')->fetchColumn();
$configuredDatabase = trim((string)env('DB_NAME', 'visitin_ao_native_local'));
if ($databaseName === '' || $databaseName !== $configuredDatabase || stripos($databaseName, 'visitin') === false || stripos($databaseName, 'monbis') !== false) {
    fwrite(STDERR, "Migrasi pengumpulan berkas ditolak: koneksi harus persis ke DB_NAME Visitin.\n");
    exit(1);
}

$sql = file_get_contents(__DIR__ . '/create_tables_credit_collection.sql');
if (!is_string($sql) || trim($sql) === '') throw new RuntimeException('Schema pengumpulan berkas tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) $db->exec($statement);
$column = $db->prepare("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_referral_followups' AND COLUMN_NAME = 'requested_amount'");
$column->execute();
if (!(int)$column->fetchColumn()) $db->exec('ALTER TABLE credit_referral_followups ADD COLUMN requested_amount DECIMAL(20,2) DEFAULT NULL AFTER agreement_status');
fwrite(STDOUT, "Tabel pengumpulan berkas siap di database {$databaseName}. Data lama tidak diubah.\n");

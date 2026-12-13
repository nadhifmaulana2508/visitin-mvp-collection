<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/config/database.php';

$host = strtolower(trim((string) env('DB_HOST', 'localhost')));
$databaseName = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
if (!in_array($host, ['localhost', '127.0.0.1', '::1'], true) || !str_contains(strtolower($databaseName), 'local')) {
    throw new RuntimeException('Migrasi snapshot PH hanya boleh dijalankan pada database lokal.');
}

$db = Database::getDpk();
$schema = file_get_contents(__DIR__ . '/create_tables_collection_ph.sql');
if (!is_string($schema) || trim($schema) === '') {
    throw new RuntimeException('Schema PH tidak dapat dibaca.');
}
foreach (array_filter(array_map('trim', explode(';', $schema))) as $statement) {
    $db->exec($statement);
}

$columnCheck = $db->prepare(
    'SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME = :column_name'
);
$columnCheck->execute([':table_name' => 'collection_ph_unhandled', ':column_name' => 'created']);
if ((int) $columnCheck->fetchColumn() === 0) {
    $db->exec('ALTER TABLE `collection_ph_unhandled` ADD COLUMN `created` DATE NULL AFTER `source_row`');
}

$backfill = $db->prepare('UPDATE `collection_ph_unhandled` SET `created` = :snapshot_date WHERE `created` IS NULL');
$backfill->execute([':snapshot_date' => '2026-11-30']);
$updatedRows = $backfill->rowCount();

$db->exec("ALTER TABLE `collection_ph_unhandled` MODIFY COLUMN `created` DATE NOT NULL DEFAULT '2026-11-30'");
echo "Migration PH Created selesai; {$updatedRows} baris diberi tanggal snapshot 2026-11-30.\n";

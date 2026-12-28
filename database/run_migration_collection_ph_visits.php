<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/config/database.php';

$sql = file_get_contents(__DIR__ . '/create_tables_collection_ph_visits.sql');
if (!is_string($sql) || trim($sql) === '') {
    throw new RuntimeException('Schema kunjungan PH tidak dapat dibaca.');
}

$db = Database::getDpk();
$db->exec($sql);
$column = $db->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME = :column_name');
$column->execute([':table_name' => 'collection_ph_visits', ':column_name' => 'telepon_orang_ditemui']);
if ((int) $column->fetchColumn() === 0) {
    $db->exec('ALTER TABLE `collection_ph_visits` ADD COLUMN `telepon_orang_ditemui` VARCHAR(30) DEFAULT NULL AFTER `orang_ditemui`');
}
$column->execute([':table_name' => 'collection_ph_visits', ':column_name' => 'nama_orang_ditemui']);
if ((int) $column->fetchColumn() === 0) {
    $db->exec('ALTER TABLE `collection_ph_visits` ADD COLUMN `nama_orang_ditemui` VARCHAR(150) DEFAULT NULL AFTER `orang_ditemui`');
}
$index = $db->prepare('SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND INDEX_NAME = :index_name');
$index->execute([':table_name' => 'collection_ph_visits', ':index_name' => 'idx_collection_ph_visits_account_promise']);
if ((int) $index->fetchColumn() === 0) {
    $db->exec('ALTER TABLE `collection_ph_visits` ADD INDEX `idx_collection_ph_visits_account_promise` (`ph_account_id`, `kode_tindakan`, `created_at`, `id`)');
}
require_once __DIR__ . '/run_migration_collection_visit_action_catalog.php';
echo "Migration kunjungan PH berhasil\n";

<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/config/database.php';

$host = strtolower(trim((string) env('DB_HOST', 'localhost')));
$databaseName = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
if (!in_array($host, ['localhost', '127.0.0.1', '::1'], true)
    || !str_contains(strtolower($databaseName), 'local')
    || str_contains(strtolower($databaseName), 'monbis')) {
    throw new RuntimeException('Migrasi nominatif PH hanya boleh dijalankan pada database Visitin lokal.');
}

$db = Database::getVisitin();
$dbName = (string) $db->query('SELECT DATABASE()')->fetchColumn();
if ($dbName !== $databaseName || !str_contains(strtolower($dbName), 'visitin')) {
    throw new RuntimeException('Migrasi nominatif PH dibatalkan: koneksi bukan database Visitin lokal.');
}

$schema = file_get_contents(__DIR__ . '/create_tables_collection_ph.sql');
if (!is_string($schema) || trim($schema) === '') {
    throw new RuntimeException('Schema PH tidak dapat dibaca.');
}
foreach (array_filter(array_map('trim', explode(';', $schema))) as $statement) {
    $db->exec($statement);
}

$columnDefinitions = [
    'nama_kantor' => 'VARCHAR(255) DEFAULT NULL AFTER `kode_kantor`',
    'kode_propinsi' => 'VARCHAR(20) DEFAULT NULL AFTER `kabupaten_kota`',
    'jumlah_debius' => 'DECIMAL(20,2) DEFAULT NULL AFTER `jumlah_hapus_buku`',
    'jumlah_ditagih' => 'DECIMAL(20,2) DEFAULT NULL AFTER `jumlah_debius`',
    'saldo_debius' => 'DECIMAL(20,2) DEFAULT NULL AFTER `jumlah_ditagih`',
    'is_current' => 'TINYINT(1) NOT NULL DEFAULT 1 AFTER `created`',
];
$columnCheck = $db->prepare(
    'SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME = :column_name'
);
foreach ($columnDefinitions as $column => $definition) {
    $columnCheck->execute([':table_name' => 'collection_ph_unhandled', ':column_name' => $column]);
    if ((int) $columnCheck->fetchColumn() === 0) {
        $db->exec('ALTER TABLE `collection_ph_unhandled` ADD COLUMN `' . $column . '` ' . $definition);
    }
}

$indexCheck = $db->prepare(
    'SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND INDEX_NAME = :index_name'
);
$indexCheck->execute([
    ':table_name' => 'collection_ph_unhandled',
    ':index_name' => 'uq_collection_ph_snapshot_account',
]);
if ((int) $indexCheck->fetchColumn() === 0) {
    $duplicateGroups = (int) $db->query(
        'SELECT COUNT(*) FROM (
            SELECT `created`, `kode_kantor`, `nomor_rekening`
            FROM `collection_ph_unhandled`
            WHERE `kode_kantor` IS NOT NULL AND `nomor_rekening` IS NOT NULL
            GROUP BY `created`, `kode_kantor`, `nomor_rekening`
            HAVING COUNT(*) > 1
        ) AS duplicate_ph_accounts'
    )->fetchColumn();
    if ($duplicateGroups > 0) {
        throw new RuntimeException('Ada rekening ganda pada snapshot lama; indeks identitas belum ditambahkan.');
    }
    $db->exec(
        'ALTER TABLE `collection_ph_unhandled`
         ADD UNIQUE KEY `uq_collection_ph_snapshot_account` (`created`, `kode_kantor`, `nomor_rekening`)'
    );
}

$db->exec(
    'CREATE TABLE IF NOT EXISTS `collection_ph_savings_accounts` (
        `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
        `ph_account_id` BIGINT UNSIGNED NOT NULL,
        `nomor_rekening_tabungan` VARCHAR(50) NOT NULL,
        `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (`id`),
        UNIQUE KEY `uq_collection_ph_savings_account` (`ph_account_id`, `nomor_rekening_tabungan`),
        KEY `idx_collection_ph_savings_account` (`nomor_rekening_tabungan`),
        CONSTRAINT `fk_collection_ph_savings_account`
            FOREIGN KEY (`ph_account_id`) REFERENCES `collection_ph_unhandled` (`id`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
);

echo "Migrasi nominatif PH selesai pada database Visitin lokal.\n";

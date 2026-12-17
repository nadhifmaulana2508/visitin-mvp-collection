<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/config/database.php';

$host = strtolower(trim((string) env('DB_HOST', 'localhost')));
$databaseName = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
if (!in_array($host, ['localhost', '127.0.0.1', '::1'], true)
    || !str_contains(strtolower($databaseName), 'local')) {
    throw new RuntimeException('Indeks dashboard hanya boleh diterapkan pada database lokal.');
}

$db = Database::getDpk();
$indexes = [
    'collection_ph_unhandled' => [
        'idx_collection_ph_dashboard_snapshot' => '(`created`, `is_current`, `kode_kantor`, `source_row`)',
        'idx_collection_ph_mapping_snapshot_account' => '(`created`, `is_current`, `kode_kantor`, `nomor_rekening`)',
    ],
    'collection_ph_visits' => [
        'idx_collection_ph_visits_dashboard_recent' => '(`created_at`, `id`)',
        'idx_collection_ph_visits_date_account' => '(`created_at`, `ph_account_id`)',
    ],
    'ao_credit_portfolio_activities' => [
        'idx_ao_credit_activity_recent' => '(`created_at`, `id`)',
        'idx_ao_credit_activity_branch_recent' => '(`kode_kantor`, `created_at`, `id`)',
        'idx_ao_credit_activity_author_recent' => '(`created_by`, `created_at`, `id`)',
        'idx_ao_credit_activity_account_action_recent' => '(`kode_kantor`, `no_rekening`, `kode_tindakan`, `created_at`, `id`)',
    ],
];

$exists = $db->prepare(
    'SELECT COUNT(*) FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name'
);
$indexExists = $db->prepare(
    'SELECT COUNT(*) FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND INDEX_NAME = :index_name'
);

foreach ($indexes as $table => $tableIndexes) {
    $exists->execute([':table_name' => $table]);
    if ((int) $exists->fetchColumn() !== 1) {
        echo "Dilewati: tabel {$table} belum ada.\n";
        continue;
    }

    foreach ($tableIndexes as $indexName => $columns) {
        $indexExists->execute([':table_name' => $table, ':index_name' => $indexName]);
        if ((int) $indexExists->fetchColumn() === 1) {
            echo "Sudah ada: {$table}.{$indexName}\n";
            continue;
        }

        $db->exec("ALTER TABLE `{$table}` ADD INDEX `{$indexName}` {$columns}");
        echo "Ditambahkan: {$table}.{$indexName}\n";
    }
}

echo "Indeks dashboard lokal siap.\n";

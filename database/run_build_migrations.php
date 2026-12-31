<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/config/database.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/helpers/rbac_menu.php';
require_once __DIR__ . '/../api/controllers/AoCreditPortfolioController.php';

$db = Database::getVisitin();
$databaseName = (string) $db->query('SELECT DATABASE()')->fetchColumn();
$configuredDatabase = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
if ($databaseName === ''
    || $databaseName !== $configuredDatabase
    || stripos($databaseName, 'visitin') === false
    || stripos($databaseName, 'monbis') !== false) {
    throw new RuntimeException('Build migration dibatalkan: koneksi harus persis ke DB_NAME Visitin, bukan Monbis.');
}

function buildMigrationApplySqlFile(PDO $db, string $path): void
{
    $sql = file_get_contents($path);
    if (!is_string($sql) || trim($sql) === '') {
        throw new RuntimeException('File schema tidak dapat dibaca: ' . basename($path));
    }
    foreach (array_filter(array_map('trim', explode(';', $sql))) as $statement) {
        $db->exec($statement);
    }
    echo 'Schema siap: ' . basename($path) . PHP_EOL;
}

function buildMigrationTableExists(PDO $db, string $table): bool
{
    $statement = $db->prepare('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name');
    $statement->execute([':table_name' => $table]);
    return (int) $statement->fetchColumn() > 0;
}

function buildMigrationColumn(PDO $db, string $table, string $column): ?array
{
    $statement = $db->prepare(
        'SELECT IS_NULLABLE, COLUMN_DEFAULT FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME = :column_name'
    );
    $statement->execute([':table_name' => $table, ':column_name' => $column]);
    $metadata = $statement->fetch(PDO::FETCH_ASSOC);
    return is_array($metadata) ? $metadata : null;
}

function buildMigrationEnsureColumn(PDO $db, string $table, string $column, string $definition): void
{
    if (buildMigrationColumn($db, $table, $column) !== null) return;
    $db->exec("ALTER TABLE `{$table}` ADD COLUMN `{$column}` {$definition}");
    echo "Kolom ditambahkan: {$table}.{$column}" . PHP_EOL;
}

function buildMigrationIndexExists(PDO $db, string $table, string $index): bool
{
    $statement = $db->prepare('SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND INDEX_NAME = :index_name');
    $statement->execute([':table_name' => $table, ':index_name' => $index]);
    return (int) $statement->fetchColumn() > 0;
}

function buildMigrationEnsureIndex(PDO $db, string $table, string $index, string $columns, bool $unique = false): void
{
    if (!buildMigrationTableExists($db, $table) || buildMigrationIndexExists($db, $table, $index)) return;
    $kind = $unique ? 'ADD UNIQUE INDEX' : 'ADD INDEX';
    $db->exec("ALTER TABLE `{$table}` {$kind} `{$index}` {$columns}");
    echo "Index ditambahkan: {$table}.{$index}" . PHP_EOL;
}

buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_collection_ph.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_collection_ph_visits.sql');
buildMigrationEnsureColumn($db, 'collection_ph_visits', 'telepon_orang_ditemui', 'VARCHAR(30) DEFAULT NULL');
buildMigrationEnsureColumn($db, 'collection_ph_visits', 'nama_orang_ditemui', 'VARCHAR(150) DEFAULT NULL AFTER `orang_ditemui`');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_collection_visit_action_catalog.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_collection_visit_person_catalog.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_visitin_audit_log.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_products.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_workflow.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_collection.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_followup_photos.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_pipeline_analysis.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_pipeline_committee.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_pipeline_decisions.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_realization_matches.sql');
buildMigrationApplySqlFile($db, __DIR__ . '/create_tables_credit_realization_settings.sql');
buildMigrationEnsureColumn($db, 'credit_referrals', 'referral_reason', 'TEXT DEFAULT NULL');
buildMigrationEnsureColumn($db, 'credit_referrals', 'estimated_loan_amount', 'DECIMAL(20,2) DEFAULT NULL');
buildMigrationEnsureColumn($db, 'credit_referrals', 'survey_completed_at', 'DATETIME DEFAULT NULL');
buildMigrationEnsureColumn($db, 'credit_referrals', 'survey_completed_by', 'VARCHAR(20) DEFAULT NULL');
buildMigrationEnsureColumn($db, 'credit_referrals', 'realization_account_no', 'VARCHAR(50) DEFAULT NULL');
buildMigrationEnsureColumn($db, 'credit_referrals', 'realization_checked_at', 'DATETIME DEFAULT NULL');
buildMigrationEnsureColumn($db, 'credit_referral_followups', 'interest_status', 'VARCHAR(24) DEFAULT NULL AFTER `result`');
buildMigrationEnsureColumn($db, 'credit_referral_followups', 'product_name', 'VARCHAR(150) DEFAULT NULL AFTER `interest_status`');
buildMigrationEnsureColumn($db, 'credit_referral_followups', 'agreement_status', 'VARCHAR(24) DEFAULT NULL AFTER `product_name`');
buildMigrationEnsureColumn($db, 'credit_referral_followups', 'requested_amount', 'DECIMAL(20,2) DEFAULT NULL AFTER `agreement_status`');
buildMigrationEnsureColumn($db, 'credit_referral_followups', 'pipeline_issue', 'TEXT DEFAULT NULL AFTER `requested_amount`');

$phColumns = [
    'kode_kantor' => 'VARCHAR(10) DEFAULT NULL',
    'nama_kantor' => 'VARCHAR(255) DEFAULT NULL',
    'nomor_rekening' => 'VARCHAR(50) DEFAULT NULL',
    'cif' => 'VARCHAR(50) DEFAULT NULL',
    'nomor_rekening_lama' => 'VARCHAR(50) DEFAULT NULL',
    'nama_nasabah' => 'VARCHAR(255) DEFAULT NULL',
    'alamat' => 'TEXT DEFAULT NULL',
    'desa' => 'VARCHAR(150) DEFAULT NULL',
    'kecamatan' => 'VARCHAR(150) DEFAULT NULL',
    'kabupaten_kota' => 'VARCHAR(150) DEFAULT NULL',
    'kode_propinsi' => 'VARCHAR(20) DEFAULT NULL',
    'tanggal_hapus_buku' => 'DATE DEFAULT NULL',
    'plafond' => 'DECIMAL(20,2) DEFAULT NULL',
    'jumlah_hapus_buku' => 'DECIMAL(20,2) DEFAULT NULL',
    'jumlah_debius' => 'DECIMAL(20,2) DEFAULT NULL',
    'jumlah_ditagih' => 'DECIMAL(20,2) DEFAULT NULL',
    'saldo_debius' => 'DECIMAL(20,2) DEFAULT NULL',
    'akumulasi_angsuran_sd_bulan_lalu' => 'DECIMAL(20,2) DEFAULT NULL',
    'jumlah_angsuran_bulan_ini' => 'DECIMAL(20,2) DEFAULT NULL',
    'saldo_hapus_buku' => 'DECIMAL(20,2) DEFAULT NULL',
    'nasabah_potensi_bayar' => 'VARCHAR(100) DEFAULT NULL',
    'source_file_name' => 'VARCHAR(255) DEFAULT NULL',
    'source_sha256' => 'CHAR(64) DEFAULT NULL',
    'source_sheet' => 'VARCHAR(120) DEFAULT NULL',
    'source_row' => 'INT UNSIGNED DEFAULT NULL',
    'created' => 'DATE NULL DEFAULT NULL',
    'is_current' => 'TINYINT(1) NOT NULL DEFAULT 1',
    'imported_at' => 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
];
foreach ($phColumns as $column => $definition) {
    buildMigrationEnsureColumn($db, 'collection_ph_unhandled', $column, $definition);
}

if (!buildMigrationTableExists($db, 'collection_ph_unhandled') || buildMigrationColumn($db, 'collection_ph_unhandled', 'id') === null) {
    throw new RuntimeException('Tabel collection_ph_unhandled tidak memiliki kolom id yang dibutuhkan aplikasi.');
}

// Legacy local PH imports predate the snapshot field. Backfill only missing
// values, and only when the column still needs the compatibility default.
$createdColumn = buildMigrationColumn($db, 'collection_ph_unhandled', 'created');
if ($createdColumn !== null) {
    $createdDefault = trim((string) ($createdColumn['COLUMN_DEFAULT'] ?? ''), "'\" ");
    $createdNeedsMigration = $createdColumn['IS_NULLABLE'] === 'YES' || $createdDefault !== '2026-11-30';
    if ($createdNeedsMigration) {
        $missingCreated = (int) $db->query('SELECT COUNT(*) FROM `collection_ph_unhandled` WHERE `created` IS NULL')->fetchColumn();
        if ($missingCreated > 0) {
            $db->exec("UPDATE `collection_ph_unhandled` SET `created` = '2026-11-30' WHERE `created` IS NULL");
        }
        $db->exec("ALTER TABLE `collection_ph_unhandled` MODIFY COLUMN `created` DATE NOT NULL DEFAULT '2026-11-30'");
        echo "Kolom snapshot collection_ph_unhandled.created disesuaikan." . PHP_EOL;
    }
}
$missingCurrent = (int) $db->query('SELECT COUNT(*) FROM `collection_ph_unhandled` WHERE `is_current` IS NULL')->fetchColumn();
if ($missingCurrent > 0) {
    $db->exec('UPDATE `collection_ph_unhandled` SET `is_current` = 1 WHERE `is_current` IS NULL');
    echo "Kolom collection_ph_unhandled.is_current: {$missingCurrent} nilai kosong diperbaiki." . PHP_EOL;
}

new AoCreditPortfolioController();
visitinRbacEnsureSchema($db);
require_once __DIR__ . '/run_migration_collection_visit_action_catalog.php';
require_once __DIR__ . '/run_migration_collection_visit_person_catalog.php';

$uniqueIndexes = [
    'uq_collection_ph_source_row' => [
        'columns' => '(`source_sha256`, `source_sheet`, `source_row`)',
        'duplicate_check' => 'SELECT COUNT(*) FROM (
            SELECT source_sha256, source_sheet, source_row FROM collection_ph_unhandled
            WHERE source_sha256 IS NOT NULL AND source_sheet IS NOT NULL AND source_row IS NOT NULL
            GROUP BY source_sha256, source_sheet, source_row HAVING COUNT(*) > 1
        ) d',
    ],
    'uq_collection_ph_snapshot_account' => [
        'columns' => '(`created`, `kode_kantor`, `nomor_rekening`)',
        'duplicate_check' => 'SELECT COUNT(*) FROM (
            SELECT created, kode_kantor, nomor_rekening FROM collection_ph_unhandled
            WHERE created IS NOT NULL AND kode_kantor IS NOT NULL AND nomor_rekening IS NOT NULL
            GROUP BY created, kode_kantor, nomor_rekening HAVING COUNT(*) > 1
        ) d',
    ],
];
foreach ($uniqueIndexes as $index => $definition) {
    if (buildMigrationIndexExists($db, 'collection_ph_unhandled', $index)) continue;
    if ((int) $db->query($definition['duplicate_check'])->fetchColumn() > 0) {
        throw new RuntimeException("Index unik {$index} belum diterapkan karena ada data duplikat. Perbaiki duplikat lalu jalankan build kembali.");
    }
    buildMigrationEnsureIndex($db, 'collection_ph_unhandled', $index, $definition['columns'], true);
}

$indexes = [
    'collection_ph_unhandled' => [
        'idx_collection_ph_dashboard_snapshot' => '(`created`, `is_current`, `kode_kantor`, `source_row`)',
        'idx_collection_ph_mapping_snapshot_account' => '(`created`, `is_current`, `kode_kantor`, `nomor_rekening`)',
        'idx_collection_ph_account' => '(`nomor_rekening`)',
        'idx_collection_ph_account_snapshot' => '(`nomor_rekening`, `created`, `is_current`)',
        'idx_collection_ph_branch' => '(`kode_kantor`)',
        'idx_collection_ph_cif' => '(`cif`)',
    ],
    'collection_ph_visits' => [
        'idx_collection_ph_visits_account_date' => '(`ph_account_id`, `created_at`)',
        'idx_collection_ph_visits_account_promise' => '(`ph_account_id`, `kode_tindakan`, `created_at`, `id`)',
        'idx_collection_ph_visits_scope_date' => '(`kode_kantor`, `created_at`)',
        'idx_collection_ph_visits_dashboard_recent' => '(`created_at`, `id`)',
        'idx_collection_ph_visits_date_account' => '(`created_at`, `ph_account_id`)',
        'idx_collection_ph_visits_employee' => '(`created_by_employee_id`, `created_at`)',
        'idx_collection_ph_visits_action' => '(`kode_tindakan`)',
    ],
    'collection_ph_debtor_pic' => [
        'idx_collection_ph_debtor_pic_employee' => '(`kode_kantor`, `employee_id`)',
        'idx_collection_ph_debtor_pic_employee_global' => '(`employee_id`)',
    ],
    'ao_credit_portfolio_activities' => [
        'idx_ao_credit_activity_recent' => '(`created_at`, `id`)',
        'idx_ao_credit_activity_branch_recent' => '(`kode_kantor`, `created_at`, `id`)',
        'idx_ao_credit_activity_author_recent' => '(`created_by`, `created_at`, `id`)',
        'idx_ao_credit_activity_account_action_recent' => '(`kode_kantor`, `no_rekening`, `kode_tindakan`, `created_at`, `id`)',
    ],
];
foreach ($indexes as $table => $tableIndexes) {
    foreach ($tableIndexes as $index => $columns) {
        buildMigrationEnsureIndex($db, $table, $index, $columns);
    }
}

echo "Migrasi skema Visitin selesai pada {$databaseName}." . PHP_EOL;

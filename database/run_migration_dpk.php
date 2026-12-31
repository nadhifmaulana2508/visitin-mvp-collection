<?php

require __DIR__ . '/../api/config/env.php';

$host = env('DB_HOST', 'localhost');
$port = env('DB_PORT', '3306');
$user = env('DB_USER', 'root');
$pass = env('DB_PASS', '');
$name = env('DB_NAME', 'visitin_ao_native_local');
$normalizedDatabaseName = strtolower(trim((string) $name));
if (!preg_match('/^[a-z0-9_]+$/i', (string) $name)
    || !str_contains($normalizedDatabaseName, 'visitin')
    || str_contains($normalizedDatabaseName, 'monbis')) {
    throw new RuntimeException('Bootstrap database dibatalkan: DB_NAME harus database Visitin dan bukan Monbis.');
}

$server = new PDO(
    "mysql:host={$host};port={$port};charset=utf8mb4",
    $user,
    $pass,
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
);

$server->exec("CREATE DATABASE IF NOT EXISTS `{$name}` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

$db = new PDO(
    "mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4",
    $user,
    $pass,
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]
);
$connectedDatabase = (string) $db->query('SELECT DATABASE()')->fetchColumn();
if ($connectedDatabase !== (string) $name) {
    throw new RuntimeException('Bootstrap database dibatalkan: database yang terhubung tidak sama dengan DB_NAME.');
}

function tableExists(PDO $db, string $table): bool
{
    $stmt = $db->prepare("SHOW TABLES LIKE :table");
    $stmt->execute([':table' => $table]);
    return (bool) $stmt->fetchColumn();
}

function columnExists(PDO $db, string $table, string $column): bool
{
    if (!tableExists($db, $table)) {
        return false;
    }

    $stmt = $db->prepare("SHOW COLUMNS FROM `{$table}` LIKE :column");
    $stmt->execute([':column' => $column]);
    return (bool) $stmt->fetchColumn();
}

if (tableExists($db, 'kode_kantor')) {
    if (!columnExists($db, 'kode_kantor', 'korwil')) {
        $db->exec("ALTER TABLE `kode_kantor` ADD COLUMN `korwil` VARCHAR(20) DEFAULT NULL AFTER `nama_kantor`");
    }
    if (!columnExists($db, 'kode_kantor', 'is_active')) {
        $db->exec("ALTER TABLE `kode_kantor` ADD COLUMN `is_active` TINYINT(1) NOT NULL DEFAULT 1");
    }
}

if (tableExists($db, 'prospects') && !columnExists($db, 'prospects', 'closing_asset_purchase_method')) {
    $db->exec("ALTER TABLE `prospects` ADD COLUMN `closing_asset_purchase_method` ENUM('LELANG','CESSIE','LAINNYA') DEFAULT NULL AFTER `closing_buyer_name`");
}

if (tableExists($db, 'prospect_credit_pipeline_documents') && !columnExists($db, 'prospect_credit_pipeline_documents', 'file_type')) {
    $db->exec("ALTER TABLE `prospect_credit_pipeline_documents` ADD COLUMN `file_type` VARCHAR(30) DEFAULT NULL AFTER `file_url`");
}

if (tableExists($db, 'prospect_credit_pipelines')) {
    if (!columnExists($db, 'prospect_credit_pipelines', 'slik_checked')) {
        $db->exec("ALTER TABLE `prospect_credit_pipelines` ADD COLUMN `slik_checked` TINYINT(1) DEFAULT NULL AFTER `requested_loan_amount`");
    }
    if (!columnExists($db, 'prospect_credit_pipelines', 'planned_realization_date')) {
        $db->exec("ALTER TABLE `prospect_credit_pipelines` ADD COLUMN `planned_realization_date` DATE DEFAULT NULL AFTER `slik_checked`");
    }
    if (!columnExists($db, 'prospect_credit_pipelines', 'idep_number')) {
        $db->exec("ALTER TABLE `prospect_credit_pipelines` ADD COLUMN `idep_number` VARCHAR(50) DEFAULT NULL AFTER `planned_realization_date`");
    }
    if (!columnExists($db, 'prospect_credit_pipelines', 'idep_file_url')) {
        $db->exec("ALTER TABLE `prospect_credit_pipelines` ADD COLUMN `idep_file_url` VARCHAR(500) DEFAULT NULL AFTER `idep_number`");
    }
    if (!columnExists($db, 'prospect_credit_pipelines', 'realization_probability')) {
        $db->exec("ALTER TABLE `prospect_credit_pipelines` ADD COLUMN `realization_probability` TINYINT UNSIGNED DEFAULT NULL AFTER `idep_file_url`");
    }
}

if (tableExists($db, 'prospect_credit_pipeline_stages')) {
    if (!columnExists($db, 'prospect_credit_pipeline_stages', 'attachment_url')) {
        $db->exec("ALTER TABLE `prospect_credit_pipeline_stages` ADD COLUMN `attachment_url` VARCHAR(500) DEFAULT NULL AFTER `sla_counted`");
    }
    if (!columnExists($db, 'prospect_credit_pipeline_stages', 'attachment_type')) {
        $db->exec("ALTER TABLE `prospect_credit_pipeline_stages` ADD COLUMN `attachment_type` VARCHAR(30) DEFAULT NULL AFTER `attachment_url`");
    }
    if (!columnExists($db, 'prospect_credit_pipeline_stages', 'attachment_uploaded_at')) {
        $db->exec("ALTER TABLE `prospect_credit_pipeline_stages` ADD COLUMN `attachment_uploaded_at` DATETIME DEFAULT NULL AFTER `attachment_type`");
    }
    if (!columnExists($db, 'prospect_credit_pipeline_stages', 'analyst_employee_id')) {
        $db->exec("ALTER TABLE `prospect_credit_pipeline_stages` ADD COLUMN `analyst_employee_id` VARCHAR(20) DEFAULT NULL AFTER `attachment_uploaded_at`");
    }
}

$sql = file_get_contents(__DIR__ . '/create_tables_prospek.sql');
$db->exec($sql);

$creditWorkflowSql = file_get_contents(__DIR__ . '/create_tables_credit_workflow.sql');
$db->exec($creditWorkflowSql);

$collectionSql = file_get_contents(__DIR__ . '/create_tables_collection_ph.sql');
$db->exec($collectionSql);

$collectionVisitsSql = file_get_contents(__DIR__ . '/create_tables_collection_ph_visits.sql');
$db->exec($collectionVisitsSql);
if (tableExists($db, 'collection_ph_visits') && !columnExists($db, 'collection_ph_visits', 'telepon_orang_ditemui')) {
    $db->exec("ALTER TABLE `collection_ph_visits` ADD COLUMN `telepon_orang_ditemui` VARCHAR(30) DEFAULT NULL AFTER `orang_ditemui`");
}
if (tableExists($db, 'collection_ph_visits') && !columnExists($db, 'collection_ph_visits', 'nama_orang_ditemui')) {
    $db->exec("ALTER TABLE `collection_ph_visits` ADD COLUMN `nama_orang_ditemui` VARCHAR(150) DEFAULT NULL AFTER `orang_ditemui`");
}

require_once __DIR__ . '/run_migration_collection_visit_action_catalog.php';

echo "Migration Visitin OK\n";

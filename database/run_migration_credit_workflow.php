<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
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
$photoSqlPath = __DIR__ . '/create_tables_credit_followup_photos.sql';
$photoSql = file_get_contents($photoSqlPath);
if (!is_string($photoSql) || trim($photoSql) === '') throw new RuntimeException('Schema foto follow-up tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $photoSql))) as $statement) $db->exec($statement);
$analysisSqlPath = __DIR__ . '/create_tables_credit_pipeline_analysis.sql';
$analysisSql = file_get_contents($analysisSqlPath);
if (!is_string($analysisSql) || trim($analysisSql) === '') throw new RuntimeException('Schema hasil analisis pipeline tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $analysisSql))) as $statement) $db->exec($statement);
$committeeSqlPath = __DIR__ . '/create_tables_credit_pipeline_committee.sql';
$committeeSql = file_get_contents($committeeSqlPath);
if (!is_string($committeeSql) || trim($committeeSql) === '') throw new RuntimeException('Schema hasil komite pipeline tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $committeeSql))) as $statement) $db->exec($statement);
$realizationSql = file_get_contents(__DIR__ . '/create_tables_credit_realization_matches.sql');
if (!is_string($realizationSql) || trim($realizationSql) === '') throw new RuntimeException('Schema pencocokan realisasi kredit tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $realizationSql))) as $statement) $db->exec($statement);
$realizationSettingsSql = file_get_contents(__DIR__ . '/create_tables_credit_realization_settings.sql');
if (!is_string($realizationSettingsSql) || trim($realizationSettingsSql) === '') throw new RuntimeException('Schema pengaturan realisasi kredit tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $realizationSettingsSql))) as $statement) $db->exec($statement);
$decisionSqlPath = __DIR__ . '/create_tables_credit_pipeline_decisions.sql';
$decisionSql = file_get_contents($decisionSqlPath);
if (!is_string($decisionSql) || trim($decisionSql) === '') throw new RuntimeException('Schema keputusan pipeline tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $decisionSql))) as $statement) $db->exec($statement);

$columns = [
    'referral_reason' => 'TEXT DEFAULT NULL',
    'estimated_loan_amount' => 'DECIMAL(20,2) DEFAULT NULL',
    'survey_completed_at' => 'DATETIME DEFAULT NULL',
    'survey_completed_by' => 'VARCHAR(20) DEFAULT NULL',
    'realization_account_no' => 'VARCHAR(50) DEFAULT NULL',
    'realization_checked_at' => 'DATETIME DEFAULT NULL',
];
$columnExists = $db->prepare(
    'SELECT COUNT(*) FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME = :column_name'
);
foreach ($columns as $column => $definition) {
    $columnExists->execute([':table_name' => 'credit_referrals', ':column_name' => $column]);
    if ((int) $columnExists->fetchColumn() === 0) {
        $db->exec("ALTER TABLE `credit_referrals` ADD COLUMN `{$column}` {$definition}");
        fwrite(STDOUT, "Kolom ditambahkan: credit_referrals.{$column}\n");
    }
}

$followUpColumns = [
    'interest_status' => 'VARCHAR(24) DEFAULT NULL AFTER `result`',
    'product_name' => 'VARCHAR(150) DEFAULT NULL AFTER `interest_status`',
    'agreement_status' => 'VARCHAR(24) DEFAULT NULL AFTER `product_name`',
    'requested_amount' => 'DECIMAL(20,2) DEFAULT NULL AFTER `agreement_status`',
    'pipeline_issue' => 'TEXT DEFAULT NULL AFTER `requested_amount`',
];
foreach ($followUpColumns as $column => $definition) {
    $columnExists->execute([':table_name' => 'credit_referral_followups', ':column_name' => $column]);
    if ((int) $columnExists->fetchColumn() === 0) {
        $db->exec("ALTER TABLE `credit_referral_followups` ADD COLUMN `{$column}` {$definition}");
        fwrite(STDOUT, "Kolom ditambahkan: credit_referral_followups.{$column}\n");
    }
}

fwrite(STDOUT, "Tabel workflow Kredit siap di database {$databaseName}.\n");

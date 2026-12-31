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
$photoSql = file_get_contents(__DIR__ . '/create_tables_credit_followup_photos.sql');
if (!is_string($photoSql) || trim($photoSql) === '') throw new RuntimeException('Schema foto follow-up tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $photoSql))) as $statement) $db->exec($statement);
$analysisSql = file_get_contents(__DIR__ . '/create_tables_credit_pipeline_analysis.sql');
if (!is_string($analysisSql) || trim($analysisSql) === '') throw new RuntimeException('Schema hasil analisis pipeline tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $analysisSql))) as $statement) $db->exec($statement);
$committeeSql = file_get_contents(__DIR__ . '/create_tables_credit_pipeline_committee.sql');
if (!is_string($committeeSql) || trim($committeeSql) === '') throw new RuntimeException('Schema hasil komite pipeline tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $committeeSql))) as $statement) $db->exec($statement);
$decisionSql = file_get_contents(__DIR__ . '/create_tables_credit_pipeline_decisions.sql');
if (!is_string($decisionSql) || trim($decisionSql) === '') throw new RuntimeException('Schema keputusan pipeline tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $decisionSql))) as $statement) $db->exec($statement);
$realizationSql = file_get_contents(__DIR__ . '/create_tables_credit_realization_matches.sql');
if (!is_string($realizationSql) || trim($realizationSql) === '') throw new RuntimeException('Schema pencocokan realisasi kredit tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $realizationSql))) as $statement) $db->exec($statement);
$realizationSettingsSql = file_get_contents(__DIR__ . '/create_tables_credit_realization_settings.sql');
if (!is_string($realizationSettingsSql) || trim($realizationSettingsSql) === '') throw new RuntimeException('Schema pengaturan realisasi kredit tidak dapat dibaca.');
foreach (array_filter(array_map('trim', explode(';', $realizationSettingsSql))) as $statement) $db->exec($statement);
$column = $db->prepare("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_referral_followups' AND COLUMN_NAME = 'requested_amount'");
$column->execute();
if (!(int)$column->fetchColumn()) $db->exec('ALTER TABLE credit_referral_followups ADD COLUMN requested_amount DECIMAL(20,2) DEFAULT NULL AFTER agreement_status');
$followupColumns = [
    'pipeline_issue' => 'TEXT DEFAULT NULL AFTER `requested_amount`',
];
$columnExists = $db->prepare("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_referral_followups' AND COLUMN_NAME = :column_name");
foreach ($followupColumns as $name => $definition) {
    $columnExists->execute([':column_name' => $name]);
    if (!(int)$columnExists->fetchColumn()) $db->exec("ALTER TABLE credit_referral_followups ADD COLUMN `{$name}` {$definition}");
}
$referralColumnExists = $db->prepare("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'credit_referrals' AND COLUMN_NAME = :column_name");
foreach (['survey_completed_at' => 'DATETIME DEFAULT NULL', 'survey_completed_by' => 'VARCHAR(20) DEFAULT NULL'] as $name => $definition) {
    $referralColumnExists->execute([':column_name' => $name]);
    if (!(int)$referralColumnExists->fetchColumn()) $db->exec("ALTER TABLE credit_referrals ADD COLUMN `{$name}` {$definition}");
}
foreach (['realization_account_no' => 'VARCHAR(50) DEFAULT NULL', 'realization_checked_at' => 'DATETIME DEFAULT NULL'] as $name => $definition) {
    $referralColumnExists->execute([':column_name' => $name]);
    if (!(int)$referralColumnExists->fetchColumn()) $db->exec("ALTER TABLE credit_referrals ADD COLUMN `{$name}` {$definition}");
}
fwrite(STDOUT, "Tabel pengumpulan berkas, foto follow-up, fase survei, hasil analisis/komite, dan pencocokan realisasi kredit siap di database {$databaseName}. Data lama tidak diubah.\n");

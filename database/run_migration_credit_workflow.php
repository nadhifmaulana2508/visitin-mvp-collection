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

$columns = [
    'referral_reason' => 'TEXT DEFAULT NULL',
    'estimated_loan_amount' => 'DECIMAL(20,2) DEFAULT NULL',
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
];
foreach ($followUpColumns as $column => $definition) {
    $columnExists->execute([':table_name' => 'credit_referral_followups', ':column_name' => $column]);
    if ((int) $columnExists->fetchColumn() === 0) {
        $db->exec("ALTER TABLE `credit_referral_followups` ADD COLUMN `{$column}` {$definition}");
        fwrite(STDOUT, "Kolom ditambahkan: credit_referral_followups.{$column}\n");
    }
}

fwrite(STDOUT, "Tabel workflow Kredit siap di database {$databaseName}.\n");

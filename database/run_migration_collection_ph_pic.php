<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/config/database.php';

$host = strtolower(trim((string) env('DB_HOST', 'localhost')));
$databaseName = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
if (!in_array($host, ['localhost', '127.0.0.1', '::1'], true)
    || !str_contains(strtolower($databaseName), 'local')) {
    throw new RuntimeException('Migrasi PIC PH hanya boleh dijalankan pada database lokal.');
}

$db = Database::getDpk();
$db->exec(
    'CREATE TABLE IF NOT EXISTS `collection_ph_debtor_pic` (
        `kode_kantor` VARCHAR(10) NOT NULL,
        `nomor_rekening` VARCHAR(50) NOT NULL,
        `employee_id` VARCHAR(40) NOT NULL,
        `employee_name` VARCHAR(255) NOT NULL,
        `employee_job_position` VARCHAR(255) DEFAULT NULL,
        `assigned_by_employee_id` VARCHAR(40) NOT NULL,
        `assigned_by_name` VARCHAR(255) NOT NULL,
        `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (`kode_kantor`, `nomor_rekening`),
        KEY `idx_collection_ph_debtor_pic_employee` (`kode_kantor`, `employee_id`),
        KEY `idx_collection_ph_debtor_pic_employee_global` (`employee_id`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
);

$check = $db->prepare(
    'SELECT COUNT(*) FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name'
);
$check->execute([':table_name' => 'collection_ph_debtor_pic']);
if ((int) $check->fetchColumn() !== 1) {
    throw new RuntimeException('Tabel mapping PIC PH gagal dibuat.');
}

echo "Tabel collection_ph_debtor_pic siap pada database lokal.\n";

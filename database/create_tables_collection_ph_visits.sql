-- Local Visitin PH visit history. This table belongs to the Visitin database;
-- it does not write to or depend on the Monbis API.
CREATE TABLE IF NOT EXISTS `collection_ph_visits` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `ph_account_id` BIGINT UNSIGNED NOT NULL,
    `nomor_rekening` VARCHAR(50) NOT NULL,
    `nama_nasabah` VARCHAR(255) DEFAULT NULL,
    `kode_kantor` VARCHAR(10) NOT NULL,
    `created_by_employee_id` VARCHAR(40) NOT NULL,
    `created_by_name` VARCHAR(255) NOT NULL,
    `kode_tindakan` VARCHAR(3) NOT NULL,
    `jenis_tindakan` VARCHAR(20) NOT NULL,
    `lokasi_tindakan` VARCHAR(30) NOT NULL,
    `orang_ditemui` VARCHAR(30) NOT NULL,
    `nominal_janji` DECIMAL(18,2) DEFAULT NULL,
    `tanggal_janji` DATE DEFAULT NULL,
    `keterangan` TEXT NOT NULL,
    `latitude` DECIMAL(10,7) DEFAULT NULL,
    `longitude` DECIMAL(10,7) DEFAULT NULL,
    `foto_mime_type` VARCHAR(30) DEFAULT NULL,
    `foto_data` MEDIUMBLOB DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_collection_ph_visits_account_date` (`ph_account_id`, `created_at`),
    KEY `idx_collection_ph_visits_scope_date` (`kode_kantor`, `created_at`),
    KEY `idx_collection_ph_visits_dashboard_recent` (`created_at`, `id`),
    KEY `idx_collection_ph_visits_employee` (`created_by_employee_id`, `created_at`),
    KEY `idx_collection_ph_visits_action` (`kode_tindakan`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Reference catalog for Visitin Collection visit action codes.
-- The contact group is derived from the selected action code.
CREATE TABLE IF NOT EXISTS `collection_visit_action_catalog` (
    `kode_tindakan` VARCHAR(3) NOT NULL,
    `nama_tindakan` VARCHAR(160) NOT NULL,
    `status_kunjungan` ENUM('contacted', 'non_contacted') NOT NULL,
    `urutan` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`kode_tindakan`),
    KEY `idx_collection_visit_action_status` (`status_kunjungan`, `is_active`, `urutan`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

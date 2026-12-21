-- Local Visitin PH source data imported from the "KONSOL POTENSI PH (UNHANDLE)" sheet.
-- Keep source row provenance so a workbook can be safely imported again.
CREATE TABLE IF NOT EXISTS `collection_ph_unhandled` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `kode_kantor` VARCHAR(10) DEFAULT NULL,
    `nama_kantor` VARCHAR(255) DEFAULT NULL,
    `nomor_rekening` VARCHAR(50) DEFAULT NULL,
    `cif` VARCHAR(50) DEFAULT NULL,
    `nomor_rekening_lama` VARCHAR(50) DEFAULT NULL,
    `nama_nasabah` VARCHAR(255) DEFAULT NULL,
    `alamat` TEXT DEFAULT NULL,
    `desa` VARCHAR(150) DEFAULT NULL,
    `kecamatan` VARCHAR(150) DEFAULT NULL,
    `kabupaten_kota` VARCHAR(150) DEFAULT NULL,
    `kode_propinsi` VARCHAR(20) DEFAULT NULL,
    `tanggal_hapus_buku` DATE DEFAULT NULL,
    `plafond` DECIMAL(20,2) DEFAULT NULL,
    `jumlah_hapus_buku` DECIMAL(20,2) DEFAULT NULL,
    `jumlah_debius` DECIMAL(20,2) DEFAULT NULL,
    `jumlah_ditagih` DECIMAL(20,2) DEFAULT NULL,
    `saldo_debius` DECIMAL(20,2) DEFAULT NULL,
    `akumulasi_angsuran_sd_bulan_lalu` DECIMAL(20,2) DEFAULT NULL,
    `jumlah_angsuran_bulan_ini` DECIMAL(20,2) DEFAULT NULL,
    `saldo_hapus_buku` DECIMAL(20,2) DEFAULT NULL,
    `nasabah_potensi_bayar` VARCHAR(100) DEFAULT NULL,
    `source_file_name` VARCHAR(255) NOT NULL,
    `source_sha256` CHAR(64) NOT NULL,
    `source_sheet` VARCHAR(120) NOT NULL,
    `source_row` INT UNSIGNED NOT NULL,
    `created` DATE NOT NULL DEFAULT '2026-11-30',
    `is_current` TINYINT(1) NOT NULL DEFAULT 1,
    `imported_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_collection_ph_source_row` (`source_sha256`, `source_sheet`, `source_row`),
    UNIQUE KEY `uq_collection_ph_snapshot_account` (`created`, `kode_kantor`, `nomor_rekening`),
    KEY `idx_collection_ph_dashboard_snapshot` (`created`, `is_current`, `kode_kantor`, `source_row`),
    KEY `idx_collection_ph_snapshot_page` (`created`, `is_current`, `source_row`),
    KEY `idx_collection_ph_account` (`nomor_rekening`),
    KEY `idx_collection_ph_account_snapshot` (`nomor_rekening`, `created`, `is_current`),
    KEY `idx_collection_ph_branch` (`kode_kantor`),
    KEY `idx_collection_ph_cif` (`cif`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `collection_ph_savings_accounts` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `ph_account_id` BIGINT UNSIGNED NOT NULL,
    `nomor_rekening_tabungan` VARCHAR(50) NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_collection_ph_savings_account` (`ph_account_id`, `nomor_rekening_tabungan`),
    KEY `idx_collection_ph_savings_account` (`nomor_rekening_tabungan`),
    CONSTRAINT `fk_collection_ph_savings_account`
        FOREIGN KEY (`ph_account_id`) REFERENCES `collection_ph_unhandled` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `collection_ph_amount_call_cache_sets` (
    `cache_key` CHAR(64) NOT NULL,
    `closing_date` DATE NOT NULL,
    `actual_date` DATE NOT NULL,
    `kode_kantor_json` TEXT NOT NULL,
    `fetched_at` DATETIME NOT NULL,
    PRIMARY KEY (`cache_key`),
    KEY `idx_collection_ph_amount_call_cache_dates` (`closing_date`, `actual_date`, `fetched_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `collection_ph_amount_call_cache_items` (
    `cache_key` CHAR(64) NOT NULL,
    `kode_kantor` VARCHAR(10) NOT NULL,
    `no_rekening` VARCHAR(50) NOT NULL,
    `amount_call` DECIMAL(20,2) NOT NULL DEFAULT 0,
    `last_payment_date` DATE DEFAULT NULL,
    `last_payment_amount` DECIMAL(20,2) DEFAULT NULL,
    PRIMARY KEY (`cache_key`, `kode_kantor`, `no_rekening`),
    KEY `idx_collection_ph_amount_call_office_account` (`kode_kantor`, `no_rekening`),
    CONSTRAINT `fk_collection_ph_amount_call_cache_set`
        FOREIGN KEY (`cache_key`) REFERENCES `collection_ph_amount_call_cache_sets` (`cache_key`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- PH debtors are assigned locally to an active employee in the same office.
-- The office + account pair keeps the PIC stable across PH snapshots.
CREATE TABLE IF NOT EXISTS `collection_ph_debtor_pic` (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- DPK accounts are kept separate from employee PIC assignments.
-- The office code is the first three digits of the account number in the DPK workbook.
CREATE TABLE IF NOT EXISTS `collection_ph_dpk_accounts` (
    `kode_kantor` VARCHAR(10) NOT NULL,
    `nomor_rekening` VARCHAR(50) NOT NULL,
    `source_file_name` VARCHAR(255) NOT NULL,
    `imported_by_employee_id` VARCHAR(40) NOT NULL,
    `imported_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`kode_kantor`, `nomor_rekening`),
    KEY `idx_collection_ph_dpk_account` (`nomor_rekening`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

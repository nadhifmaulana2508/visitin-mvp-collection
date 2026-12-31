CREATE TABLE IF NOT EXISTS `credit_referral_realization_matches` (
    `referral_id` BIGINT UNSIGNED NOT NULL,
    `kode_kantor` VARCHAR(10) NOT NULL,
    `no_rekening` VARCHAR(50) NOT NULL,
    `kode_trans` VARCHAR(10) NOT NULL,
    `tanggal_realisasi` DATE DEFAULT NULL,
    `tgl_trans` DATETIME NOT NULL,
    `realisasi_pokok` DECIMAL(20,2) DEFAULT NULL,
    `kode_produk` VARCHAR(50) DEFAULT NULL,
    `nama_produk` VARCHAR(150) DEFAULT NULL,
    `nama_ao` VARCHAR(200) DEFAULT NULL,
    `id_peg` VARCHAR(20) DEFAULT NULL,
    `matched_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`referral_id`),
    KEY `idx_credit_realization_account` (`kode_kantor`, `no_rekening`, `tgl_trans`),
    CONSTRAINT `fk_credit_realization_referral` FOREIGN KEY (`referral_id`) REFERENCES `credit_referrals` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

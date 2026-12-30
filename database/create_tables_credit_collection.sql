CREATE TABLE IF NOT EXISTS `credit_product_requirements` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `product_id` BIGINT UNSIGNED NOT NULL,
    `requirement_name` VARCHAR(150) NOT NULL,
    `requirement_type` ENUM('BERKAS','DATA') NOT NULL DEFAULT 'BERKAS',
    `guidance` VARCHAR(500) DEFAULT NULL,
    `is_required` TINYINT(1) NOT NULL DEFAULT 1,
    `sort_order` INT NOT NULL DEFAULT 0,
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_by` VARCHAR(20) DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_credit_product_requirements_product` (`product_id`, `is_active`, `sort_order`),
    CONSTRAINT `fk_credit_product_requirements_product` FOREIGN KEY (`product_id`) REFERENCES `credit_products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_referral_collection_items` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `referral_id` BIGINT UNSIGNED NOT NULL,
    `source_requirement_id` BIGINT UNSIGNED DEFAULT NULL,
    `requirement_name` VARCHAR(150) NOT NULL,
    `requirement_type` ENUM('BERKAS','DATA') NOT NULL DEFAULT 'BERKAS',
    `guidance` VARCHAR(500) DEFAULT NULL,
    `is_required` TINYINT(1) NOT NULL DEFAULT 1,
    `item_status` ENUM('BELUM_DIMINTA','DIMINTA','DITERIMA','VALID','PERLU_PERBAIKAN','TIDAK_BERLAKU') NOT NULL DEFAULT 'BELUM_DIMINTA',
    `value_text` TEXT DEFAULT NULL,
    `file_path` VARCHAR(500) DEFAULT NULL,
    `file_name` VARCHAR(255) DEFAULT NULL,
    `ao_note` TEXT DEFAULT NULL,
    `review_note` TEXT DEFAULT NULL,
    `updated_by` VARCHAR(20) DEFAULT NULL,
    `updated_at` DATETIME DEFAULT NULL,
    `reviewed_by` VARCHAR(20) DEFAULT NULL,
    `reviewed_at` DATETIME DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_credit_collection_referral` (`referral_id`, `id`),
    CONSTRAINT `fk_credit_collection_referral` FOREIGN KEY (`referral_id`) REFERENCES `credit_referrals` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_referral_collection_packages` (
    `referral_id` BIGINT UNSIGNED NOT NULL,
    `product_id` BIGINT UNSIGNED DEFAULT NULL,
    `product_name` VARCHAR(150) NOT NULL,
    `requested_amount` DECIMAL(20,2) DEFAULT NULL,
    `submitted_at` DATETIME DEFAULT NULL,
    `submitted_by` VARCHAR(20) DEFAULT NULL,
    `returned_at` DATETIME DEFAULT NULL,
    `return_note` TEXT DEFAULT NULL,
    `approved_at` DATETIME DEFAULT NULL,
    `approved_by` VARCHAR(20) DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`referral_id`),
    CONSTRAINT `fk_credit_collection_package_referral` FOREIGN KEY (`referral_id`) REFERENCES `credit_referrals` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

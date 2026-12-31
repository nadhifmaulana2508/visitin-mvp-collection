CREATE TABLE IF NOT EXISTS `credit_realization_settings` (
    `id` TINYINT UNSIGNED NOT NULL PRIMARY KEY,
    `mode` VARCHAR(16) NOT NULL DEFAULT 'UJI_COBA',
    `updated_by` VARCHAR(20) DEFAULT NULL,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_realization_mode_audit` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    `mode` VARCHAR(16) NOT NULL,
    `changed_by` VARCHAR(20) NOT NULL,
    `changed_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY `idx_credit_realization_mode_audit_changed_at` (`changed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `credit_realization_settings` (`id`, `mode`) VALUES (1, 'UJI_COBA');

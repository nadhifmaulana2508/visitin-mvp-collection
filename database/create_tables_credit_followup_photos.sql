CREATE TABLE IF NOT EXISTS `credit_referral_followup_photos` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `referral_id` BIGINT UNSIGNED NOT NULL,
    `follow_up_id` BIGINT UNSIGNED NOT NULL,
    `file_path` VARCHAR(255) NOT NULL,
    `file_name` VARCHAR(255) NOT NULL,
    `created_by` VARCHAR(20) NOT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    INDEX `idx_credit_followup_photos_referral` (`referral_id`),
    INDEX `idx_credit_followup_photos_followup` (`follow_up_id`),
    CONSTRAINT `fk_credit_followup_photos_referral`
        FOREIGN KEY (`referral_id`) REFERENCES `credit_referrals` (`id`) ON DELETE CASCADE,
    CONSTRAINT `fk_credit_followup_photos_followup`
        FOREIGN KEY (`follow_up_id`) REFERENCES `credit_referral_followups` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

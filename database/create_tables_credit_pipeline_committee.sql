CREATE TABLE IF NOT EXISTS `credit_referral_pipeline_committees` (
    `referral_id` BIGINT UNSIGNED NOT NULL,
    `file_path` VARCHAR(500) NOT NULL,
    `file_name` VARCHAR(255) NOT NULL,
    `mime_type` VARCHAR(100) NOT NULL,
    `committee_note` TEXT DEFAULT NULL,
    `uploaded_by` VARCHAR(20) NOT NULL,
    `uploaded_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`referral_id`),
    CONSTRAINT `fk_credit_pipeline_committee_referral` FOREIGN KEY (`referral_id`) REFERENCES `credit_referrals` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `credit_referral_pipeline_decisions` (
    `referral_id` BIGINT UNSIGNED NOT NULL,
    `phase` ENUM('ANALISIS','KOMITE') NOT NULL,
    `decision` ENUM('LOLOS','TIDAK_LOLOS') NOT NULL,
    `decided_by` VARCHAR(20) NOT NULL,
    `decided_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`referral_id`, `phase`),
    KEY `idx_credit_pipeline_decisions_phase` (`phase`, `decision`, `decided_at`),
    CONSTRAINT `fk_credit_pipeline_decisions_referral` FOREIGN KEY (`referral_id`) REFERENCES `credit_referrals` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `credit_referral_pipeline_decisions` (`referral_id`, `phase`, `decision`, `decided_by`, `decided_at`)
SELECT `referral_id`, 'ANALISIS', 'LOLOS', `uploaded_by`, `uploaded_at`
FROM `credit_referral_pipeline_analyses`;

INSERT IGNORE INTO `credit_referral_pipeline_decisions` (`referral_id`, `phase`, `decision`, `decided_by`, `decided_at`)
SELECT `referral_id`, 'KOMITE', 'LOLOS', `uploaded_by`, `uploaded_at`
FROM `credit_referral_pipeline_committees`;

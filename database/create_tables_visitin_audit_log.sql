CREATE TABLE IF NOT EXISTS `visitin_audit_log` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_employee_id` VARCHAR(30) NOT NULL,
  `actor_name` VARCHAR(160) NOT NULL,
  `event_key` VARCHAR(80) NOT NULL,
  `entity_type` VARCHAR(80) NOT NULL,
  `entity_id` VARCHAR(100) DEFAULT NULL,
  `summary` VARCHAR(255) NOT NULL,
  `metadata_json` JSON DEFAULT NULL,
  `created_at` DATETIME NOT NULL COMMENT 'Waktu lokal Asia/Jakarta (WIB)',
  PRIMARY KEY (`id`),
  KEY `idx_visitin_audit_created` (`created_at`, `id`),
  KEY `idx_visitin_audit_actor_created` (`actor_employee_id`, `created_at`),
  KEY `idx_visitin_audit_event_created` (`event_key`, `created_at`),
  KEY `idx_visitin_audit_entity` (`entity_type`, `entity_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

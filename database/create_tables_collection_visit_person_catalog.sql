CREATE TABLE IF NOT EXISTS collection_visit_person_catalog (
    person_code VARCHAR(60) NOT NULL,
    person_label VARCHAR(120) NOT NULL,
    person_hint VARCHAR(255) DEFAULT NULL,
    urutan SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (person_code),
    UNIQUE KEY uq_collection_visit_person_label (person_label),
    KEY idx_collection_visit_person_active_order (is_active, urutan)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

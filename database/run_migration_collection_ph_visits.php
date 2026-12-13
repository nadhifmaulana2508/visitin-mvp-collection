<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/config/database.php';

$sql = file_get_contents(__DIR__ . '/create_tables_collection_ph_visits.sql');
if (!is_string($sql) || trim($sql) === '') {
    throw new RuntimeException('Schema kunjungan PH tidak dapat dibaca.');
}

Database::getDpk()->exec($sql);
require_once __DIR__ . '/run_migration_collection_visit_action_catalog.php';
echo "Migration kunjungan PH berhasil\n";

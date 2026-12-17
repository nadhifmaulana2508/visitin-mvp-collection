<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/config/database.php';

$db = Database::getVisitin();
$databaseName = (string) $db->query('SELECT DATABASE()')->fetchColumn();
$configuredDatabase = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
if ($databaseName === ''
    || $databaseName !== $configuredDatabase
    || !str_contains(strtolower($databaseName), 'visitin')
    || str_contains(strtolower($databaseName), 'monbis')) {
    throw new RuntimeException('Migrasi katalog tindakan dibatalkan: koneksi bukan database Visitin yang dikonfigurasi.');
}

$sql = file_get_contents(__DIR__ . '/create_tables_collection_visit_action_catalog.sql');
if (!is_string($sql) || trim($sql) === '') {
    throw new RuntimeException('Schema katalog tindakan tidak dapat dibaca.');
}

// The action catalog is managed in the target database. Migrations may create
// its schema, but must never seed or overwrite catalog rows.
$db->exec($sql);
echo "Schema katalog tindakan Collection siap; data katalog yang ada dipertahankan tanpa seed default.\n";

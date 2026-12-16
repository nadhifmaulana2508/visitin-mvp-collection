<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/config/database.php';

$db = Database::getVisitin();
$databaseName = (string) $db->query('SELECT DATABASE()')->fetchColumn();
$configuredDatabase = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
if ($databaseName === ''
    || $databaseName !== $configuredDatabase
    || !str_contains(strtolower($databaseName), 'visitin')
    || str_contains(strtolower($databaseName), 'monbis')) {
    throw new RuntimeException('Migrasi katalog orang ditemui dibatalkan: koneksi bukan database Visitin yang dikonfigurasi.');
}

$sql = file_get_contents(__DIR__ . '/create_tables_collection_visit_person_catalog.sql');
if (!is_string($sql) || trim($sql) === '') {
    throw new RuntimeException('Schema katalog orang ditemui tidak dapat dibaca.');
}
$db->exec($sql);

$db->exec("CREATE TABLE IF NOT EXISTS visitin_schema_migrations (
    migration_key VARCHAR(120) NOT NULL PRIMARY KEY,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
$migrationKey = 'collection_visit_person_catalog_v1';
$migrationCheck = $db->prepare('SELECT 1 FROM visitin_schema_migrations WHERE migration_key = :migration_key LIMIT 1');
$migrationCheck->execute(['migration_key' => $migrationKey]);
if ($migrationCheck->fetchColumn()) {
    echo "Katalog orang ditemui sudah pernah disiapkan; data tidak ditulis ulang.\n";
    return;
}

$existingCount = (int) $db->query('SELECT COUNT(*) FROM collection_visit_person_catalog')->fetchColumn();
$people = [
    ['DEBITUR', 'Debitur', null, 1],
    ['IBU', 'Ibu', null, 2],
    ['BAPAK', 'Bapak', null, 3],
    ['PASANGAN', 'Pasangan', null, 4],
    ['TETANGGA', 'Tetangga', null, 5],
    ['TIDAK_ADA', 'Tidak Ada', null, 6],
    ['KERABAT_FAMILI', 'Kerabat/Famili', null, 7],
    ['PEMILIK_AGUNAN', 'Pemilik Agunan', 'Pemilik agunan dapat berbeda dengan debitur.', 8],
];

$db->beginTransaction();
try {
    $claimMigration = $db->prepare('INSERT IGNORE INTO visitin_schema_migrations (migration_key) VALUES (:migration_key)');
    $claimMigration->execute(['migration_key' => $migrationKey]);
    if ($claimMigration->rowCount() === 1 && $existingCount === 0) {
        $insert = $db->prepare('INSERT INTO collection_visit_person_catalog
            (person_code, person_label, person_hint, urutan, is_active)
            VALUES (:person_code, :person_label, :person_hint, :urutan, 1)');
        foreach ($people as [$code, $label, $hint, $order]) {
            $insert->execute([
                'person_code' => $code,
                'person_label' => $label,
                'person_hint' => $hint,
                'urutan' => $order,
            ]);
        }
    }
    $db->commit();
} catch (Throwable $error) {
    if ($db->inTransaction()) $db->rollBack();
    throw $error;
}

echo $existingCount > 0
    ? "Katalog orang ditemui sudah berisi data; isi dipertahankan tanpa ditulis ulang.\n"
    : 'Katalog orang ditemui disiapkan sekali di ' . $databaseName . ' (' . count($people) . " pilihan)\n";

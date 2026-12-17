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
$existingCount = (int) $db->query('SELECT COUNT(*) FROM collection_visit_person_catalog')->fetchColumn();
$initialPeople = [
    ['DEBITUR', 'Debitur', null, 1],
    ['IBU', 'Ibu', null, 2],
    ['BAPAK', 'Bapak', null, 3],
    ['PASANGAN', 'Pasangan', null, 4],
    ['TETANGGA', 'Tetangga', null, 5],
    ['TIDAK_ADA', 'Tidak Ada', null, 6],
];
$additionalPeople = [
    ['KERABAT_FAMILI', 'Kerabat/Famili', null, 7],
    ['PEMILIK_AGUNAN', 'Pemilik Agunan', 'Pemilik agunan sebelumnya bisa jadi orang lain.', 8],
];

$db->beginTransaction();
try {
    $claimMigration = $db->prepare('INSERT IGNORE INTO visitin_schema_migrations (migration_key) VALUES (:migration_key)');
    $claimMigration->execute(['migration_key' => $migrationKey]);
    $isFirstMigrationRun = $claimMigration->rowCount() === 1;
    $insert = $db->prepare('INSERT IGNORE INTO collection_visit_person_catalog
            (person_code, person_label, person_hint, urutan, is_active)
            VALUES (:person_code, :person_label, :person_hint, :urutan, 1)');

    // Seed the original defaults only on an empty first install. This keeps
    // existing server-managed catalog rows and active states unchanged.
    if ($isFirstMigrationRun && $existingCount === 0) {
        foreach ($initialPeople as [$code, $label, $hint, $order]) {
            $insert->execute([
                'person_code' => $code,
                'person_label' => $label,
                'person_hint' => $hint,
                'urutan' => $order,
            ]);
        }
    }

    // These two options were added after v1 had run on some servers. Ensure
    // they exist on every build without replacing any server-side edits.
    foreach ($additionalPeople as [$code, $label, $hint, $order]) {
        $insert->execute([
            'person_code' => $code,
            'person_label' => $label,
            'person_hint' => $hint,
            'urutan' => $order,
        ]);
    }

    $db->commit();
} catch (Throwable $error) {
    if ($db->inTransaction()) $db->rollBack();
    throw $error;
}

echo $isFirstMigrationRun && $existingCount === 0
    ? 'Katalog orang ditemui disiapkan di ' . $databaseName . ' (' . (count($initialPeople) + count($additionalPeople)) . " pilihan)\n"
    : "Katalog orang ditemui diperiksa; opsi Kerabat/Famili dan Pemilik Agunan dipastikan ada tanpa menimpa data server.\n";

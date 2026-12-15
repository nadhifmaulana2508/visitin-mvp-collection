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
    throw new RuntimeException('Migrasi katalog tindakan dibatalkan: koneksi bukan database Visitin yang dikonfigurasi.');
}

$sql = file_get_contents(__DIR__ . '/create_tables_collection_visit_action_catalog.sql');
if (!is_string($sql) || trim($sql) === '') {
    throw new RuntimeException('Schema katalog tindakan tidak dapat dibaca.');
}
$db->exec($sql);

// This is reference data, not build-time refresh data. Record the catalog
// version so repeated builds do not rewrite these rows on every run.
$db->exec("CREATE TABLE IF NOT EXISTS visitin_schema_migrations (
    migration_key VARCHAR(120) NOT NULL PRIMARY KEY,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
$migrationKey = 'collection_visit_action_catalog_v1';
$migrationCheck = $db->prepare('SELECT 1 FROM visitin_schema_migrations WHERE migration_key = :migration_key LIMIT 1');
$migrationCheck->execute(['migration_key' => $migrationKey]);
if ($migrationCheck->fetchColumn()) {
    echo "Katalog tindakan Collection sudah pernah disiapkan; data tidak ditulis ulang.\n";
    return;
}
$existingActionCount = (int) $db->query('SELECT COUNT(*) FROM collection_visit_action_catalog')->fetchColumn();

$actions = [
    ['ALM', 'Almarhum', 'contacted', 1],
    ['PBD', 'Pasang Badan', 'contacted', 2],
    ['KSS', 'Kasus', 'contacted', 3],
    ['BCN', 'Bencana', 'contacted', 4],
    ['SKT', 'Sakit', 'contacted', 5],
    ['JJA', 'Janji Jual Aset', 'contacted', 6],
    ['JJJ', 'Janji Jual Jaminan', 'contacted', 7],
    ['RES', 'Restruktur', 'contacted', 8],
    ['HPR', 'Proses Hukum', 'contacted', 9],
    ['PTP', 'Promise to Pay', 'contacted', 10],
    ['PET', 'Pick up Promise Taken', 'contacted', 11],
    ['PPK', 'Pick up Payment Collected', 'contacted', 12],
    ['LNS', 'Pelunasan', 'contacted', 13],
    ['FRD', 'Fraud', 'non_contacted', 1],
    ['ARA', 'Alamat Salah sejak Awal', 'non_contacted', 2],
    ['CRA', 'Cerai', 'non_contacted', 3],
    ['PHD', 'Pindah', 'non_contacted', 4],
    ['RKS', 'Rumah Kosong', 'non_contacted', 5],
    ['SKP', 'Skip', 'non_contacted', 6],
];

$db->beginTransaction();
try {
    $claimMigration = $db->prepare('INSERT IGNORE INTO visitin_schema_migrations (migration_key) VALUES (:migration_key)');
    $claimMigration->execute(['migration_key' => $migrationKey]);
    if ($claimMigration->rowCount() === 1 && $existingActionCount === 0) {
        $insert = $db->prepare('INSERT INTO collection_visit_action_catalog
            (kode_tindakan, nama_tindakan, status_kunjungan, urutan, is_active)
            VALUES (:kode_tindakan, :nama_tindakan, :status_kunjungan, :urutan, 1)
            ON DUPLICATE KEY UPDATE nama_tindakan = VALUES(nama_tindakan),
                status_kunjungan = VALUES(status_kunjungan), urutan = VALUES(urutan), is_active = 1');

        foreach ($actions as [$code, $label, $status, $order]) {
            $insert->execute([
                'kode_tindakan' => $code,
                'nama_tindakan' => $label,
                'status_kunjungan' => $status,
                'urutan' => $order,
            ]);
        }
    }
    $db->commit();
} catch (Throwable $error) {
    if ($db->inTransaction()) $db->rollBack();
    throw $error;
}

echo $existingActionCount > 0
    ? "Katalog tindakan Collection sudah berisi data; isi dipertahankan tanpa ditulis ulang.\n"
    : 'Katalog tindakan Collection disiapkan sekali di ' . $databaseName . ' (' . count($actions) . " kode)\n";

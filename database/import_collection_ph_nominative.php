<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/config/database.php';

$host = strtolower(trim((string) env('DB_HOST', 'localhost')));
$databaseName = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
if (!in_array($host, ['localhost', '127.0.0.1', '::1'], true)
    || !str_contains(strtolower($databaseName), 'local')
    || str_contains(strtolower($databaseName), 'monbis')) {
    throw new RuntimeException('Import nominatif PH hanya boleh dijalankan pada database Visitin lokal.');
}

$csvPath = $argv[1] ?? '';
$sourcePath = $argv[2] ?? '';
if ($csvPath === '' || !is_file($csvPath) || $sourcePath === '' || !is_file($sourcePath)) {
    throw new InvalidArgumentException('Gunakan: php import_collection_ph_nominative.php <csv-temporer> <workbook-sumber>');
}
$sourceHash = hash_file('sha256', $sourcePath);
if (!is_string($sourceHash)) {
    throw new RuntimeException('Checksum workbook tidak dapat dihitung.');
}

require_once __DIR__ . '/run_migration_collection_ph_nominative.php';
$db = Database::getVisitin();
$connectedDatabase = (string) $db->query('SELECT DATABASE()')->fetchColumn();
if ($connectedDatabase !== $databaseName) {
    throw new RuntimeException('Import dibatalkan: database aktif bukan database Visitin lokal yang dikonfigurasi.');
}

function normalizeMoneyCell(string $value, int $rowNumber, string $field): ?string
{
    $value = trim(str_replace(["\u{00A0}", 'Rp', 'rp', ' '], '', $value));
    if ($value === '' || $value === '-') {
        return null;
    }
    if (!preg_match('/^[0-9.,+-]+$/', $value)) {
        throw new RuntimeException("Nilai nominal tidak dikenali pada baris {$rowNumber}, kolom {$field}.");
    }
    if (str_contains($value, ',') && str_contains($value, '.')) {
        $value = str_replace('.', '', $value);
        $value = str_replace(',', '.', $value);
    } elseif (str_contains($value, ',')) {
        $value = str_replace(',', '.', $value);
    } elseif (preg_match('/^-?\d{1,3}(?:\.\d{3})+$/', $value)) {
        $value = str_replace('.', '', $value);
    }
    if (!preg_match('/^-?\d+(?:\.\d+)?$/', $value)) {
        throw new RuntimeException("Format nominal tidak valid pada baris {$rowNumber}, kolom {$field}.");
    }
    return $value;
}

function normalizeDateCell(string $value, int $rowNumber, string $field): ?string
{
    $value = trim($value);
    if ($value === '') return null;
    if (preg_match('/^\d+(?:\.\d+)?$/', $value) && (float) $value > 1000) {
        $days = (int) floor((float) $value);
        return (new DateTimeImmutable('1899-12-30'))->modify('+' . $days . ' days')->format('Y-m-d');
    }
    foreach (['!Y-m-d', '!d/m/Y', '!d-m-Y', '!m/d/Y'] as $format) {
        $date = DateTimeImmutable::createFromFormat($format, $value);
        if ($date !== false && $date->format(str_replace('!', '', $format)) === $value) {
            return $date->format('Y-m-d');
        }
    }
    throw new RuntimeException("Format tanggal tidak valid pada baris {$rowNumber}, kolom {$field}.");
}

function csvCell(array $row, int $index): string
{
    return isset($row[$index]) ? trim((string) $row[$index]) : '';
}

$file = new SplFileObject($csvPath, 'rb');
$file->setFlags(SplFileObject::READ_CSV | SplFileObject::SKIP_EMPTY);
$header = $file->fgetcsv();
if (!is_array($header)) throw new RuntimeException('Header CSV tidak dapat dibaca.');
$header[0] = preg_replace('/^\xEF\xBB\xBF/', '', (string) $header[0]);
$expectedHeaders = [
    'KODE KANTOR', 'NAMA KANTOR', 'NO REKENING KREDIT', 'CIF', 'NO ALTERNATIF',
    'NAMA NASABAH', 'ALAMAT', 'DESA', 'KECAMATAN', 'KOTA KABUPATEN', 'KODE PROPINSI',
    'TGL DEBIUS', 'PLAFOND', 'JUMLAH DEBIUS', 'JUMLAH DITAGIH', 'SALDO DEBIUS',
    'NO REK TABUNGAN', 'Created',
];
if (count($header) !== count($expectedHeaders) || array_map('strtolower', $header) !== array_map('strtolower', $expectedHeaders)) {
    throw new RuntimeException('Kolom workbook tidak sama dengan kontrak nominatif PH yang diharapkan.');
}

$firstRow = $file->fgetcsv();
if (!is_array($firstRow) || count($firstRow) < count($expectedHeaders)) {
    throw new RuntimeException('Workbook tidak memiliki baris data.');
}
$snapshotDate = normalizeDateCell(csvCell($firstRow, 17), 2, 'Created');
if ($snapshotDate === null) throw new RuntimeException('Kolom Created wajib berisi tanggal snapshot.');

$db->beginTransaction();
try {
    $retire = $db->prepare('UPDATE collection_ph_unhandled SET is_current = 0 WHERE created = :created');
    $retire->execute([':created' => $snapshotDate]);
    $retiredRows = $retire->rowCount();

    $upsert = $db->prepare(
        'INSERT INTO collection_ph_unhandled (
            kode_kantor, nama_kantor, nomor_rekening, cif, nomor_rekening_lama, nama_nasabah,
            alamat, desa, kecamatan, kabupaten_kota, kode_propinsi, tanggal_hapus_buku, plafond,
            jumlah_hapus_buku, jumlah_debius, jumlah_ditagih, saldo_debius, saldo_hapus_buku,
            akumulasi_angsuran_sd_bulan_lalu, jumlah_angsuran_bulan_ini, nasabah_potensi_bayar,
            source_file_name, source_sha256, source_sheet, source_row, created, is_current, imported_at
        ) VALUES (
            :kode_kantor, :nama_kantor, :nomor_rekening, :cif, :nomor_rekening_lama, :nama_nasabah,
            :alamat, :desa, :kecamatan, :kabupaten_kota, :kode_propinsi, :tanggal_hapus_buku, :plafond,
            :jumlah_hapus_buku, :jumlah_debius, :jumlah_ditagih, :saldo_debius, :saldo_hapus_buku,
            NULL, NULL, NULL, :source_file_name, :source_sha256, :source_sheet, :source_row,
            :created, 1, CURRENT_TIMESTAMP
        ) ON DUPLICATE KEY UPDATE
            id = LAST_INSERT_ID(id), kode_kantor = VALUES(kode_kantor), nama_kantor = VALUES(nama_kantor),
            nomor_rekening = VALUES(nomor_rekening), cif = VALUES(cif),
            nomor_rekening_lama = VALUES(nomor_rekening_lama), nama_nasabah = VALUES(nama_nasabah),
            alamat = VALUES(alamat), desa = VALUES(desa), kecamatan = VALUES(kecamatan),
            kabupaten_kota = VALUES(kabupaten_kota), kode_propinsi = VALUES(kode_propinsi),
            tanggal_hapus_buku = VALUES(tanggal_hapus_buku), plafond = VALUES(plafond),
            jumlah_hapus_buku = VALUES(jumlah_hapus_buku), jumlah_debius = VALUES(jumlah_debius),
            jumlah_ditagih = VALUES(jumlah_ditagih), saldo_debius = VALUES(saldo_debius),
            saldo_hapus_buku = VALUES(saldo_hapus_buku), akumulasi_angsuran_sd_bulan_lalu = NULL,
            jumlah_angsuran_bulan_ini = NULL, nasabah_potensi_bayar = NULL,
            source_file_name = VALUES(source_file_name), source_sha256 = VALUES(source_sha256),
            source_sheet = VALUES(source_sheet), source_row = VALUES(source_row),
            is_current = 1, imported_at = CURRENT_TIMESTAMP'
    );
    $deleteSavings = $db->prepare('DELETE FROM collection_ph_savings_accounts WHERE ph_account_id = :ph_account_id');
    $insertSavings = $db->prepare(
        'INSERT IGNORE INTO collection_ph_savings_accounts (ph_account_id, nomor_rekening_tabungan)
         VALUES (:ph_account_id, :nomor_rekening_tabungan)'
    );

    $rowsRead = 0;
    $uniqueAccounts = [];
    $lineNumber = 1;
    $row = $firstRow;
    while (is_array($row) && isset($row[0]) && count($row) >= count($expectedHeaders)) {
        $lineNumber++;
        $office = preg_replace('/\D+/', '', csvCell($row, 0));
        if ($office !== '' && strlen($office) < 3) $office = str_pad($office, 3, '0', STR_PAD_LEFT);
        $account = csvCell($row, 2);
        if ($office === '' || $account === '') {
            throw new RuntimeException("Kode kantor dan nomor rekening wajib pada baris {$lineNumber}.");
        }
        $created = normalizeDateCell(csvCell($row, 17), $lineNumber, 'Created');
        if ($created !== $snapshotDate) {
            throw new RuntimeException('Workbook memuat lebih dari satu tanggal Created; import dibatalkan.');
        }
        $key = $office . "\0" . $account;
        $isFirstAccountRow = !isset($uniqueAccounts[$key]);
        $uniqueAccounts[$key] = true;

        $params = [
            ':kode_kantor' => $office,
            ':nama_kantor' => csvCell($row, 1) ?: null,
            ':nomor_rekening' => $account,
            ':cif' => csvCell($row, 3) ?: null,
            ':nomor_rekening_lama' => csvCell($row, 4) ?: null,
            ':nama_nasabah' => csvCell($row, 5) ?: null,
            ':alamat' => csvCell($row, 6) ?: null,
            ':desa' => csvCell($row, 7) ?: null,
            ':kecamatan' => csvCell($row, 8) ?: null,
            ':kabupaten_kota' => csvCell($row, 9) ?: null,
            ':kode_propinsi' => csvCell($row, 10) ?: null,
            ':tanggal_hapus_buku' => normalizeDateCell(csvCell($row, 11), $lineNumber, 'TGL DEBIUS'),
            ':plafond' => normalizeMoneyCell(csvCell($row, 12), $lineNumber, 'PLAFOND'),
            ':jumlah_debius' => normalizeMoneyCell(csvCell($row, 13), $lineNumber, 'JUMLAH DEBIUS'),
            ':jumlah_ditagih' => normalizeMoneyCell(csvCell($row, 14), $lineNumber, 'JUMLAH DITAGIH'),
            ':saldo_debius' => normalizeMoneyCell(csvCell($row, 15), $lineNumber, 'SALDO DEBIUS'),
            ':jumlah_hapus_buku' => normalizeMoneyCell(csvCell($row, 13), $lineNumber, 'JUMLAH DEBIUS'),
            ':saldo_hapus_buku' => normalizeMoneyCell(csvCell($row, 15), $lineNumber, 'SALDO DEBIUS'),
            ':source_file_name' => basename($sourcePath),
            ':source_sha256' => $sourceHash,
            ':source_sheet' => 'q',
            ':source_row' => $lineNumber,
            ':created' => $snapshotDate,
        ];
        $upsert->execute($params);
        $accountId = (int) $db->lastInsertId();
        if ($accountId <= 0) {
            throw new RuntimeException("Identitas rekening gagal dipastikan pada baris {$lineNumber}.");
        }
        if ($isFirstAccountRow) $deleteSavings->execute([':ph_account_id' => $accountId]);
        $savingsAccount = csvCell($row, 16);
        if ($savingsAccount !== '') {
            $insertSavings->execute([
                ':ph_account_id' => $accountId,
                ':nomor_rekening_tabungan' => $savingsAccount,
            ]);
        }
        $rowsRead++;
        $row = $file->fgetcsv();
    }
    if ($rowsRead === 0) throw new RuntimeException('Tidak ada baris data yang dapat diimport.');

    $count = $db->prepare('SELECT COUNT(*) FROM collection_ph_unhandled WHERE created = :created AND is_current = 1');
    $count->execute([':created' => $snapshotDate]);
    $currentAccounts = (int) $count->fetchColumn();
    $savingsCount = (int) $db->query('SELECT COUNT(*) FROM collection_ph_savings_accounts')->fetchColumn();
    $db->commit();

    echo "Import nominatif PH selesai pada database Visitin lokal.\n";
    echo 'snapshot=' . $snapshotDate . PHP_EOL;
    echo 'rows_read=' . $rowsRead . PHP_EOL;
    echo 'unique_debtors=' . count($uniqueAccounts) . PHP_EOL;
    echo 'current_snapshot_rows=' . $currentAccounts . PHP_EOL;
    echo 'retired_previous_rows=' . $retiredRows . PHP_EOL;
    echo 'savings_accounts_total=' . $savingsCount . PHP_EOL;
} catch (Throwable $error) {
    if ($db->inTransaction()) $db->rollBack();
    throw $error;
}

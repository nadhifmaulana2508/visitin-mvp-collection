<?php

/**
 * Seed deterministic credit workflow examples for local UI development.
 *
 * Run after the Visitin database migration:
 *   php database/seed_credit_workflow.php
 *
 * Optional .env overrides:
 *   CREDIT_SEED_OFFICE_CODE=001
 *   CREDIT_SEED_REFERRER_ID=DEMO-REFERER
 *   CREDIT_SEED_AO_ID=DEMO-AO
 */

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/config/database.php';

$db = Database::getVisitin();
$officeCode = (string) env('CREDIT_SEED_OFFICE_CODE', '001');
$referrerId = (string) env('CREDIT_SEED_REFERRER_ID', 'DEMO-REFERER');
$aoId = (string) env('CREDIT_SEED_AO_ID', 'DEMO-AO');

$office = $db->prepare('SELECT kode_kantor FROM kode_kantor WHERE kode_kantor = :code LIMIT 1');
$office->execute([':code' => $officeCode]);
if (!$office->fetchColumn()) {
    fwrite(STDERR, "Cabang {$officeCode} tidak ditemukan. Jalankan migrasi Visitin atau atur CREDIT_SEED_OFFICE_CODE.\n");
    exit(1);
}

$examples = [
    ['Menunggu penugasan — usaha kuliner', '6281200000101', 'Warung makan keluarga dengan dua lokasi', null, null, []],
    ['Menunggu penugasan — perdagangan', '6281200000102', 'Pemasok bahan bangunan skala lokal', null, null, []],
    ['Follow-up awal — bengkel', '6281200000103', 'Bengkel motor dan penjualan suku cadang', null, null, [
        ['SEBELUM_RAC', 'TELEPON', 'Bertemu pemilik. Meminta simulasi angsuran dan daftar dokumen.', 'Kirim simulasi pembiayaan', 3],
    ]],
    ['Follow-up awal — pertanian', '6281200000104', 'Pengepul hasil panen dan penyewaan alat tani', null, null, [
        ['SEBELUM_RAC', 'KUNJUNGAN', 'Kunjungan awal. Calon nasabah akan menyiapkan catatan omzet.', 'Tinjau catatan omzet', 1],
        ['SEBELUM_RAC', 'WHATSAPP', 'Catatan omzet sudah diterima untuk ditinjau.', 'Lengkapi dokumen awal', 4],
    ]],
    ['RAC lolos — konveksi', '6281200000105', 'Konveksi seragam sekolah dengan pesanan rutin', 'LOLOS', null, [
        ['SEBELUM_RAC', 'TELEPON', 'Kebutuhan modal kerja dan tujuan penggunaan dana sudah dikonfirmasi.', 'Jadwalkan pemeriksaan dokumen', 2],
    ]],
    ['RAC lolos — peternakan', '6281200000106', 'Peternakan ayam petelur dan distribusi telur', 'LOLOS', null, [
        ['SEBELUM_RAC', 'KUNJUNGAN', 'Usaha berjalan aktif. Calon nasabah setuju melanjutkan proses.', 'Periksa dokumen usaha', 5],
        ['PIPELINE', 'WHATSAPP', 'Dokumen usaha diterima dan sedang diperiksa.', 'Koordinasi pemeriksaan lokasi', 2],
    ]],
    ['RAC tidak lolos — ritel', '6281200000107', 'Toko ritel kebutuhan harian', 'TIDAK_LOLOS', null, [
        ['SEBELUM_RAC', 'TELEPON', 'Informasi kemampuan bayar belum sesuai kriteria awal.', null, null],
    ]],
    ['Pipeline — jasa logistik', '6281200000108', 'Jasa pengiriman antarkota dengan armada kecil', 'LOLOS', null, [
        ['SEBELUM_RAC', 'TELEPON', 'Kebutuhan dan kemampuan bayar dikonfirmasi.', 'Kumpulkan dokumen', 1],
        ['PIPELINE', 'KUNJUNGAN', 'Pemeriksaan lokasi usaha selesai. Menunggu kelengkapan dokumen.', 'Lengkapi dokumen legalitas', 3],
    ]],
    ['Kredit terjadi — percetakan', '6281200000109', 'Percetakan kemasan untuk pelaku UMKM', 'LOLOS', 'KREDIT_TERJADI', [
        ['SEBELUM_RAC', 'TELEPON', 'Kebutuhan pembelian mesin cetak telah dikonfirmasi.', 'Siapkan dokumen', 1],
        ['PIPELINE', 'LAINNYA', 'Pengajuan disetujui dan realisasi kredit telah dilakukan.', null, null],
    ]],
    ['Tidak menjadi kredit — mebel', '6281200000110', 'Produksi mebel pesanan untuk pasar lokal', 'LOLOS', 'TIDAK_MENJADI_KREDIT', [
        ['SEBELUM_RAC', 'WHATSAPP', 'Calon nasabah berminat melanjutkan pengajuan.', 'Tinjau kebutuhan pembiayaan', 1],
        ['PIPELINE', 'TELEPON', 'Calon nasabah menunda pengajuan karena rencana usaha berubah.', null, null],
    ]],
];

$findReferral = $db->prepare('SELECT id FROM credit_referrals WHERE phone_number = :phone AND customer_name = :name LIMIT 1');
$insertReferral = $db->prepare('INSERT INTO credit_referrals
    (customer_name, phone_number, business_summary, location_note, kode_kantor, referrer_id, referrer_office_code,
     assigned_to, assigned_by, assigned_at, rac_result, rac_note, rac_at, final_outcome, final_note, finalized_at, created_at)
    VALUES (:name, :phone, :business, :location, :office, :referrer, :referrer_office,
     :assignee, :assigned_by, :assigned_at, :rac, :rac_note, :rac_at, :outcome, :final_note, :finalized_at, :created_at)');
$updateReferral = $db->prepare('UPDATE credit_referrals SET business_summary = :business, location_note = :location,
    kode_kantor = :office, referrer_id = :referrer, referrer_office_code = :referrer_office,
    assigned_to = :assignee, assigned_by = :assigned_by, assigned_at = :assigned_at,
    rac_result = :rac, rac_note = :rac_note, rac_at = :rac_at, final_outcome = :outcome,
    final_note = :final_note, finalized_at = :finalized_at, created_at = :created_at WHERE id = :id');
$deleteFollowups = $db->prepare('DELETE FROM credit_referral_followups WHERE referral_id = :id');
$insertFollowup = $db->prepare('INSERT INTO credit_referral_followups
    (referral_id, follow_up_date, method, phase, result, next_step, next_follow_up_date, created_by, created_at)
    VALUES (:referral, :date, :method, :phase, :result, :next_step, :next_date, :created_by, :created_at)');

$today = new DateTimeImmutable('today');
$now = new DateTimeImmutable();
$seeded = 0;
$db->beginTransaction();

try {
    foreach ($examples as $index => [$label, $phone, $business, $rac, $outcome, $followups]) {
        $name = "[DEMO KREDIT] {$label}";
        $created = $today->modify('-' . (24 - $index * 2) . ' days');
        $assigned = $index < 2 ? null : $aoId;
        $assignedAt = $assigned ? $created->modify('+1 day') : null;
        $racAt = $rac ? $created->modify('+5 days') : null;
        $finalizedAt = $outcome ? $created->modify('+12 days') : null;
        $params = [
            ':name' => $name,
            ':phone' => $phone,
            ':business' => $business,
            ':location' => "Area sekitar kantor {$officeCode} (data simulasi)",
            ':office' => $officeCode,
            ':referrer' => $referrerId,
            ':referrer_office' => $officeCode,
            ':assignee' => $assigned,
            ':assigned_by' => $assigned ? $referrerId : null,
            ':assigned_at' => $assignedAt?->format('Y-m-d H:i:s'),
            ':rac' => $rac,
            ':rac_note' => $rac === 'TIDAK_LOLOS' ? 'Belum memenuhi kriteria awal (data simulasi).' : ($rac === 'LOLOS' ? 'Kebutuhan dan kelayakan awal terkonfirmasi (data simulasi).' : null),
            ':rac_at' => $racAt?->format('Y-m-d H:i:s'),
            ':outcome' => $outcome,
            ':final_note' => $outcome === 'TIDAK_MENJADI_KREDIT' ? 'Calon nasabah menunda pengajuan (data simulasi).' : null,
            ':finalized_at' => $finalizedAt?->format('Y-m-d H:i:s'),
            ':created_at' => $created->format('Y-m-d H:i:s'),
        ];

        $findReferral->execute([':phone' => $phone, ':name' => $name]);
        $id = $findReferral->fetchColumn();
        if ($id) {
            $params[':id'] = $id;
            $updateReferral->execute($params);
        } else {
            $insertReferral->execute($params);
            $id = $db->lastInsertId();
        }

        $deleteFollowups->execute([':id' => $id]);
        foreach ($followups as $followupIndex => [$phase, $method, $result, $nextStep, $daysUntilNext]) {
            $followupDate = $created->modify('+' . (2 + $followupIndex * 4) . ' days');
            $createdAt = $followupDate->setTime(10, 0);
            $nextDate = $daysUntilNext === null ? null : $followupDate->modify('+' . $daysUntilNext . ' days');
            $insertFollowup->execute([
                ':referral' => $id,
                ':date' => $followupDate->format('Y-m-d'),
                ':method' => $method,
                ':phase' => $phase,
                ':result' => $result . ' (data simulasi)',
                ':next_step' => $nextStep,
                ':next_date' => $nextDate?->format('Y-m-d'),
                ':created_by' => $assigned ?? $referrerId,
                ':created_at' => $createdAt->format('Y-m-d H:i:s'),
            ]);
        }
        $seeded++;
    }

    $db->commit();
    fwrite(STDOUT, "Seeder kredit selesai: {$seeded} referal contoh di kantor {$officeCode}.\n");
} catch (Throwable $error) {
    if ($db->inTransaction()) $db->rollBack();
    fwrite(STDERR, "Seeder kredit gagal: {$error->getMessage()}\n");
    exit(1);
}

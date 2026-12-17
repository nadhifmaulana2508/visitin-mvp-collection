<?php
declare(strict_types=1);

function collectionVisitPersonEnsureAdditionalOptions(PDO $db): void
{
    $people = [
        ['KERABAT_FAMILI', 'Kerabat/Famili', null, 7],
        ['PEMILIK_AGUNAN', 'Pemilik Agunan', 'Pemilik agunan sebelumnya bisa jadi orang lain.', 8],
    ];
    $insert = $db->prepare(
        'INSERT IGNORE INTO collection_visit_person_catalog
            (person_code, person_label, person_hint, urutan, is_active)
         VALUES (:person_code, :person_label, :person_hint, :urutan, 1)'
    );
    foreach ($people as [$code, $label, $hint, $order]) {
        $insert->execute([
            'person_code' => $code,
            'person_label' => $label,
            'person_hint' => $hint,
            'urutan' => $order,
        ]);
    }
}

function collectionVisitPersonOptions(PDO $db): array
{
    $statement = $db->query(
        "SELECT person_label, person_hint
         FROM collection_visit_person_catalog
         WHERE is_active = 1 OR person_code = 'TIDAK_ADA'
         ORDER BY urutan ASC, person_code ASC"
    );
    $rows = $statement->fetchAll(PDO::FETCH_ASSOC);
    return array_map(static fn(array $row): array => [
        'value' => (string) $row['person_label'],
        'label' => (string) $row['person_label'],
        'hint' => isset($row['person_hint']) && trim((string) $row['person_hint']) !== ''
            ? (string) $row['person_hint']
            : null,
    ], $rows);
}

/** Temporary built-in catalog used when the database catalog cannot be read. */
function collectionVisitPersonFallbackOptions(): array
{
    return [
        ['value' => 'Debitur', 'label' => 'Debitur', 'hint' => null],
        ['value' => 'Ibu', 'label' => 'Ibu', 'hint' => null],
        ['value' => 'Bapak', 'label' => 'Bapak', 'hint' => null],
        ['value' => 'Pasangan', 'label' => 'Pasangan', 'hint' => null],
        ['value' => 'Tetangga', 'label' => 'Tetangga', 'hint' => null],
        ['value' => 'Tidak Ada', 'label' => 'Tidak Ada', 'hint' => null],
        ['value' => 'Kerabat/Famili', 'label' => 'Kerabat/Famili', 'hint' => null],
        ['value' => 'Pemilik Agunan', 'label' => 'Pemilik Agunan', 'hint' => 'Pemilik agunan dapat berbeda dengan debitur.'],
    ];
}

function collectionVisitPersonIsActive(PDO $db, string $label): bool
{
    try {
        $statement = $db->prepare(
            'SELECT 1 FROM collection_visit_person_catalog
             WHERE person_label = :person_label AND is_active = 1 LIMIT 1'
        );
        $statement->execute([':person_label' => $label]);
        if ($statement->fetchColumn()) {
            return true;
        }

        $catalogExists = $db->query(
            "SELECT 1 FROM collection_visit_person_catalog
             WHERE is_active = 1 OR person_code = 'TIDAK_ADA' LIMIT 1"
        )->fetchColumn();
        if ($catalogExists) {
            return false;
        }
    } catch (Throwable $error) {
        // Keep known built-in values usable if this catalog table is unavailable.
    }

    $fallbackValues = array_column(collectionVisitPersonFallbackOptions(), 'value');
    return in_array($label, $fallbackValues, true);
}

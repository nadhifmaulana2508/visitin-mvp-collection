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

function collectionVisitPersonIsActive(PDO $db, string $label): bool
{
    $statement = $db->prepare(
        'SELECT 1 FROM collection_visit_person_catalog
         WHERE person_label = :person_label AND is_active = 1 LIMIT 1'
    );
    $statement->execute([':person_label' => $label]);
    return (bool) $statement->fetchColumn();
}

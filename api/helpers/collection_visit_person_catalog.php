<?php
declare(strict_types=1);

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

<?php
declare(strict_types=1);

/**
 * One place to maintain the Collection office ranges for each Korwil.
 * Keep office codes as three-character strings so leading zeroes are preserved.
 */
function collectionOfficeKorwilGroups(): array
{
    $ranges = [
        'semarang' => [
            'key' => 'semarang',
            'label' => 'Semarang Raya',
            'start' => '001',
            'end' => '007',
        ],
        'solo' => [
            'key' => 'solo',
            'label' => 'Solo Raya',
            'start' => '008',
            'end' => '014',
        ],
        'banyumas' => [
            'key' => 'banyumas',
            'label' => 'Banyumas Raya',
            'start' => '015',
            'end' => '021',
        ],
        'pekalongan' => [
            'key' => 'pekalongan',
            'label' => 'Pekalongan Raya',
            'start' => '022',
            'end' => '028',
        ],
    ];

    foreach ($ranges as &$group) {
        $group['codes'] = array_map(
            static fn(int $code): string => str_pad((string) $code, 3, '0', STR_PAD_LEFT),
            range((int) $group['start'], (int) $group['end'])
        );
    }
    unset($group);

    return $ranges;
}

function collectionOfficeResolveKorwilKey(string $value): ?string
{
    $normalized = strtolower(trim($value));
    $normalized = preg_replace('/[^a-z0-9]+/i', ' ', $normalized) ?? '';
    $normalized = trim(preg_replace('/\s+/', ' ', $normalized) ?? '');
    if ($normalized === '') {
        return null;
    }

    foreach (collectionOfficeKorwilGroups() as $key => $group) {
        $label = strtolower(trim((string) $group['label']));
        $tokens = explode(' ', $normalized);
        if ($normalized === $key || $normalized === $label || in_array($key, $tokens, true)) {
            return $key;
        }
    }

    return null;
}

function collectionOfficeKorwilGroup(string $keyOrName): ?array
{
    $key = collectionOfficeResolveKorwilKey($keyOrName);
    if ($key === null) {
        return null;
    }

    $groups = collectionOfficeKorwilGroups();
    return $groups[$key] ?? null;
}

function collectionOfficeCodesByKorwil(string $keyOrName): array
{
    if (strtolower(trim($keyOrName)) === 'pusat') {
        return ['000'];
    }
    return collectionOfficeKorwilGroup($keyOrName)['codes'] ?? [];
}

function collectionOfficeKorwilByOfficeCode(string $officeCode): ?array
{
    $digits = trim($officeCode);
    if (!preg_match('/^[0-9]{1,3}$/', $digits)) {
        return null;
    }

    $normalizedCode = str_pad($digits, 3, '0', STR_PAD_LEFT);
    foreach (collectionOfficeKorwilGroups() as $group) {
        if (in_array($normalizedCode, $group['codes'], true)) {
            return $group;
        }
    }

    return null;
}

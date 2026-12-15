<?php
declare(strict_types=1);

require_once __DIR__ . '/../config/env.php';

function visitinAuditLogConnection(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $host = trim((string) env('DB_HOST', 'localhost'));
    $port = trim((string) env('DB_PORT', env('DB_ROOT', '3306')));
    $name = trim((string) env('DB_NAME', 'visitin_ao_native_local'));
    $user = (string) env('DB_USER', 'root');
    $pass = (string) env('DB_PASS', '');
    $pdo = new PDO("mysql:host={$host};port={$port};dbname={$name};charset=utf8mb4", $user, $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}

function visitinAuditLogIsProduction(): bool
{
    return in_array(strtolower(trim((string) env('APP_ENV', ''))), ['prod', 'production'], true);
}

function visitinAuditLogIsEnabled(): bool
{
    return env_bool('AUDIT_LOG_ENABLED', true);
}

function visitinAuditLogViewerIds(): array
{
    $configuredIds = (string) env('AUDIT_LOG_VIEWER_IDS', '102-119');
    $employeeIds = preg_split('/[\s,]+/', trim($configuredIds)) ?: [];

    return array_values(array_unique(array_filter(array_map('trim', $employeeIds), static fn(string $id): bool => $id !== '')));
}

function visitinAuditLogCanView(array $actor): bool
{
    $employeeId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
    return visitinAuditLogIsEnabled()
        && $employeeId !== ''
        && in_array($employeeId, visitinAuditLogViewerIds(), true);
}

function visitinAuditLogLimitText(string $value, int $length): string
{
    return function_exists('mb_substr') ? mb_substr($value, 0, $length) : substr($value, 0, $length);
}

/**
 * Persist a minimal, allowlisted activity record in WIB. Audit failures are
 * isolated from the business action being recorded.
 */
function visitinAuditLogWrite(
    array $actor,
    string $eventKey,
    string $entityType,
    ?string $entityId = null,
    string $summary = '',
    array $metadata = []
): void {
    if (!visitinAuditLogIsEnabled() || !visitinAuditLogIsProduction()) {
        return;
    }

    $employeeId = trim((string) ($actor['employee_id'] ?? $actor['id_peg'] ?? ''));
    if ($employeeId === '') {
        return;
    }

    $safeEventKeys = ['auth.login', 'auth.logout', 'rbac.permissions_saved', 'rbac.user_permissions_reset', 'collection.ph_visit_created', 'collection.ph_pic_assigned', 'collection.ph_pic_deleted'];
    if (!in_array($eventKey, $safeEventKeys, true)) {
        return;
    }

    $safeMetadata = [];
    foreach (['scope', 'target', 'target_count', 'feature_keys', 'visit_action', 'visit_type', 'visit_location', 'office_code', 'closing_date'] as $key) {
        if (!array_key_exists($key, $metadata)) {
            continue;
        }
        $value = $metadata[$key];
        if (is_scalar($value) || (is_array($value) && $key === 'feature_keys')) {
            $safeMetadata[$key] = $value;
        }
    }

    try {
        $pdo = visitinAuditLogConnection();
        $nowWib = new DateTimeImmutable('now', new DateTimeZone('Asia/Jakarta'));
        $statement = $pdo->prepare(
            'INSERT INTO visitin_audit_log
                (actor_employee_id, actor_name, event_key, entity_type, entity_id, summary,
                 metadata_json, created_at)
             VALUES
                (:actor_employee_id, :actor_name, :event_key, :entity_type, :entity_id, :summary,
                 :metadata_json, :created_at)'
        );
        $statement->execute([
            ':actor_employee_id' => $employeeId,
            ':actor_name' => visitinAuditLogLimitText(trim((string) ($actor['full_name'] ?? $actor['nama'] ?? $employeeId)), 160),
            ':event_key' => $eventKey,
            ':entity_type' => visitinAuditLogLimitText($entityType, 80),
            ':entity_id' => $entityId !== null ? visitinAuditLogLimitText($entityId, 100) : null,
            ':summary' => visitinAuditLogLimitText($summary, 255),
            ':metadata_json' => $safeMetadata
                ? json_encode($safeMetadata, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
                : null,
            ':created_at' => $nowWib->format('Y-m-d H:i:s'),
        ]);
    } catch (Throwable $error) {
        error_log('Visitin audit log write failed: ' . $error->getMessage());
    }
}

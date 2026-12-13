<?php
declare(strict_types=1);

require_once __DIR__ . '/../helpers/audit_log.php';
require_once __DIR__ . '/../helpers/response.php';

class AuditLogController
{
    public function __construct(private PDO $pdo)
    {
    }

    public function list(array $query): void
    {
        $page = filter_var($query['page'] ?? 1, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: 1;
        $perPage = filter_var($query['per_page'] ?? 25, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 100]]) ?: 25;
        $search = trim((string) ($query['q'] ?? ''));
        $eventKey = trim((string) ($query['event_key'] ?? ''));
        $fromDate = trim((string) ($query['from'] ?? ''));
        $toDate = trim((string) ($query['to'] ?? ''));
        foreach (['from' => $fromDate, 'to' => $toDate] as $label => $date) {
            if ($date !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
                sendResponse(422, "Format tanggal {$label} harus YYYY-MM-DD.", null);
            }
        }
        $validEvents = ['auth.login', 'auth.logout', 'rbac.permissions_saved', 'rbac.user_permissions_reset', 'collection.ph_visit_created'];
        if ($eventKey !== '' && !in_array($eventKey, $validEvents, true)) {
            sendResponse(422, 'Jenis aktivitas tidak valid.', null);
        }

        $conditions = [];
        $bindings = [];
        if ($search !== '') {
            $conditions[] = '(actor_employee_id LIKE :q_actor_id OR actor_name LIKE :q_actor_name OR summary LIKE :q_summary OR entity_type LIKE :q_entity OR entity_id LIKE :q_entity_id)';
            $term = '%' . $search . '%';
            $bindings += [
                ':q_actor_id' => $term,
                ':q_actor_name' => $term,
                ':q_summary' => $term,
                ':q_entity' => $term,
                ':q_entity_id' => $term,
            ];
        }
        if ($eventKey !== '') {
            $conditions[] = 'event_key = :event_key';
            $bindings[':event_key'] = $eventKey;
        }
        if ($fromDate !== '') {
            $conditions[] = 'created_at >= :from_date';
            $bindings[':from_date'] = $fromDate . ' 00:00:00';
        }
        if ($toDate !== '') {
            $conditions[] = 'created_at < DATE_ADD(:to_date, INTERVAL 1 DAY)';
            $bindings[':to_date'] = $toDate . ' 00:00:00';
        }

        $whereSql = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
        try {
            $count = $this->pdo->prepare('SELECT COUNT(*) FROM visitin_audit_log' . $whereSql);
            $count->execute($bindings);
            $total = (int) $count->fetchColumn();
            $offset = ($page - 1) * $perPage;
            $statement = $this->pdo->prepare(
                'SELECT id, actor_employee_id, actor_name, event_key, entity_type, entity_id,
                 summary, metadata_json, created_at
                 FROM visitin_audit_log' . $whereSql . '
                 ORDER BY created_at DESC, id DESC LIMIT :limit_rows OFFSET :offset_rows'
            );
            foreach ($bindings as $key => $value) {
                $statement->bindValue($key, $value, PDO::PARAM_STR);
            }
            $statement->bindValue(':limit_rows', $perPage, PDO::PARAM_INT);
            $statement->bindValue(':offset_rows', $offset, PDO::PARAM_INT);
            $statement->execute();
            $rows = $statement->fetchAll(PDO::FETCH_ASSOC);
            foreach ($rows as &$row) {
                $row['id'] = (int) $row['id'];
                $row['metadata'] = $row['metadata_json'] ? json_decode((string) $row['metadata_json'], true) : null;
                unset($row['metadata_json']);
            }
            unset($row);

            sendResponse(200, 'Audit log berhasil dimuat.', [
                'items' => $rows,
                'pagination' => [
                    'page' => $page,
                    'per_page' => $perPage,
                    'total_rows' => $total,
                    'total_pages' => max(1, (int) ceil($total / $perPage)),
                ],
                'timezone' => 'Asia/Jakarta',
            ]);
        } catch (Throwable $error) {
            error_log('Visitin audit log list failed: ' . $error->getMessage());
            sendResponse(500, 'Audit log gagal dimuat. Pastikan migrasi tabel audit log sudah dijalankan.', null);
        }
    }
}

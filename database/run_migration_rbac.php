<?php
declare(strict_types=1);

require_once __DIR__ . '/../api/config/env.php';
require_once __DIR__ . '/../api/helpers/response.php';
require_once __DIR__ . '/../api/config/database.php';
require_once __DIR__ . '/../api/helpers/rbac_menu.php';

visitinRbacEnsureSchema(Database::getVisitin());

echo "Migration RBAC Visitin OK\n";


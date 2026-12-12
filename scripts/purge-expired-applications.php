<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once __DIR__ . '/../includes/application_bootstrap.php';
$db = app_db();
$purged = app_purge_expired_applications($db, 'cli_cron', 'system', 30);
echo "Purged {$purged} expired archived application(s).\n";

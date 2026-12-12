<?php
declare(strict_types=1);
require_once __DIR__ . '/includes/application_bootstrap.php';

const APP_DELETE_REASONS = ['Test / QA Submission', 'Duplicate Entry', 'Invalid / Withdrawn', 'Other'];

try {
    $route = trim($_GET['route'] ?? '', '/');
    $method = $_SERVER['REQUEST_METHOD'];

    if (str_starts_with($route, 'admin/')) {
        $hash = get_env_var('ADMIN_PASSWORD_HASH');
        if (!get_env_var('ADMIN_USERNAME') || !$hash || password_get_info($hash)['algo'] === null) {
            app_json(['success' => false, 'error' => 'Staff sign-in has not been configured. Contact the site administrator to complete the private server setup.'], 503);
        }
        if (!get_env_var('APPLICATION_PRIVATE_DIR')) {
            app_json(['success' => false, 'error' => 'Private application storage has not been configured. Contact the site administrator to complete the server setup.'], 503);
        }
    }

    $db = app_db();
    $body = [];
    if ($method === 'POST') {
        $raw = file_get_contents('php://input', false, null, 0, 8193);
        if (strlen($raw) > 8192) app_json(['success' => false, 'error' => 'Request too large.'], 413);
        try {
            $body = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
        } catch (Throwable) {
            app_json(['success' => false, 'error' => 'Invalid JSON request.'], 400);
        }
        if (!is_array($body)) app_json(['success' => false, 'error' => 'Invalid request.'], 400);
    }

    if ($route === 'admin/login' && $method === 'POST') {
        app_rate('login', 10, 900);
        app_session();
        app_seed_env_admin($db);
        $envHash = get_env_var('ADMIN_PASSWORD_HASH');
        $usernameInput = is_string($body['username'] ?? null) ? trim($body['username']) : '';
        $passwordInput = is_string($body['password'] ?? null) ? $body['password'] : '';
        if ($usernameInput === '' || $passwordInput === '') {
            app_json(['success' => false, 'error' => 'Invalid staff credentials.'], 401);
        }
        $stmt = $db->prepare('SELECT * FROM admin_users WHERE lower(username)=lower(?) LIMIT 1');
        $stmt->execute([$usernameInput]);
        $user = $stmt->fetch();
        $targetHash = $user ? (string)$user['password_hash'] : (string)$envHash;
        $verified = password_verify($passwordInput, $targetHash);
        if (!$user || !$verified) {
            app_audit($db, null, 'staff_login_failed', $usernameInput, null, $usernameInput, ['reason' => 'invalid_credentials']);
            app_json(['success' => false, 'error' => 'Invalid staff credentials.'], 401);
        }
        if (($user['status'] ?? '') !== 'active') {
            app_audit($db, null, 'staff_login_blocked', $user['username'], $user['role'], $user['username'], ['reason' => 'account_disabled']);
            app_json(['success' => false, 'error' => 'This staff account is disabled. Contact a Superintendent Admin.'], 403);
        }
        $now = gmdate('c');
        $db->prepare('UPDATE admin_users SET last_login_at=?, updated_at=? WHERE id=?')->execute([$now, $now, $user['id']]);
        session_regenerate_id(true);
        $forceChange = ((int)($user['force_password_change'] ?? 0)) === 1;
        $_SESSION = [
            'user_id' => $user['id'],
            'staff' => $user['username'],
            'name' => $user['name'],
            'role' => $user['role'],
            'force_password_change' => $forceChange ? 1 : 0,
            'expires' => time() + 8 * 3600,
            'csrf' => bin2hex(random_bytes(32)),
        ];
        app_audit($db, null, 'staff_login', $user['username'], $user['role'], $user['username']);
        app_json([
            'success' => true,
            'csrf' => $_SESSION['csrf'],
            'user' => $user['username'],
            'name' => $user['name'],
            'role' => $user['role'],
            'roleLabel' => app_role_label($user['role']),
            'forcePasswordChange' => $forceChange,
            'capabilities' => app_role_capabilities($user['role']),
        ]);
    }

    if ($route === 'settings' && $method === 'GET') {
        app_json(['success' => true, 'settings' => app_get_settings()]);
    }

    // Endpoints accessible even when force_password_change = 1
    if ($route === 'admin/me' && $method === 'GET') {
        $actor = app_admin(true);
        app_json([
            'success' => true,
            'user' => $actor['username'],
            'name' => $actor['name'],
            'role' => $actor['role'],
            'roleLabel' => $actor['roleLabel'],
            'forcePasswordChange' => $actor['forcePasswordChange'],
            'capabilities' => $actor['capabilities'],
            'csrf' => $_SESSION['csrf'],
        ]);
    }

    if ($route === 'admin/logout' && $method === 'POST') {
        $actor = app_admin(true);
        app_csrf();
        app_audit($db, null, 'staff_logout', $actor['username'], $actor['role'], $actor['username']);
        $_SESSION = [];
        session_destroy();
        app_json(['success' => true]);
    }

    if ($route === 'admin/change-password' && $method === 'POST') {
        $actor = app_admin(true);
        app_csrf();
        app_rate('change_password:' . $actor['id'], 20, 900);
        $currentPassword = $body['currentPassword'] ?? null;
        $newPassword = $body['newPassword'] ?? null;
        $confirmPassword = $body['confirmPassword'] ?? null;
        if (!is_string($currentPassword) || !is_string($newPassword) || !is_string($confirmPassword)) {
            app_json(['success' => false, 'error' => 'Current password, new password, and confirmation are required.'], 422);
        }
        $stmt = $db->prepare('SELECT password_hash, force_password_change FROM admin_users WHERE id=? LIMIT 1');
        $stmt->execute([$actor['id']]);
        $row = $stmt->fetch();
        if (!$row || !password_verify($currentPassword, (string)$row['password_hash'])) {
            app_audit($db, null, 'password_change_failed', $actor['username'], $actor['role'], $actor['username'], ['reason' => 'wrong_current_password']);
            app_json(['success' => false, 'error' => 'Current password is incorrect.'], 422);
        }
        if ($newPassword !== $confirmPassword) {
            app_json(['success' => false, 'error' => 'New password and confirmation do not match.'], 422);
        }
        if ($newPassword === $currentPassword) {
            app_json(['success' => false, 'error' => 'New password must differ from your current password.'], 422);
        }
        if ($strengthErr = app_validate_password_strength($newPassword)) {
            app_json(['success' => false, 'error' => $strengthErr], 422);
        }
        $now = gmdate('c');
        $newHash = password_hash($newPassword, PASSWORD_DEFAULT);
        $db->prepare('UPDATE admin_users SET password_hash=?, force_password_change=0, password_changed_at=?, updated_at=? WHERE id=?')
            ->execute([$newHash, $now, $now, $actor['id']]);
        session_regenerate_id(true);
        $_SESSION['force_password_change'] = 0;
        $_SESSION['csrf'] = bin2hex(random_bytes(32));
        app_audit($db, null, 'password_changed', $actor['username'], $actor['role'], $actor['username'], ['was_forced' => ((int)$row['force_password_change']) === 1]);
        app_json(['success' => true, 'csrf' => $_SESSION['csrf'], 'forcePasswordChange' => false]);
    }

    // All remaining admin routes require an active user who has completed any forced password change.
    $actor = app_admin(false);
    $staff = $actor['username'];
    if ($method === 'POST') app_csrf();

    if ($route === 'admin/settings') {
        app_require_capability($actor, 'manage_settings');
        if ($method === 'GET') app_json(['success' => true, 'settings' => app_get_settings()]);
        if ($method === 'POST') {
            $updated = app_save_settings($body);
            app_audit($db, null, 'settings_update', $staff, $actor['role'], 'intake_settings', $updated);
            app_json(['success' => true, 'settings' => $updated]);
        }
    }

    if ($route === 'admin/applications' && $method === 'GET') {
        app_require_capability($actor, 'view_applications');
        $autoPurgedCount = app_maybe_sweep_expired_applications($db, $actor);

        $archivedMode = (($_GET['archived'] ?? '') === '1');
        if ($archivedMode) app_require_capability($actor, 'view_archived');

        $filterSql = '';
        $args = [];
        $search = mb_substr((string)($_GET['search'] ?? ''), 0, 120, 'UTF-8');
        if ($search !== '') {
            $columns = ['ref_number', 'full_name', 'email', 'indos_number', 'phone'];
            $predicates = array_map(fn($column) => $column . ' LIKE ?', $columns);
            $args = array_fill(0, count($columns), '%' . $search . '%');
            if (preg_match('/^\+?[0-9 ()-]+$/D', $search) && preg_match('/[0-9]/', $search)) {
                $predicates[] = "REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone,'+',''),' ',''),'(',''),')',''),'-','') LIKE ?";
                $args[] = '%' . preg_replace('/\D/', '', $search) . '%';
            }
            $filterSql .= ' AND (' . implode(' OR ', $predicates) . ')';
        }
        foreach (['rank' => 'position_applied', 'status' => 'status'] as $key => $column) {
            if (!empty($_GET[$key])) {
                $filterSql .= ' AND ' . $column . '=?';
                $args[] = mb_substr((string)$_GET[$key], 0, 120, 'UTF-8');
            }
        }
        $where = ($archivedMode ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL') . $filterSql;
        $statsWhere = 'deleted_at IS NULL' . $filterSql;
        $statsStmt = $db->prepare("SELECT COUNT(*) AS total, COALESCE(SUM(status='submitted'),0) AS submitted, COALESCE(SUM(status='under_review'),0) AS under_review, COALESCE(SUM(status='shortlisted'),0) AS shortlisted, COALESCE(SUM(status='rejected'),0) AS rejected, COALESCE(SUM(status='processing'),0) AS processing, COALESCE(SUM(status='failed'),0) AS failed FROM applications WHERE " . $statsWhere);
        $statsStmt->execute($args);
        $stats = array_map('intval', $statsStmt->fetch());

        $countStmt = $db->prepare('SELECT COUNT(*) FROM applications WHERE ' . $where);
        $countStmt->execute($args);
        $total = (int)$countStmt->fetchColumn();

        $limit = max(1, min(100, (int)($_GET['limit'] ?? 50)));
        $offset = max(0, (int)($_GET['offset'] ?? 0));
        $orderBy = $archivedMode ? 'deleted_at DESC, submitted_at DESC' : 'submitted_at DESC';
        $listStmt = $db->prepare('SELECT * FROM applications WHERE ' . $where . ' ORDER BY ' . $orderBy . ' LIMIT ' . $limit . ' OFFSET ' . $offset);
        $listStmt->execute($args);
        $items = array_map('app_admin_record', $listStmt->fetchAll());

        $payload = [
            'success' => true,
            'items' => $items,
            'total' => $total,
            'stats' => $stats,
            'limit' => $limit,
            'offset' => $offset,
        ];
        if (!empty($actor['capabilities']['view_archived'])) {
            $payload['archivedCount'] = (int)$db->query('SELECT COUNT(*) FROM applications WHERE deleted_at IS NOT NULL')->fetchColumn();
            $payload['autoPurgedCount'] = $autoPurgedCount;
        }
        app_json($payload);
    }

    if (preg_match('~^admin/applications/([a-f0-9]{32})(?:/(status|delete|restore|purge|download)(?:/(docx|cv))?)?$~D', $route, $m)) {
        $appId = $m[1];
        $action = $m[2] ?? '';
        $sub = $m[3] ?? '';
        $s = $db->prepare('SELECT * FROM applications WHERE id=?');
        $s->execute([$appId]);
        $record = $s->fetch();
        if (!$record) app_json(['success' => false, 'error' => 'Application not found.'], 404);
        $isArchived = !empty($record['deleted_at']);

        if ($action === '' && $method === 'GET') {
            app_require_capability($actor, 'view_applications');
            if ($isArchived && empty($actor['capabilities']['view_archived'])) {
                app_json(['success' => false, 'error' => 'Application not found.'], 404);
            }
            app_audit($db, $record['id'], 'staff_view', $staff, $actor['role'], $record['ref_number']);
            $detail = app_admin_record($record);
            $detail['rawData'] = json_decode($record['data_json'], true, 512, JSON_THROW_ON_ERROR);
            app_json(['success' => true, 'application' => $detail]);
        }

        if ($action === 'download' && in_array($sub, ['docx', 'cv'], true) && $method === 'GET') {
            app_require_capability($actor, 'view_applications');
            if ($isArchived && empty($actor['capabilities']['view_archived'])) {
                app_json(['success' => false, 'error' => 'Application not found.'], 404);
            }
            if (in_array($record['status'], ['processing', 'failed'], true)) {
                app_json(['success' => false, 'error' => 'Application document is not completed.'], 409);
            }
            app_audit($db, $record['id'], 'staff_download_' . $sub, $staff, $actor['role'], $record['ref_number']);
            app_stream($record, $sub);
        }

        if ($action === 'status' && $method === 'POST') {
            app_require_capability($actor, 'update_status');
            $status = $body['status'] ?? '';
            if (!in_array($status, ['submitted', 'under_review', 'shortlisted', 'rejected'], true)) {
                app_json(['success' => false, 'error' => 'Invalid review status.'], 422);
            }
            $db->beginTransaction();
            $u = $db->prepare("UPDATE applications SET status=?,updated_at=? WHERE id=? AND deleted_at IS NULL AND status NOT IN ('processing','failed')");
            $u->execute([$status, gmdate('c'), $appId]);
            if (!$u->rowCount()) {
                $db->rollBack();
                app_json(['success' => false, 'error' => 'An active completed application is required.'], 409);
            }
            app_audit($db, $appId, 'status_' . $status, $staff, $actor['role'], $record['ref_number'], ['previous_status' => $record['status'], 'new_status' => $status]);
            $db->commit();
            app_json(['success' => true]);
        }

        if ($action === 'delete' && $method === 'POST') {
            app_require_capability($actor, 'delete_applications');
            $confirmRef = is_string($body['confirmRef'] ?? null) ? trim($body['confirmRef']) : '';
            $reason = is_string($body['reason'] ?? null) ? trim($body['reason']) : '';
            $note = is_string($body['note'] ?? null) ? trim(mb_substr($body['note'], 0, 500, 'UTF-8')) : '';
            $mode = is_string($body['mode'] ?? null) ? trim($body['mode']) : 'archive';

            if ($confirmRef === '' || !hash_equals($record['ref_number'], $confirmRef)) {
                app_json(['success' => false, 'error' => 'Confirmation Application Ref does not match ' . $record['ref_number'] . '.'], 422);
            }
            if (!in_array($reason, APP_DELETE_REASONS, true)) {
                app_json(['success' => false, 'error' => 'Select a valid deletion reason.'], 422);
            }
            if ($reason === 'Other' && $note === '') {
                app_json(['success' => false, 'error' => 'Provide details when selecting "Other" as the deletion reason.'], 422);
            }
            if (!in_array($mode, ['archive', 'purge'], true)) {
                app_json(['success' => false, 'error' => 'Invalid delete mode.'], 422);
            }

            $storedReason = $note !== '' ? ($reason . ': ' . $note) : $reason;
            if ($mode === 'purge') {
                app_require_capability($actor, 'purge_applications');
                if (empty($body['confirmPermanent'])) {
                    app_json(['success' => false, 'error' => 'Explicit permanent purge acknowledgment is required.'], 422);
                }
                app_purge_application($db, $record, $staff, $actor['role'], 'application_purged', $storedReason, $note);
                app_json(['success' => true, 'mode' => 'purge', 'refNumber' => $record['ref_number']]);
            }

            if ($isArchived) app_json(['success' => false, 'error' => 'Application is already archived.'], 409);
            $now = gmdate('c');
            $db->beginTransaction();
            $u = $db->prepare('UPDATE applications SET deleted_at=?, deleted_by=?, delete_reason=?, updated_at=? WHERE id=? AND deleted_at IS NULL');
            $u->execute([$now, $staff, $storedReason, $now, $appId]);
            if (!$u->rowCount()) {
                $db->rollBack();
                app_json(['success' => false, 'error' => 'Application could not be archived.'], 409);
            }
            app_audit($db, $appId, 'application_archived', $staff, $actor['role'], $record['ref_number'], ['reason' => $reason, 'note' => $note !== '' ? $note : null]);
            $db->commit();
            app_json([
                'success' => true,
                'mode' => 'archive',
                'refNumber' => $record['ref_number'],
                'deletedAt' => $now,
                'autoPurgeAt' => gmdate('c', strtotime($now) + 30 * 86400),
            ]);
        }

        if ($action === 'restore' && $method === 'POST') {
            app_require_capability($actor, 'restore_applications');
            if (!$isArchived) app_json(['success' => false, 'error' => 'Application is not archived.'], 409);
            $now = gmdate('c');
            $db->beginTransaction();
            $u = $db->prepare('UPDATE applications SET deleted_at=NULL, deleted_by=NULL, delete_reason=NULL, updated_at=? WHERE id=? AND deleted_at IS NOT NULL');
            $u->execute([$now, $appId]);
            if (!$u->rowCount()) {
                $db->rollBack();
                app_json(['success' => false, 'error' => 'Application could not be restored.'], 409);
            }
            app_audit($db, $appId, 'application_restored', $staff, $actor['role'], $record['ref_number'], ['previous_reason' => $record['delete_reason']]);
            $db->commit();
            app_json(['success' => true, 'refNumber' => $record['ref_number']]);
        }

        if ($action === 'purge' && $method === 'POST') {
            app_require_capability($actor, 'purge_applications');
            $confirmRef = is_string($body['confirmRef'] ?? null) ? trim($body['confirmRef']) : '';
            $reason = is_string($body['reason'] ?? null) ? trim($body['reason']) : '';
            $note = is_string($body['note'] ?? null) ? trim(mb_substr($body['note'], 0, 500, 'UTF-8')) : '';
            if ($confirmRef === '' || !hash_equals($record['ref_number'], $confirmRef)) {
                app_json(['success' => false, 'error' => 'Confirmation Application Ref does not match ' . $record['ref_number'] . '.'], 422);
            }
            if (empty($body['confirmPermanent'])) {
                app_json(['success' => false, 'error' => 'Explicit permanent purge acknowledgment is required.'], 422);
            }
            $effectiveReason = $reason !== '' ? $reason : ($record['delete_reason'] ?? 'Manual permanent purge');
            app_purge_application($db, $record, $staff, $actor['role'], 'application_purged', $effectiveReason, $note);
            app_json(['success' => true, 'refNumber' => $record['ref_number']]);
        }
    }

    // User Management (Superintendent Admin only)
    if ($route === 'admin/users' && $method === 'GET') {
        app_require_capability($actor, 'manage_users');
        $rows = $db->query('SELECT * FROM admin_users ORDER BY CASE role WHEN \'superintendent_admin\' THEN 1 WHEN \'crewing_officer\' THEN 2 ELSE 3 END, name ASC')->fetchAll();
        app_json(['success' => true, 'users' => array_map('app_admin_user_record', $rows)]);
    }

    if ($route === 'admin/users' && $method === 'POST') {
        app_require_capability($actor, 'manage_users');
        $name = is_string($body['name'] ?? null) ? trim(mb_substr($body['name'], 0, 120, 'UTF-8')) : '';
        $username = is_string($body['username'] ?? null) ? trim(mb_substr($body['username'], 0, 120, 'UTF-8')) : '';
        $role = is_string($body['role'] ?? null) ? trim($body['role']) : '';
        $status = is_string($body['status'] ?? null) ? trim($body['status']) : 'active';
        $customPassword = is_string($body['temporaryPassword'] ?? null) ? $body['temporaryPassword'] : '';

        if (strlen($name) < 2) app_json(['success' => false, 'error' => 'Full name must be at least 2 characters.'], 422);
        if (!preg_match('/^[a-zA-Z0-9._@+-]{3,120}$/D', $username)) {
            app_json(['success' => false, 'error' => 'Username/Email must be 3–120 characters (letters, digits, ., _, -, +, @).'], 422);
        }
        if (!app_valid_role($role)) app_json(['success' => false, 'error' => 'Invalid role selected.'], 422);
        if (!in_array($status, ['active', 'disabled'], true)) app_json(['success' => false, 'error' => 'Invalid account status.'], 422);

        $exists = $db->prepare('SELECT 1 FROM admin_users WHERE lower(username)=lower(?) LIMIT 1');
        $exists->execute([$username]);
        if ($exists->fetchColumn()) {
            app_json(['success' => false, 'error' => 'A user with this username/email already exists.'], 409);
        }

        $tempPassword = $customPassword !== '' ? $customPassword : app_generate_temp_password();
        if ($customPassword !== '') {
            if ($err = app_validate_password_strength($tempPassword)) {
                app_json(['success' => false, 'error' => $err], 422);
            }
        }
        $now = gmdate('c');
        $newId = bin2hex(random_bytes(16));
        $db->beginTransaction();
        $db->prepare('INSERT INTO admin_users(id,name,username,role,status,password_hash,force_password_change,created_at,updated_at,created_by) VALUES(?,?,?,?,?,?,1,?,?,?)')
            ->execute([$newId, $name, $username, $role, $status, password_hash($tempPassword, PASSWORD_DEFAULT), $now, $now, $staff]);
        app_audit($db, null, 'user_created', $staff, $actor['role'], $username, ['target_name' => $name, 'role' => $role, 'status' => $status]);
        $db->commit();

        $created = $db->prepare('SELECT * FROM admin_users WHERE id=?');
        $created->execute([$newId]);
        app_json([
            'success' => true,
            'user' => app_admin_user_record($created->fetch()),
            'temporaryPassword' => $tempPassword,
        ]);
    }

    if (preg_match('~^admin/users/([a-f0-9]{32})/(update|reset-password)$~D', $route, $um) && $method === 'POST') {
        $targetId = $um[1];
        $action = $um[2];
        $s = $db->prepare('SELECT * FROM admin_users WHERE id=? LIMIT 1');
        $s->execute([$targetId]);
        $target = $s->fetch();
        if (!$target) app_json(['success' => false, 'error' => 'Staff account not found.'], 404);

        if ($action === 'update') {
            app_require_capability($actor, 'manage_users');
            $newName = array_key_exists('name', $body) && is_string($body['name']) ? trim(mb_substr($body['name'], 0, 120, 'UTF-8')) : $target['name'];
            $newRole = array_key_exists('role', $body) && is_string($body['role']) ? trim($body['role']) : $target['role'];
            $newStatus = array_key_exists('status', $body) && is_string($body['status']) ? trim($body['status']) : $target['status'];

            if (strlen($newName) < 2) app_json(['success' => false, 'error' => 'Full name must be at least 2 characters.'], 422);
            if (!app_valid_role($newRole)) app_json(['success' => false, 'error' => 'Invalid role selected.'], 422);
            if (!in_array($newStatus, ['active', 'disabled'], true)) app_json(['success' => false, 'error' => 'Invalid account status.'], 422);

            if ($target['id'] === $actor['id']) {
                if ($newStatus !== 'active') app_json(['success' => false, 'error' => 'You cannot disable your own signed-in account.'], 422);
                if ($newRole !== 'superintendent_admin') app_json(['success' => false, 'error' => 'You cannot demote your own Superintendent Admin role.'], 422);
            }
            if ($target['role'] === 'superintendent_admin' && $target['status'] === 'active' && ($newRole !== 'superintendent_admin' || $newStatus !== 'active')) {
                $others = $db->prepare("SELECT COUNT(*) FROM admin_users WHERE role='superintendent_admin' AND status='active' AND id != ?");
                $others->execute([$target['id']]);
                if ((int)$others->fetchColumn() < 1) {
                    app_json(['success' => false, 'error' => 'At least one active Superintendent Admin account must remain.'], 422);
                }
            }

            $now = gmdate('c');
            $db->beginTransaction();
            $db->prepare('UPDATE admin_users SET name=?, role=?, status=?, updated_at=? WHERE id=?')
                ->execute([$newName, $newRole, $newStatus, $now, $target['id']]);
            app_audit($db, null, 'user_updated', $staff, $actor['role'], $target['username'], [
                'old_name' => $target['name'],
                'new_name' => $newName,
                'old_role' => $target['role'],
                'new_role' => $newRole,
                'old_status' => $target['status'],
                'new_status' => $newStatus,
            ]);
            $db->commit();

            $updated = $db->prepare('SELECT * FROM admin_users WHERE id=?');
            $updated->execute([$target['id']]);
            app_json(['success' => true, 'user' => app_admin_user_record($updated->fetch())]);
        }

        if ($action === 'reset-password') {
            app_require_capability($actor, 'reset_passwords');
            $customPassword = is_string($body['temporaryPassword'] ?? null) ? $body['temporaryPassword'] : '';
            $tempPassword = $customPassword !== '' ? $customPassword : app_generate_temp_password();
            if ($customPassword !== '') {
                if ($err = app_validate_password_strength($tempPassword)) {
                    app_json(['success' => false, 'error' => $err], 422);
                }
            }
            $now = gmdate('c');
            $db->beginTransaction();
            $db->prepare('UPDATE admin_users SET password_hash=?, force_password_change=1, updated_at=? WHERE id=?')
                ->execute([password_hash($tempPassword, PASSWORD_DEFAULT), $now, $target['id']]);
            app_audit($db, null, 'password_reset', $staff, $actor['role'], $target['username'], [
                'target_user_id' => $target['id'],
                'force_password_change' => true,
            ]);
            $db->commit();

            $updated = $db->prepare('SELECT * FROM admin_users WHERE id=?');
            $updated->execute([$target['id']]);
            app_json([
                'success' => true,
                'user' => app_admin_user_record($updated->fetch()),
                'temporaryPassword' => $tempPassword,
            ]);
        }
    }

    if ($route === 'admin/audit' && $method === 'GET') {
        app_require_capability($actor, 'view_audit');
        $where = '1=1';
        $args = [];
        $eventFilter = mb_substr((string)($_GET['event'] ?? ''), 0, 80, 'UTF-8');
        if ($eventFilter !== '') {
            $where .= ' AND event=?';
            $args[] = $eventFilter;
        }
        $search = mb_substr((string)($_GET['search'] ?? ''), 0, 120, 'UTF-8');
        if ($search !== '') {
            $where .= ' AND (actor LIKE ? OR target_ref LIKE ? OR event LIKE ?)';
            array_push($args, '%' . $search . '%', '%' . $search . '%', '%' . $search . '%');
        }
        $limit = max(1, min(200, (int)($_GET['limit'] ?? 100)));
        $stmt = $db->prepare('SELECT * FROM application_audit WHERE ' . $where . ' ORDER BY id DESC LIMIT ' . $limit);
        $stmt->execute($args);
        $events = array_map(static function (array $row): array {
            $details = null;
            if (!empty($row['details_json'])) {
                try {
                    $details = json_decode((string)$row['details_json'], true, 16, JSON_THROW_ON_ERROR);
                } catch (Throwable) {
                    $details = null;
                }
            }
            return [
                'id' => (int)$row['id'],
                'applicationId' => $row['application_id'],
                'event' => $row['event'],
                'actor' => $row['actor'],
                'actorRole' => $row['actor_role'] ?? null,
                'targetRef' => $row['target_ref'] ?? null,
                'details' => $details,
                'createdAt' => $row['created_at'],
            ];
        }, $stmt->fetchAll());
        app_json(['success' => true, 'events' => $events]);
    }

    app_json(['success' => false, 'error' => 'Endpoint not found.'], 404);
} catch (Throwable $e) {
    if (isset($db) && $db->inTransaction()) $db->rollBack();
    if ($e instanceof AppConfigurationException) {
        error_log('Application API configuration error: ' . $e->configurationCode);
        app_json(['success' => false, 'error' => $e->getMessage(), 'code' => $e->configurationCode], 503);
    }
    error_log('Application API error: ' . get_class($e));
    app_json(['success' => false, 'error' => 'Application service unavailable. Check server configuration.'], 503);
}

function app_admin_record(array $r): array {
    $record = [
        'id' => $r['id'],
        'refNumber' => $r['ref_number'],
        'fullName' => $r['full_name'],
        'positionApplied' => $r['position_applied'],
        'email' => $r['email'],
        'phone' => $r['phone'],
        'indosNumber' => $r['indos_number'],
        'status' => $r['status'],
        'submittedAt' => $r['submitted_at'],
        'updatedAt' => $r['updated_at'],
        'cvOriginalName' => $r['cv_name'],
        'cvSizeKb' => round(($r['cv_size'] ?? 0) / 1024),
        'hasDocx' => !empty($r['docx_path']),
    ];
    if (!empty($r['deleted_at'])) {
        $deletedTs = strtotime((string)$r['deleted_at']) ?: time();
        $purgeTs = $deletedTs + (30 * 86400);
        $record['deletedAt'] = $r['deleted_at'];
        $record['deletedBy'] = $r['deleted_by'] ?? null;
        $record['deleteReason'] = $r['delete_reason'] ?? null;
        $record['autoPurgeAt'] = gmdate('c', $purgeTs);
        $record['daysRemaining'] = max(0, (int)ceil(($purgeTs - time()) / 86400));
    }
    return $record;
}

function app_admin_user_record(array $u): array {
    return [
        'id' => $u['id'],
        'name' => $u['name'],
        'username' => $u['username'],
        'role' => $u['role'],
        'roleLabel' => app_role_label($u['role']),
        'status' => $u['status'],
        'forcePasswordChange' => ((int)($u['force_password_change'] ?? 0)) === 1,
        'passwordChangedAt' => $u['password_changed_at'] ?? null,
        'lastLoginAt' => $u['last_login_at'] ?? null,
        'createdAt' => $u['created_at'],
        'updatedAt' => $u['updated_at'],
        'createdBy' => $u['created_by'] ?? null,
    ];
}

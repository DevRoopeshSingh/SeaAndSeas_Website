<?php
declare(strict_types=1);
require_once __DIR__ . '/mailer.php';
load_env_file();
date_default_timezone_set('UTC');
ini_set('display_errors', '0');
umask(0077);

// Only fixed configuration messages may reach an unauthenticated API response.
// Never include filesystem paths, credentials, SQL or the underlying exception text.
class AppConfigurationException extends RuntimeException {
    public function __construct(public readonly string $configurationCode, string $message, ?Throwable $previous=null) {
        parent::__construct($message,0,$previous);
    }
}
function app_configuration_failure(string $code,string $message,?Throwable $previous=null): never {
    throw new AppConfigurationException($code,$message,$previous);
}

function app_schema(): array {
    static $schema;
    return $schema ??= json_decode(file_get_contents(__DIR__.'/../js/application-schema.json'), true, 512, JSON_THROW_ON_ERROR);
}
function app_today(): string { return (new DateTimeImmutable('now',new DateTimeZone('Asia/Kolkata')))->format('Y-m-d'); }
function app_root(): string {
    static $root;
    if ($root) return $root;
    $configured = get_env_var('APPLICATION_PRIVATE_DIR');
    $absolute=PHP_OS_FAMILY==='Windows'
        ? $configured && preg_match('~^[A-Za-z]:[\\\\/]~',$configured)
        : $configured && str_starts_with($configured,'/');
    if (!$absolute) app_configuration_failure('private_storage_path_invalid','Configure APPLICATION_PRIVATE_DIR as an absolute path for this server OS, outside the web root. Do not use a local development path.');
    if (!is_dir($configured) && !mkdir($configured, 0700, true)) app_configuration_failure('private_storage_unavailable','Private application storage cannot be created or accessed. Check the folder, open_basedir and site account permissions.');
    $resolved = str_replace('\\', '/', realpath($configured) ?: '');
    if ($resolved === '') app_configuration_failure('private_storage_unavailable','Private application storage cannot be resolved. Check the folder, open_basedir and site account permissions.');
    $web = str_replace('\\', '/', realpath(__DIR__.'/..'));
    $documentRoot = str_replace('\\', '/', realpath($_SERVER['DOCUMENT_ROOT'] ?? $web) ?: $web);
    foreach ([$web,$documentRoot] as $public) {
        $candidate = PHP_OS_FAMILY === 'Windows' ? strtolower($resolved) : $resolved;
        $public = PHP_OS_FAMILY === 'Windows' ? strtolower($public) : $public;
        if ($candidate === $public || str_starts_with($candidate, rtrim($public,'/').'/')) app_configuration_failure('private_storage_public','Private application storage must be outside the document root. Configure a private folder before using the application service.');
    }
    if (!is_writable($resolved)) app_configuration_failure('private_storage_not_writable','Private application storage is not writable. Grant the site PHP account access to the private folder.');
    foreach (['files','sessions'] as $dir) {
        $directory=$resolved.'/'.$dir;
        if (!is_dir($directory) && !mkdir($directory,0700)) app_configuration_failure('private_subdirectory_unavailable','Private application files or sessions cannot be created. Check the site PHP account permissions.');
        if (!is_writable($directory)) app_configuration_failure('private_subdirectory_not_writable','Private application files or sessions are not writable. Check the site PHP account permissions.');
    }
    return $root = $resolved;
}
function app_db(): PDO {
    static $db;
    if ($db) return $db;
    if (!extension_loaded('pdo_sqlite')) app_configuration_failure('sqlite_driver_unavailable','Enable PDO SQLite for the PHP handler serving this website.');
    $root=app_root();
    $migration=__DIR__.'/../migrations/001_applications.sql';
    $migration2=__DIR__.'/../migrations/002_admin_rbac_and_lifecycle.sql';
    if (!is_file($migration)||!is_readable($migration)) app_configuration_failure('database_migration_missing','The application database migration is missing or unreadable. Upload migrations/001_applications.sql and check site account access.');
    if (!is_file($migration2)||!is_readable($migration2)) app_configuration_failure('database_migration_missing','The application database migration is missing or unreadable. Upload migrations/002_admin_rbac_and_lifecycle.sql and check site account access.');
    $sql=file_get_contents($migration);
    $sql2=file_get_contents($migration2);
    if ($sql===false||trim($sql)===''||$sql2===false||trim($sql2)==='') app_configuration_failure('database_migration_missing','The application database migration cannot be read. Upload migration SQL files and check site account access.');
    try {
        $connection=new PDO('sqlite:'.$root.'/applications.sqlite',null,null,[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    } catch (PDOException $e) {
        app_configuration_failure('database_open_failed','The private application database cannot be opened. Check the private folder and database permissions for the site PHP account.',$e);
    }
    try {
        $connection->exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
        $connection->exec($sql);
        $connection->exec($sql2);
        app_apply_migrations($connection);
        app_seed_env_admin($connection);
    } catch (PDOException $e) {
        app_configuration_failure('database_initialize_failed','The private application database cannot be initialized. Check database and journal permissions, disk space and the deployed migration. Run server preflight for details.',$e);
    }
    return $db=$connection;
}
function app_table_columns(PDO $db, string $table): array {
    $rows=$db->query('PRAGMA table_info('.$table.')')->fetchAll();
    return array_column($rows,'name');
}
function app_apply_migrations(PDO $db): void {
    $appCols=app_table_columns($db,'applications');
    foreach(['deleted_at'=>'TEXT DEFAULT NULL','deleted_by'=>'TEXT DEFAULT NULL','delete_reason'=>'TEXT DEFAULT NULL']as$col=>$def){
        if(!in_array($col,$appCols,true))$db->exec('ALTER TABLE applications ADD COLUMN '.$col.' '.$def);
    }
    $db->exec('CREATE INDEX IF NOT EXISTS applications_deleted_at ON applications(deleted_at, submitted_at DESC)');
    $auditCols=app_table_columns($db,'application_audit');
    foreach(['actor_role'=>'TEXT DEFAULT NULL','target_ref'=>'TEXT DEFAULT NULL','details_json'=>'TEXT DEFAULT NULL']as$col=>$def){
        if(!in_array($col,$auditCols,true))$db->exec('ALTER TABLE application_audit ADD COLUMN '.$col.' '.$def);
    }
    $db->exec('CREATE INDEX IF NOT EXISTS application_audit_created_at ON application_audit(created_at DESC)');
    if((int)$db->query('PRAGMA user_version')->fetchColumn()<2){
        $db->exec('PRAGMA user_version = 2');
    }
}
function app_seed_env_admin(PDO $db): void {
    $username=trim((string)get_env_var('ADMIN_USERNAME'));
    $hash=(string)get_env_var('ADMIN_PASSWORD_HASH');
    if($username===''||$hash===''||password_get_info($hash)['algo']===null)return;
    $check=$db->prepare('SELECT id FROM admin_users WHERE lower(username)=lower(?) LIMIT 1');
    $check->execute([$username]);
    if($check->fetchColumn())return;
    $now=gmdate('c');
    $stmt=$db->prepare("INSERT INTO admin_users(id,name,username,role,status,password_hash,force_password_change,created_at,updated_at,created_by) VALUES(?,?,?,'superintendent_admin','active',?,0,?,?,?)");
    $stmt->execute([bin2hex(random_bytes(16)),'Superintendent Admin',$username,$hash,$now,$now,'env_bootstrap']);
}
function app_audit(PDO $db, ?string $id, string $event, string $actor='applicant', ?string $actorRole=null, ?string $targetRef=null, ?array $details=null): void {
    $detailsJson=$details!==null?json_encode($details,JSON_UNESCAPED_SLASHES|JSON_UNESCAPED_UNICODE):null;
    $db->prepare('INSERT INTO application_audit(application_id,event,actor,actor_role,target_ref,details_json,created_at) VALUES(?,?,?,?,?,?,?)')->execute([$id,$event,$actor,$actorRole,$targetRef,$detailsJson,gmdate('c')]);
}
function app_json(array $body, int $status=200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    echo json_encode($body, JSON_THROW_ON_ERROR); exit;
}
function app_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    ini_set('session.use_strict_mode','1');
    ini_set('session.use_only_cookies','1');
    session_save_path(app_root().'/sessions');
    session_name('SS_APPLICATION_SESSION');
    session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>get_env_var('APP_ENV','production') !== 'local','httponly'=>true,'samesite'=>'Strict']);
    session_start();
}
function app_valid_role(string $role): bool {
    return in_array($role, ['superintendent_admin', 'crewing_officer', 'auditor'], true);
}
function app_role_label(string $role): string {
    return match ($role) {
        'superintendent_admin' => 'Superintendent Admin',
        'crewing_officer' => 'Crewing Officer',
        'auditor' => 'Read-Only / Auditor',
        default => $role,
    };
}
function app_role_capabilities(string $role): array {
    $isAdmin = $role === 'superintendent_admin';
    $canReview = $isAdmin || $role === 'crewing_officer';
    return [
        'view_applications' => in_array($role, ['superintendent_admin', 'crewing_officer', 'auditor'], true),
        'update_status' => $canReview,
        'manage_settings' => $isAdmin,
        'delete_applications' => $isAdmin,
        'view_archived' => $isAdmin,
        'restore_applications' => $isAdmin,
        'purge_applications' => $isAdmin,
        'manage_users' => $isAdmin,
        'reset_passwords' => $isAdmin,
        'view_audit' => $isAdmin,
        'change_password' => true,
    ];
}
function app_admin(bool $allowDuringForceReset = false): array {
    app_session();
    $userId = $_SESSION['user_id'] ?? '';
    $staff = $_SESSION['staff'] ?? '';
    if (($userId === '' && $staff === '') || ($_SESSION['expires'] ?? 0) < time()) {
        app_json(['success' => false, 'error' => 'Staff sign-in required.'], 401);
    }
    $db = app_db();
    if ($userId !== '') {
        $s = $db->prepare('SELECT * FROM admin_users WHERE id=? LIMIT 1');
        $s->execute([$userId]);
    } else {
        $s = $db->prepare('SELECT * FROM admin_users WHERE lower(username)=lower(?) LIMIT 1');
        $s->execute([$staff]);
    }
    $user = $s->fetch();
    if (!$user || ($user['status'] ?? '') !== 'active') {
        $_SESSION = [];
        if (session_status() === PHP_SESSION_ACTIVE) session_destroy();
        app_json(['success' => false, 'error' => 'Your staff account is disabled or no longer active.'], 401);
    }
    $forceChange = ((int)($user['force_password_change'] ?? 0)) === 1;
    $_SESSION['user_id'] = $user['id'];
    $_SESSION['staff'] = $user['username'];
    $_SESSION['name'] = $user['name'];
    $_SESSION['role'] = $user['role'];
    $_SESSION['force_password_change'] = $forceChange ? 1 : 0;
    if (!$allowDuringForceReset && $forceChange) {
        app_json([
            'success' => false,
            'code' => 'PASSWORD_CHANGE_REQUIRED',
            'error' => 'You must change your temporary password before accessing the portal.',
        ], 403);
    }
    return [
        'id' => $user['id'],
        'username' => $user['username'],
        'name' => $user['name'],
        'role' => $user['role'],
        'roleLabel' => app_role_label($user['role']),
        'status' => $user['status'],
        'forcePasswordChange' => $forceChange,
        'capabilities' => app_role_capabilities($user['role']),
    ];
}
function app_require_capability(array $actor, string $capability): void {
    if (empty($actor['capabilities'][$capability])) {
        app_json(['success' => false, 'error' => 'Insufficient permissions for this action.'], 403);
    }
}
function app_validate_password_strength(string $password): ?string {
    $len = strlen($password);
    if ($len < 10 || $len > 128) return 'Password must be between 10 and 128 characters.';
    if (preg_match('/[\x00-\x1F\x7F]/', $password)) return 'Password contains invalid control characters.';
    if (!preg_match('/[a-z]/', $password)) return 'Password must include at least one lowercase letter.';
    if (!preg_match('/[A-Z]/', $password)) return 'Password must include at least one uppercase letter.';
    if (!preg_match('/[0-9]/', $password)) return 'Password must include at least one number.';
    if (!preg_match('/[^a-zA-Z0-9]/', $password)) return 'Password must include at least one special character.';
    return null;
}
function app_generate_temp_password(): string {
    $sets = [
        'abcdefghijkmnpqrstuvwxyz',
        'ABCDEFGHJKLMNPQRSTUVWXYZ',
        '23456789',
        '!@#$%&*?',
    ];
    $all = implode('', $sets);
    $chars = [];
    foreach ($sets as $set) {
        $chars[] = $set[random_int(0, strlen($set) - 1)];
    }
    for ($i = count($chars); $i < 14; $i++) {
        $chars[] = $all[random_int(0, strlen($all) - 1)];
    }
    for ($i = count($chars) - 1; $i > 0; $i--) {
        $j = random_int(0, $i);
        [$chars[$i], $chars[$j]] = [$chars[$j], $chars[$i]];
    }
    return implode('', $chars);
}
function app_list_application_files(string $applicationId): array {
    if (!preg_match('/^[a-f0-9]{32}$/D', $applicationId)) return [];
    $base = str_replace('\\', '/', realpath(app_root() . '/files') ?: '');
    if ($base === '') return [];
    $dir = $base . '/' . $applicationId;
    if (!is_dir($dir)) return [];
    $realDir = str_replace('\\', '/', realpath($dir) ?: '');
    $cmpDir = PHP_OS_FAMILY === 'Windows' ? strtolower($realDir) : $realDir;
    $cmpBase = PHP_OS_FAMILY === 'Windows' ? strtolower($base) : $base;
    if ($realDir === '' || !str_starts_with($cmpDir, rtrim($cmpBase, '/') . '/')) return [];
    $entries = scandir($realDir);
    if (!is_array($entries)) return [];
    $files = [];
    foreach ($entries as $entry) {
        if ($entry === '.' || $entry === '..') continue;
        $full = $realDir . '/' . $entry;
        $realFile = str_replace('\\', '/', realpath($full) ?: '');
        $cmpFile = PHP_OS_FAMILY === 'Windows' ? strtolower($realFile) : $realFile;
        if ($realFile !== '' && is_file($realFile) && str_starts_with($cmpFile, rtrim($cmpDir, '/') . '/')) {
            $files[] = $entry;
        }
    }
    return $files;
}
function app_delete_application_files(string $applicationId): array {
    $files = app_list_application_files($applicationId);
    $base = str_replace('\\', '/', realpath(app_root() . '/files') ?: '');
    if ($base === '') return [];
    $dir = $base . '/' . $applicationId;
    $realDir = str_replace('\\', '/', realpath($dir) ?: '');
    $cmpDir = PHP_OS_FAMILY === 'Windows' ? strtolower($realDir) : $realDir;
    $cmpBase = PHP_OS_FAMILY === 'Windows' ? strtolower($base) : $base;
    if ($realDir === '' || !is_dir($realDir) || !str_starts_with($cmpDir, rtrim($cmpBase, '/') . '/')) return [];
    $deleted = [];
    foreach ($files as $entry) {
        $full = $realDir . '/' . $entry;
        $realFile = str_replace('\\', '/', realpath($full) ?: '');
        $cmpFile = PHP_OS_FAMILY === 'Windows' ? strtolower($realFile) : $realFile;
        if ($realFile !== '' && is_file($realFile) && str_starts_with($cmpFile, rtrim($cmpDir, '/') . '/') && unlink($realFile)) {
            $deleted[] = $entry;
        }
    }
    $remaining = @scandir($realDir);
    if (is_array($remaining) && count(array_diff($remaining, ['.', '..'])) === 0) {
        @rmdir($realDir);
    }
    return $deleted;
}
function app_purge_application(PDO $db, array $record, string $actor, string $actorRole, string $event = 'application_purged', ?string $reason = null, ?string $note = null): void {
    $id = (string)$record['id'];
    $plannedFiles = app_list_application_files($id);
    $ownTx = !$db->inTransaction();
    if ($ownTx) $db->beginTransaction();
    try {
        $db->prepare('DELETE FROM application_notifications WHERE application_id=?')->execute([$id]);
        $del = $db->prepare('DELETE FROM applications WHERE id=?');
        $del->execute([$id]);
        if ($del->rowCount() < 1) {
            if ($ownTx && $db->inTransaction()) $db->rollBack();
            return;
        }
        $details = [
            'reason' => $reason ?? ($record['delete_reason'] ?? null),
            'note' => $note !== null && $note !== '' ? $note : null,
            'deleted_by' => $record['deleted_by'] ?? null,
            'deleted_at' => $record['deleted_at'] ?? null,
            'applicant_name' => $record['full_name'] ?? null,
            'purged_files' => $plannedFiles,
        ];
        app_audit($db, $id, $event, $actor, $actorRole, $record['ref_number'] ?? null, $details);
        if ($ownTx) $db->commit();
    } catch (Throwable $e) {
        if ($ownTx && $db->inTransaction()) $db->rollBack();
        throw $e;
    }
    app_delete_application_files($id);
}
function app_purge_expired_applications(PDO $db, string $actor = 'system', string $actorRole = 'system', int $retentionDays = 30): int {
    $s = $db->prepare("SELECT * FROM applications WHERE deleted_at IS NOT NULL AND (julianday('now') - julianday(deleted_at)) >= CAST(? AS REAL)");
    $s->bindValue(1, $retentionDays, PDO::PARAM_INT);
    $s->execute();
    $expired = $s->fetchAll();
    $count = 0;
    foreach ($expired as $record) {
        app_purge_application(
            $db,
            $record,
            $actor,
            $actorRole,
            'auto_purged',
            $record['delete_reason'] ?? '30-day archive retention expired'
        );
        $count++;
    }
    return $count;
}
function app_maybe_sweep_expired_applications(PDO $db, array $actor): int {
    if (($actor['role'] ?? '') !== 'superintendent_admin') return 0;
    $now = time();
    $s = $db->prepare("SELECT value FROM system_settings WHERE key='last_auto_purge_ts' LIMIT 1");
    $s->execute();
    $lastTs = (int)($s->fetchColumn() ?: 0);
    if ($lastTs > 0 && ($now - $lastTs) < 3600) return 0;
    $purged = app_purge_expired_applications($db, $actor['username'], $actor['role']);
    $db->prepare("INSERT INTO system_settings(key, value, updated_at) VALUES('last_auto_purge_ts', ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at")
        ->execute([(string)$now, gmdate('c')]);
    return $purged;
}
function app_csrf(): void {
    if (!hash_equals($_SESSION['csrf']??'', $_SERVER['HTTP_X_CSRF_TOKEN']??'') || empty($_SESSION['csrf'])) app_json(['success'=>false,'error'=>'Please refresh and sign in again.'],403);
}
function app_rate(string $action, int $max, int $seconds): void {
    $db=app_db();
    $bucket=hash('sha256',$action.':'.($_SERVER['REMOTE_ADDR']??'unknown'));
    $db->exec('DELETE FROM rate_limits WHERE expires < '.time());
    $db->prepare('INSERT INTO rate_limits(bucket,attempts,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1')->execute([$bucket,time()+$seconds]);
    $s=$db->prepare('SELECT attempts FROM rate_limits WHERE bucket=?');$s->execute([$bucket]);
    if ((int)$s->fetchColumn()>$max) app_json(['success'=>false,'error'=>'Too many attempts. Please try again later.'],429);
}
function app_get_settings(): array {
    $defaults=['enable_applicant_photo'=>false,'enable_applicant_signature'=>false];
    try {
        $db=app_db();
        $db->exec('CREATE TABLE IF NOT EXISTS system_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)');
        $stmt=$db->query('SELECT key, value FROM system_settings');
        $rows=$stmt->fetchAll(PDO::FETCH_KEY_PAIR);
        if(isset($rows['enable_applicant_photo']))$defaults['enable_applicant_photo']=$rows['enable_applicant_photo']==='1';
        if(isset($rows['enable_applicant_signature']))$defaults['enable_applicant_signature']=$rows['enable_applicant_signature']==='1';
    }catch(Throwable){}
    return $defaults;
}
function app_save_settings(array $settings): array {
    $db=app_db();
    $db->exec('CREATE TABLE IF NOT EXISTS system_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)');
    $now=gmdate('c');
    $stmt=$db->prepare('INSERT INTO system_settings(key, value, updated_at) VALUES(?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at');
    if(array_key_exists('enable_applicant_photo',$settings)){
        $stmt->execute(['enable_applicant_photo',!empty($settings['enable_applicant_photo'])?'1':'0',$now]);
    }
    if(array_key_exists('enable_applicant_signature',$settings)){
        $stmt->execute(['enable_applicant_signature',!empty($settings['enable_applicant_signature'])?'1':'0',$now]);
    }
    return app_get_settings();
}
function app_file(string $relative): string {
    if (!preg_match('~^files/[a-f0-9]{32}/(application\.docx|cv\.(pdf|doc|docx))$~D',$relative)) throw new RuntimeException('Invalid private file reference.');
    $path=app_root().'/'.$relative;
    $real = str_replace('\\','/',realpath($path) ?: '');
    $base = app_root().'/files/';
    if(PHP_OS_FAMILY === 'Windows') {$real=strtolower($real);$base=strtolower($base);}
    if (!is_file($path) || !str_starts_with($real,$base)) throw new RuntimeException('Private file unavailable.');
    return $path;
}
function app_stream(array $record, string $type): never {
    $relative=$type==='docx'?$record['docx_path']:$record['cv_path'];
    $path=app_file($relative??'');
    if($type==='docx'&&!empty($record['data_json'])){
        try {
            $data=json_decode($record['data_json'],true,512,JSON_THROW_ON_ERROR);
            if(is_array($data)){
                require_once __DIR__.'/application_docx.php';
                $folder=dirname($path);
                $pPhoto=null;
                foreach(['photo.jpg','photo.jpeg','photo.png','photo.webp']as$pf)if(is_file($folder.'/'.$pf)){$pPhoto=$folder.'/'.$pf;break;}
                $pSig=is_file($folder.'/signature.png')?$folder.'/signature.png':null;
                app_generate_docx($data,$record['ref_number'],$path,$pPhoto,$pSig);
            }
        }catch(Throwable $e){
            error_log('DOCX streaming refresh fallback: '.$e->getMessage());
        }
    }
    $filename=$type==='docx'?$record['ref_number'].'.docx':preg_replace('/[^a-zA-Z0-9._-]/','_', $record['cv_name']);
    header('Cache-Control: private, no-store');header('Referrer-Policy: no-referrer');header('X-Content-Type-Options: nosniff');
    header('Content-Type: '.($type==='docx'?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/octet-stream'));
    header('Content-Disposition: attachment; filename="'.$filename.'"');header('Content-Length: '.filesize($path));
    readfile($path);exit;
}

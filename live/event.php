<?php
// Receives tracker.js beats. Same-origin only: the Origin host must be this site.
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
$site = parse_url($_SERVER['HTTP_ORIGIN'] ?? '', PHP_URL_HOST);
if (!$site || $site !== parse_url('//' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST)) { http_response_code(403); exit; }
$d = json_decode(file_get_contents('php://input', false, null, 0, 4096), true);
if (!is_array($d) || !is_string($d['sid'] ?? null) || $d['sid'] === '' || !is_string($d['page'] ?? null)
    || !in_array($d['kind'] ?? '', ['page', 'heartbeat'], true)) { http_response_code(400); exit; }
if (!in_array(preg_replace('/^www\./', '', $site), ['amdavad.life'], true)) { echo '{"ok":true}'; exit; } // count the real site only: ignore localhost and preview domains
require __DIR__ . '/db.php';
$page = explode('#', explode('?', $d['page'])[0])[0];
$db->prepare('insert into events values(?,?,?,?,?,?,?)')->execute([
    $site, substr($d['sid'], 0, 64), substr($page, 0, 300),
    substr((string)($d['source'] ?? 'Direct'), 0, 150), substr((string)($d['device'] ?? 'Unknown'), 0, 30),
    $d['kind'], microtime(true)]);
if (random_int(1, 50) === 1) $db->exec('delete from events where ts<' . (time() - 30 * 86400)); // 30-day retention
echo '{"ok":true}';

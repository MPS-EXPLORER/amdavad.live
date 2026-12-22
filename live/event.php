<?php
// Receives tracker.js beats. Same-origin only: the Origin host must be this site.
header('Cache-Control: no-store');
if ($_SERVER['REQUEST_METHOD'] !== 'POST') { http_response_code(405); exit; }
// Bots are not players: script and automated-browser user agents are turned away before anything is counted
$ua = $_SERVER['HTTP_USER_AGENT'] ?? '';
if ($ua === '' || preg_match('~HeadlessChrome|PhantomJS|Puppeteer|Playwright|Selenium|\b(bot|crawler|spider|scraper|curl|wget|python|node-fetch|axios|go-http|java|okhttp|postman|insomnia|httpie)\b~i', $ua)) { http_response_code(403); exit; }
$site = parse_url($_SERVER['HTTP_ORIGIN'] ?? '', PHP_URL_HOST);
if (!$site || $site !== parse_url('//' . ($_SERVER['HTTP_HOST'] ?? ''), PHP_URL_HOST)) { http_response_code(403); exit; }
$d = json_decode(file_get_contents('php://input', false, null, 0, 4096), true);
if (!is_array($d) || !is_string($d['sid'] ?? null) || $d['sid'] === '' || !is_string($d['page'] ?? null)
    || !in_array($d['kind'] ?? '', ['page', 'heartbeat'], true)) { http_response_code(400); exit; }
if (!in_array(preg_replace('/^www\./', '', $site), ['amdavad.life'], true)) { echo '{"ok":true}'; exit; } // count the real site only: ignore localhost and preview domains
require __DIR__ . '/db.php';
$page = explode('#', explode('?', $d['page'])[0])[0];
$sid = substr($d['sid'], 0, 64); $device = substr((string)($d['device'] ?? 'Unknown'), 0, 30);
// a real tab beats once in 5 s; a session beating faster is a script flooding the count: its beats are dropped
$prev = $db->query('select max(ts) from events where site=' . $db->quote($site) . ' and sid=' . $db->quote($sid))->fetchColumn();
if ($prev && microtime(true) - (float)$prev < 3.5 && $d['kind'] === 'heartbeat') { http_response_code(429); exit; }
$isNew = !$db->query('select 1 from events where site=' . $db->quote($site) . ' and sid=' . $db->quote($sid) . ' limit 1')->fetchColumn();
$m = (new DateTime('now', new DateTimeZone('Asia/Kolkata')))->format('Y-m');
$db->prepare('insert or ignore into months(site,m) values(?,?)')->execute([$site, $m]);
$db->prepare('update months set sessions=sessions+?, mobile=mobile+?, views=views+?, secs=secs+? where site=? and m=?')->execute([
    $isNew ? 1 : 0, ($isNew && $device === 'Mobile') ? 1 : 0, $d['kind'] === 'page' ? 1 : 0, $d['kind'] === 'heartbeat' ? 5 : 0, $site, $m]); // a heartbeat is 5 s of visible time
$db->prepare('insert into events values(?,?,?,?,?,?,?)')->execute([
    $site, $sid, substr($page, 0, 300),
    substr((string)($d['source'] ?? 'Direct'), 0, 150), $device,
    $d['kind'], microtime(true)]);
// Returning visitors: the first beat of a session with a visitor id counts one visit for that visitor
$vid = (string)($d['vid'] ?? '');
if (preg_match('/^[A-Za-z0-9-]{8,64}$/', $vid)) {
    $now = microtime(true);
    $seen = $db->prepare('select 1 from visits where site=? and session_id=? limit 1'); $seen->execute([$site, $sid]);
    if (!$seen->fetchColumn()) {
        $db->prepare('insert or ignore into visitors(site, visitor_id, first_seen, last_seen, total_visits) values(?,?,?,?,0)')->execute([$site, $vid, $now, $now]);
        $db->prepare('update visitors set total_visits=total_visits+1, last_seen=? where site=? and visitor_id=?')->execute([$now, $site, $vid]);
        $db->prepare('insert into visits(site, visitor_id, visited_at, page_url, session_id, device) values(?,?,?,?,?,?)')->execute([$site, $vid, $now, substr($page, 0, 300), $sid, $device]);
    } elseif ($d['kind'] === 'page') {
        $db->prepare('update visitors set last_seen=? where site=? and visitor_id=?')->execute([$now, $site, $vid]);
    }
}
if (random_int(1, 50) === 1) { // retention: events 30 days; visitors and their visits 400 days after the last visit
    $db->exec('delete from events where ts<' . (time() - 30 * 86400));
    $db->exec('delete from visitors where last_seen<' . (time() - 400 * 86400));
    $db->exec('delete from visits where visited_at<' . (time() - 400 * 86400));
}
echo '{"ok":true}';

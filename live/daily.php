<?php
// Users per India-time day (12 am to 12 am) plus the list of days for the dropdown.
// Same token as api.php. ?day=YYYY-MM-DD (default today) &site=<site> (default all websites).
header('Content-Type: application/json'); header('Cache-Control: no-store');
require __DIR__ . '/db.php';
$tokenFile = __DIR__ . '/data/token.txt';
if (!is_file($tokenFile)) { http_response_code(503); echo '{"error":"create live/data/token.txt"}'; exit; }
if (!hash_equals(trim(file_get_contents($tokenFile)), $_SERVER['HTTP_X_ADMIN_TOKEN'] ?? '')) { http_response_code(401); echo '{}'; exit; }
$tz = new DateTimeZone('Asia/Kolkata');
$today = (new DateTime('now', $tz))->format('Y-m-d');
$day = (string)($_GET['day'] ?? $today);
if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $day, $p) || !checkdate((int)$p[2], (int)$p[3], (int)$p[1])) $day = $today;
$site = (string)($_GET['site'] ?? '');
$start = (new DateTime($day . ' 00:00:00', $tz))->getTimestamp(); $end = $start + 86400;
$w = $site !== '' ? ' and site=?' : '';
// users that day = distinct visitors with any beat between 12 am and 12 am; a visit that runs past midnight counts on both days
$st = $db->prepare('select count(*) from (select distinct site,sid from events where ts>=? and ts<?' . $w . ') t');
$st->execute($site !== '' ? [$start, $end, $site] : [$start, $end]);
$users = (int)$st->fetchColumn();
$dates = [];
try { // days whose events were already cleared keep their total in `days`
    $st = $db->prepare('select coalesce(sum(users),0) from days where d=?' . $w);
    $st->execute($site !== '' ? [$day, $site] : [$day]);
    $users = max($users, (int)$st->fetchColumn());
    $dates = $db->query('select distinct d from days order by d desc limit 400')->fetchAll(PDO::FETCH_COLUMN);
} catch (Throwable $e) { }
$first = (float)$db->query('select min(ts) from events')->fetchColumn();
if ($first > 0) {
    $c = (new DateTime('@' . (int)$first))->setTimezone($tz)->setTime(0, 0);
    for ($i = 0; $i < 400 && $c->format('Y-m-d') <= $today; $i++) { $dates[] = $c->format('Y-m-d'); $c->modify('+1 day'); }
}
$dates[] = $today;
$dates = array_values(array_unique($dates)); rsort($dates);
echo json_encode(['today' => $today, 'day' => $day, 'users' => $users, 'dates' => $dates]);

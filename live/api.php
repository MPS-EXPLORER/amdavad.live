<?php
// Dashboard data. Needs the token stored in data/token.txt, sent as the X-Admin-Token header.
header('Content-Type: application/json'); header('Cache-Control: no-store');
require __DIR__ . '/db.php';
$tokenFile = __DIR__ . '/data/token.txt';
if (!is_file($tokenFile)) { http_response_code(503); echo '{"error":"create live/data/token.txt"}'; exit; }
if (!hash_equals(trim(file_get_contents($tokenFile)), $_SERVER['HTTP_X_ADMIN_TOKEN'] ?? '')) { http_response_code(401); echo '{}'; exit; }
$now = microtime(true);
$q = function ($sql, $args = []) use ($db) { $s = $db->prepare($sql); $s->execute($args); return $s; };
$active = $q('select site,sid,page,source,device,ts,(select min(b.ts) from events b where b.site=a.site and b.sid=a.sid) as started from events a where ts>? and rowid=(select max(b.rowid) from events b where b.site=a.site and b.sid=a.sid) order by ts desc', [$now - 15])->fetchAll(PDO::FETCH_ASSOC);
$today = $q('select count(*) from (select distinct site,sid from events where ts>?)', [$now - 86400])->fetchColumn();
// Day range for Recent page views (India time): today | 7d | month | all (all = everything kept, 30 days)
$ist = new DateTimeZone('Asia/Kolkata');
$range = $_GET['range'] ?? 'all';
$since = $range === 'today' ? (new DateTime('today', $ist))->getTimestamp()
    : ($range === '7d' ? $now - 7 * 86400
    : ($range === 'month' ? (new DateTime('first day of this month midnight', $ist))->getTimestamp() : 0));
$events = $q("select site,sid,page,kind,ts,(select min(b.ts) from events b where b.site=e.site and b.sid=e.sid) as started,(select max(b.ts) from events b where b.site=e.site and b.sid=e.sid) as last from events e where kind='page' and ts>=? order by rowid desc limit 500", [$since])->fetchAll(PDO::FETCH_ASSOC);
// Users this month straight from the months table (not from the range or the rows on screen)
$monthKey = (new DateTime('now', $ist))->format('Y-m');
$usersMonth = (int)$q('select coalesce(sum(sessions),0) from months where m=?', [$monthKey])->fetchColumn();
$months = $q("select site, m, sessions, views, secs, mobile from months where m >= '2026-12' order by m desc")->fetchAll(PDO::FETCH_ASSOC);
if (($_GET['csv'] ?? '') === 'visits') { header('Content-Type: text/csv; charset=utf-8'); $o = fopen('php://output', 'w'); fputcsv($o, ['Time', 'Website', 'Source', 'Device', 'Duration']); foreach ($q("select site, min(ts) s, max(ts) l, max(source) src, max(device) dev from events e group by site, sid order by s desc") as $r) fputcsv($o, [gmdate('Y-m-d H:i:s', (int)$r['s'] + 19800), $r['site'], $r['src'] ?: 'Direct', $r['dev'] ?: 'Unknown', gmdate('H:i:s', (int)($r['l'] - $r['s']))]); exit; }
if (isset($_GET['csv'])) { header('Content-Type: text/csv; charset=utf-8'); $o = fopen('php://output', 'w'); fputcsv($o, ['Site', 'Month', 'Visits', 'Page views', 'Average visit (min)', 'On phones %']); foreach ($months as $r) fputcsv($o, [$r['site'], $r['m'], $r['sessions'], $r['views'], $r['sessions'] ? round($r['secs'] / $r['sessions'] / 60, 1) : 0, $r['sessions'] ? round(100 * $r['mobile'] / $r['sessions']) : 0]); exit; }
echo json_encode(['active' => $active, 'today' => (int)$today, 'events' => $events, 'months' => $months, 'month' => $monthKey, 'users_month' => $usersMonth, 'now' => $now]);

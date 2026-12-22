<?php
// Dashboard data. Needs the token stored in data/token.txt, sent as the X-Admin-Token header.
header('Content-Type: application/json'); header('Cache-Control: no-store');
require __DIR__ . '/db.php';
$tokenFile = __DIR__ . '/data/token.txt';
if (!is_file($tokenFile)) { http_response_code(503); echo '{"error":"create live/data/token.txt"}'; exit; }
if (!hash_equals(trim(file_get_contents($tokenFile)), $_SERVER['HTTP_X_ADMIN_TOKEN'] ?? '')) { http_response_code(401); echo '{}'; exit; }
$now = microtime(true);
$q = function ($sql, $args = []) use ($db) { $s = $db->prepare($sql); $s->execute($args); return $s; };
$active = $q('select site,sid,page,source,device,ts,(select min(b.ts) from events b where b.site=a.site and b.sid=a.sid) as started,(select r.total_visits from visits v join visitors r on r.site=v.site and r.visitor_id=v.visitor_id where v.site=a.site and v.session_id=a.sid limit 1) as visit_no from events a where ts>? and rowid=(select max(b.rowid) from events b where b.site=a.site and b.sid=a.sid) order by ts desc', [$now - 15])->fetchAll(PDO::FETCH_ASSOC);
$today = $q('select count(*) from (select distinct site,sid from events where ts>?)', [$now - 86400])->fetchColumn();
// Day picker (India time): ?day=YYYY-MM-DD shows only that day's page views; no day = everything kept (30 days)
$ist = new DateTimeZone('Asia/Kolkata');
$day = preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['day'] ?? '') ? $_GET['day'] : '';
$since = $day ? (new DateTime($day . ' 00:00:00', $ist))->getTimestamp() : 0;
$until = $day ? $since + 86400 : 4e9;
$events = $q("select site,sid,page,kind,ts,(select min(b.ts) from events b where b.site=e.site and b.sid=e.sid) as started,(select max(b.ts) from events b where b.site=e.site and b.sid=e.sid) as last from events e where kind='page' and ts>=? and ts<? order by rowid desc limit 500", [$since, $until])->fetchAll(PDO::FETCH_ASSOC);
// Users per day and per site, straight from the database (distinct visitors; a visitor is counted on each day they were seen)
$days = $q("select site, strftime('%Y-%m-%d', ts, 'unixepoch', '+330 minutes') d, count(distinct sid) users, sum(kind='page') views from events group by site, d order by d desc")->fetchAll(PDO::FETCH_ASSOC);
// Users this month: distinct visitors since the first of the month, India time
$monthKey = (new DateTime('now', $ist))->format('Y-m');
$monthStart = (new DateTime('first day of this month midnight', $ist))->getTimestamp();
$monthUsers = $q("select site, count(distinct sid) users from events where ts>=? group by site", [$monthStart])->fetchAll(PDO::FETCH_ASSOC);
$usersMonth = array_sum(array_map(fn($r) => (int)$r['users'], $monthUsers));
$months = $q("select site, m, sessions, views, secs, mobile from months where m >= '2026-12' order by m desc")->fetchAll(PDO::FETCH_ASSOC);
// Returning visitors, for the chosen day or for all time. Returning = came on a visit that was not their first.
$ret = $q("select v.site, count(distinct v.visitor_id) visitors, count(distinct case when v.visited_at>r.first_seen then v.visitor_id end) returners, count(*) visits from visits v join visitors r on r.site=v.site and r.visitor_id=v.visitor_id where v.visited_at>=? and v.visited_at<? group by v.site", [$since, $until])->fetchAll(PDO::FETCH_ASSOC);
$buckets = $q("select site, case when total_visits=1 then '1' when total_visits=2 then '2' when total_visits<=5 then '3-5' when total_visits<=10 then '6-10' else '11+' end b, count(*) n from visitors r where exists(select 1 from visits v where v.site=r.site and v.visitor_id=r.visitor_id and v.visited_at>=? and v.visited_at<?) group by site, b", [$since, $until])->fetchAll(PDO::FETCH_ASSOC);
$loyal = $q("select r.site, r.visitor_id, r.total_visits, r.first_seen, r.last_seen, (select device from visits v where v.site=r.site and v.visitor_id=r.visitor_id order by visited_at desc limit 1) device from visitors r where r.total_visits>1 and exists(select 1 from visits v where v.site=r.site and v.visitor_id=r.visitor_id and v.visited_at>=? and v.visited_at<?) order by r.total_visits desc, r.last_seen desc limit 50", [$since, $until])->fetchAll(PDO::FETCH_ASSOC);
$trackedSince = $q('select min(first_seen) from visitors')->fetchColumn();
if (($_GET['csv'] ?? '') === 'visits') { header('Content-Type: text/csv; charset=utf-8'); $o = fopen('php://output', 'w'); fputcsv($o, ['Time', 'Website', 'Source', 'Device', 'Duration']); foreach ($q("select site, min(ts) s, max(ts) l, max(source) src, max(device) dev from events e group by site, sid order by s desc") as $r) fputcsv($o, [gmdate('Y-m-d H:i:s', (int)$r['s'] + 19800), $r['site'], $r['src'] ?: 'Direct', $r['dev'] ?: 'Unknown', gmdate('H:i:s', (int)($r['l'] - $r['s']))]); exit; }
if (isset($_GET['csv'])) { header('Content-Type: text/csv; charset=utf-8'); $o = fopen('php://output', 'w'); fputcsv($o, ['Site', 'Month', 'Visits', 'Page views', 'Average visit (min)', 'On phones %']); foreach ($months as $r) fputcsv($o, [$r['site'], $r['m'], $r['sessions'], $r['views'], $r['sessions'] ? round($r['secs'] / $r['sessions'] / 60, 1) : 0, $r['sessions'] ? round(100 * $r['mobile'] / $r['sessions']) : 0]); exit; }
echo json_encode(['active' => $active, 'today' => (int)$today, 'events' => $events, 'months' => $months, 'month' => $monthKey, 'users_month' => $usersMonth, 'month_users' => $monthUsers, 'days' => $days, 'returning' => $ret, 'buckets' => $buckets, 'loyal' => $loyal, 'tracked_since' => $trackedSince ? (float)$trackedSince : null, 'now' => $now]);

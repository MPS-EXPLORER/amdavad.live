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
$events = $q("select site,sid,page,kind,ts,(select min(b.ts) from events b where b.site=e.site and b.sid=e.sid) as started,(select max(b.ts) from events b where b.site=e.site and b.sid=e.sid) as last from events e where kind='page' order by rowid desc limit 100")->fetchAll(PDO::FETCH_ASSOC);
echo json_encode(['active' => $active, 'today' => (int)$today, 'events' => $events, 'now' => $now]);

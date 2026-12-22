<?php
// Shared SQLite handle. data/ holds the database and the admin token, so it is closed to the web.
$dir = __DIR__ . '/data';
if (!is_dir($dir)) mkdir($dir, 0755, true);
if (!is_file($dir . '/.htaccess')) file_put_contents($dir . '/.htaccess', "Require all denied\nDeny from all\n");
$db = new PDO('sqlite:' . $dir . '/events.db');
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$db->exec('create table if not exists events(site text, sid text, page text, source text, device text, kind text, ts real)');
$db->exec('create index if not exists event_time on events(ts)');
$db->exec('create index if not exists event_sid on events(site,sid)');
// Monthly totals per website, kept after the 30-day events are deleted. Anonymous: counts only, no session ids.
$db->exec('create table if not exists months(site text, m text, sessions integer default 0, views integer default 0, secs real default 0, mobile integer default 0, primary key(site,m))');
if (!$db->query('select 1 from months limit 1')->fetchColumn()) { // first run: count what events already holds (month in India time)
    $db->exec("insert or ignore into months select site, strftime('%Y-%m', s, 'unixepoch', '+330 minutes') m, count(*), sum(v), sum(l - s), sum(dev = 'Mobile') from (select site, sid, min(ts) s, max(ts) l, sum(kind = 'page') v, max(device) dev from events group by site, sid) group by site, m");
}
// Returning visitors. visitor_id is a random id kept in a first-party cookie (live_vid, 400 days), so a player
// who comes back is recognised. visits = one row per session (a tab), visitors = one row per id with its totals.
// Kept 400 days after the last visit (event.php deletes older rows), unlike events (30 days).
$db->exec('create table if not exists visitors(id integer primary key autoincrement, site text, visitor_id text, first_seen real, last_seen real, total_visits integer default 0, unique(site, visitor_id))');
$db->exec('create table if not exists visits(id integer primary key autoincrement, site text, visitor_id text, visited_at real, page_url text, session_id text, device text)');
$db->exec('create index if not exists visit_vid on visits(site, visitor_id)');
$db->exec('create index if not exists visit_sid on visits(site, session_id)');
$db->exec('create index if not exists visit_time on visits(visited_at)');
$db->exec('create index if not exists visitor_seen on visitors(last_seen)');

<?php
// Shared SQLite handle. data/ holds the database and the admin token, so it is closed to the web.
$dir = __DIR__ . '/data';
if (!is_dir($dir)) mkdir($dir, 0755, true);
if (!is_file($dir . '/.htaccess')) file_put_contents($dir . '/.htaccess', "Require all denied\nDeny from all\n");
$db = new PDO('sqlite:' . $dir . '/events.db');
$db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
$db->exec('create table if not exists events(site text, sid text, page text, source text, device text, kind text, ts real)');
$db->exec('create index if not exists event_time on events(ts)');

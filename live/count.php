<?php
// Public: only how many visitors are on amdavad.life right now (a heartbeat in the last 15 s, as in api.php).
// No token, and nothing about who they are.
header('Content-Type: application/json'); header('Cache-Control: no-store');
require __DIR__ . '/db.php';
$s = $db->prepare("select count(distinct sid) from events where site in ('amdavad.life','www.amdavad.life') and ts>?");
$s->execute([microtime(true) - 15]);
echo json_encode(['n' => (int)$s->fetchColumn()]);

<?php
// Finished visits as CSV (opens in Excel). Same token as api.php: X-Admin-Token header, or ?key= so Excel can refresh it from a URL.
require __DIR__ . '/db.php';
$tokenFile = __DIR__ . '/data/token.txt';
$given = $_SERVER['HTTP_X_ADMIN_TOKEN'] ?? ($_GET['key'] ?? '');
if (!is_file($tokenFile) || !hash_equals(trim(file_get_contents($tokenFile)), (string)$given)) { http_response_code(401); exit; }
date_default_timezone_set('Asia/Kolkata');
header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="visitors.csv"'); header('Cache-Control: no-store');
$rows = $db->query('select min(ts) t, site, max(source) source, max(device) device, max(ts)-min(ts) d from events group by site,sid having max(ts)<' . (microtime(true) - 15) . ' order by t desc');
echo "\xEF\xBB\xBF", "Time,Website,Source,Device,Duration\r\n";
foreach ($rows as $r) {
    $d = (int)round($r['d']);
    // prefix ' on text starting with = + - @ so a crafted referrer can't run as a formula in Excel
    $src = preg_match('/^[=+\-@]/', $r['source']) ? "'" . $r['source'] : $r['source'];
    echo implode(',', [date('Y-m-d H:i:s', (int)$r['t']), $r['site'], '"' . str_replace('"', '""', $src) . '"', $r['device'], sprintf('%d:%02d:%02d', intdiv($d, 3600), intdiv($d % 3600, 60), $d % 60)]), "\r\n";
}

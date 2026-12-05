# Points imported pages at Feral's own data API (/api, see api/handler.ts) instead of the live
# site's andra-profile-api, and names Yahoo Finance as the source. Safe to run again after imports.
# Usage (from the project folder):  powershell -File scripts\use-own-api.ps1

$root = Split-Path $PSScriptRoot -Parent
$utf8 = New-Object System.Text.UTF8Encoding($false)
$pairs = @(
    @('https://andra-profile-api.pabloballesteros141.workers.dev', '/api'),
    @('Finnhub company news, refreshed every 15 minutes.', 'Yahoo Finance news, refreshed every 15 minutes.'),
    @('Finnhub recommendation trends, monthly.', 'Yahoo Finance analyst recommendation trends, monthly.'),
    @('passed to Finnhub and Financial Modeling Prep to fetch its figures', 'passed to Yahoo Finance to fetch its figures'),
    @('". Finnhub."', '". Yahoo Finance."'),
    @('"Price: Finnhub, live. Figures: Financial Modeling Prep"', '"Price and figures: Yahoo Finance"'),
    @('"; Finnhub for the last twelve months. Refreshed daily."', '"; latest twelve months from Yahoo Finance. Refreshed daily."')
)
$files = Get-ChildItem $root -Recurse -File -Include *.html, profile.js, connections.js, cx.js |
    Where-Object { $_.FullName -notmatch '\\(node_modules|dist)\\' }
$changed = 0
foreach ($f in $files) {
    $t = [IO.File]::ReadAllText($f.FullName)
    if (-not ($t.Contains('andra-profile-api') -or $t.Contains('Finnhub') -or $t.Contains('Modeling Prep'))) { continue }
    $o = $t
    foreach ($p in $pairs) { $t = $t.Replace($p[0], $p[1]) }
    if ($t -ne $o) { [IO.File]::WriteAllText($f.FullName, $t, $utf8); $changed++ }
}
Write-Output "files changed: $changed"

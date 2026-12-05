# Imports many pages of the live site with import-page.ps1, in one process.
# Usage:  powershell -File scripts\import-many.ps1 <file with one page path per line> [-Skip] [-DelayMs 300]
#   -Skip     leave pages that already have an index.html
# Writes a summary line per page; collects all WARN lines at the end.

param(
    [Parameter(Mandatory = $true)][string]$List,
    [switch]$Skip,
    [int]$DelayMs = 300
)

$root = Split-Path $PSScriptRoot -Parent
$one = Join-Path $PSScriptRoot 'import-page.ps1'
$pages = Get-Content $List | ForEach-Object { $_.Trim().Trim('/') } | Where-Object { $_ }
$warn = @()
$ok = 0; $failed = @(); $i = 0
foreach ($p in $pages) {
    $i++
    if ($Skip -and (Test-Path (Join-Path $root "$p\index.html"))) { continue }
    try {
        $out = & $one -Page $p 2>&1
        $ok++
        $new = ($out | Where-Object { "$_" -like 'new assets:*' }) -replace '^new assets: ', ''
        Write-Output ("[{0}/{1}] {2}{3}" -f $i, $pages.Count, $p, $(if ($new -and $new -ne 'none') { "  +$new" } else { '' }))
        $warn += $out | Where-Object { "$_" -like 'WARN*' } | ForEach-Object { "$_" }
    } catch {
        $failed += $p
        Write-Output ("[{0}/{1}] {2}  FAILED: {3}" -f $i, $pages.Count, $p, $_.Exception.Message)
    }
    Start-Sleep -Milliseconds $DelayMs
}
Write-Output "done: $ok imported, $($failed.Count) failed"
if ($failed.Count) { Write-Output ("failed: " + ($failed -join ' ')) }
$warn | Sort-Object -Unique | ForEach-Object { Write-Output $_ }

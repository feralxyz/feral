# Downloads files that imported pages load from their own folder (logo.png, data.js, ...)
# into public/<page>/, so Vite serves them beside the page. Never overwrites existing files.
# Usage (from the project folder):  powershell -File scripts\fetch-page-files.ps1 [-DelayMs 100]

param([int]$DelayMs = 100)

$root = Split-Path $PSScriptRoot -Parent
$base = 'https://andramarkets.com'
$want = @{}
Get-ChildItem $root -Recurse -Filter index.html | Where-Object { $_.FullName -notmatch '\\(node_modules|dist|public)\\' } | ForEach-Object {
    $t = [IO.File]::ReadAllText($_.FullName)
    $dir = $_.DirectoryName.Substring($root.Length).Trim('\') -replace '\\', '/'
    foreach ($m in [regex]::Matches($t, '(?:src|href)="(?!/|https?:|#|mailto:|data:|\.\./|javascript:)([^"?]+\.(?:js|json|css|csv|png|jpe?g|webp|svg|gif))(?:\?[^"]*)?"')) {
        $want["$dir/$($m.Groups[1].Value)".TrimStart('/')] = 1
    }
}

$got = 0; $have = 0; $missing = @()
foreach ($rel in $want.Keys | Sort-Object) {
    $out = Join-Path $root ("public\" + ($rel -replace '/', '\'))
    if (Test-Path $out) { $have++; continue }
    New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
    try {
        Invoke-WebRequest -UseBasicParsing "$base/$rel" -OutFile $out
        $head = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($out), 0, [Math]::Min(64, (Get-Item $out).Length))
        if ($head -match '(?i)<!doctype html|<html') { Remove-Item $out; $missing += $rel } else { $got++ }
    } catch { $missing += $rel }
    Start-Sleep -Milliseconds $DelayMs
}
Write-Output "page files: $($want.Count) wanted, $have already here, $got downloaded, $($missing.Count) missing on the live site"
$missing | Select-Object -First 20 | ForEach-Object { Write-Output "  missing $_" }

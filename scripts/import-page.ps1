# Brings one page of andramarkets.com into this project.
# Usage (from the project folder):  powershell -File scripts\import-page.ps1 contact
#
# - saves the page as <page>/index.html
# - rewrites asset links: css -> /assets/css/, js -> /assets/js/, everything else -> /assets/
# - strips the Cloudflare analytics beacon and ?v= cache tags
# - downloads any asset the page (or its stylesheets) needs that is not already in public/assets
# - files already present are never overwritten (so local edits, e.g. consent.js, are kept)

param([Parameter(Mandatory = $true)][string]$Page)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$base = 'https://andramarkets.com'
$assets = Join-Path $root 'public\assets'
$utf8 = New-Object System.Text.UTF8Encoding $false
$Page = $Page.Trim('/')
$script:fetched = @()
$script:warnings = @()

function Get-LocalPath([string]$rel) {
    $ext = [IO.Path]::GetExtension($rel).ToLower()
    if ($ext -eq '.css') { return "css/$rel" }
    if ($ext -eq '.js') { return "js/$rel" }
    return $rel
}

function Save-Asset([string]$rel) {
    $rel = $rel.TrimStart('/')
    $dest = Get-LocalPath $rel
    $out = Join-Path $assets ($dest -replace '/', '\')
    if (Test-Path $out) { return }
    New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
    try {
        Invoke-WebRequest -UseBasicParsing "$base/assets/$rel" -OutFile $out
    } catch {
        $script:warnings += "could not download assets/$rel"
        return
    }
    # the live site answers unknown paths with its home page: reject that
    $head = [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($out), 0, [Math]::Min(64, (Get-Item $out).Length))
    if ($head -match '(?i)<!doctype html|<html') {
        Remove-Item $out
        $script:warnings += "assets/$rel does not exist on the live site"
        return
    }
    $script:fetched += $dest
    if ($dest.EndsWith('.css')) { Repair-Css $out $rel }
    if ($dest.EndsWith('.js')) {
        $js = [IO.File]::ReadAllText($out, $utf8)
        foreach ($m in [regex]::Matches($js, '["''`](\.\./|/)?assets/[\w./-]+\.\w+')) {
            $script:warnings += "$dest loads $($m.Value.Substring(1)) at runtime: check by hand"
        }
    }
}

function Repair-Css([string]$file, [string]$rel) {
    $dir = ''
    if ($rel.Contains('/')) { $dir = $rel.Substring(0, $rel.LastIndexOf('/') + 1) }
    $css = [IO.File]::ReadAllText($file, $utf8)
    $css = [regex]::Replace($css, 'url\((["'']?)([^)"'']+)\1\)', {
        param($m)
        $u = $m.Groups[2].Value
        if ($u -match '^(data:|https?:|/|#)') { return $m.Value }
        $u = ($u -split '[?#]')[0]
        $full = $dir + $u
        while ($full -match '[^/]+/\.\./') { $full = $full -replace '[^/]+/\.\./', '' }
        $script:cssNeeded += , $full
        return "url(/assets/$full)"
    })
    [IO.File]::WriteAllText($file, $css, $utf8)
}

# ---- the page itself ----
$outDir = Join-Path $root ($Page -replace '/', '\')
$outFile = Join-Path $outDir 'index.html'
New-Item -ItemType Directory -Force $outDir | Out-Null
$tmp = [IO.Path]::GetTempFileName()
Invoke-WebRequest -UseBasicParsing "$base/$Page/" -OutFile $tmp
$html = [IO.File]::ReadAllText($tmp, $utf8)
Remove-Item $tmp

# drop Cloudflare analytics and the live site's Content-Security-Policy (it only allows andramarkets.com)
$html = [regex]::Replace($html, '<script[^>]*cloudflareinsights[^>]*>\s*</script>\s*', '')
$html = [regex]::Replace($html, '<meta http-equiv="Content-Security-Policy"[^>]*>\s*', '')

# rewrite every ../assets/... reference
$script:pageNeeded = @()
$html = [regex]::Replace($html, '(?<![\w/.])(?:\.\./)*assets/([\w./-]+?\.\w+)(?:\?v=[\w-]*)?(?=["''\s)>,])', {
    param($m)
    $rel = $m.Groups[1].Value
    $script:pageNeeded += , $rel
    return '/assets/' + (Get-LocalPath $rel)
})

[IO.File]::WriteAllText($outFile, $html, $utf8)

$script:cssNeeded = @()
foreach ($rel in ($script:pageNeeded | Sort-Object -Unique)) { Save-Asset $rel }
# assets referenced from newly downloaded stylesheets (fonts, images); repeat until nothing new
while ($script:cssNeeded.Count) {
    $todo = $script:cssNeeded | Sort-Object -Unique
    $script:cssNeeded = @()
    foreach ($rel in $todo) { Save-Asset $rel }
}

Write-Output "page:  $Page/index.html"
if ($script:fetched.Count) { Write-Output ("new assets: " + ($script:fetched -join ', ')) } else { Write-Output "new assets: none" }
foreach ($w in ($script:warnings | Sort-Object -Unique)) { Write-Output "WARN  $w" }

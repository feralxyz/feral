# Usage (from the project folder):  powershell -File scripts\rebrand.ps1 -Apply   (without -Apply: dry run)
# Run it after importing pages from the live site, so they say Feral too. Safe to run again.
param([string]$Root = (Split-Path $PSScriptRoot -Parent), [switch]$Apply)
# Renames "Andra Markets" to "Feral" across the project (text, code identifiers, URLs, contacts).
$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)
$site = "https://feralmarkets.com"
$email = "hello@feralmarkets.com"

$skipDirs = '\\(node_modules|dist|\.git)\\|\\collector\\data\\'
$skipFiles = @("import-page.ps1", "import-many.ps1", "fetch-page-files.ps1", "rebrand.ps1", "todos.md", ".env", ".env.example", "bun.lock", "tsconfig.tsbuildinfo")
$files = Get-ChildItem -Path $Root -Recurse -File -Include *.html, *.js, *.css, *.ts, *.ps1, *.json, *.md, *.toml |
  Where-Object { $_.FullName -notmatch $skipDirs -and $skipFiles -notcontains $_.Name }

# Kept as is: the live news API (still used by live-markets) and the project folder path.
$protect = @("andra-profile-api", "andra-markets-clone")

$total = 0
foreach ($f in $files) {
  $t = [IO.File]::ReadAllText($f.FullName, $utf8)
  if ($t -notmatch '(?i)andra') { continue }
  $o = $t
  for ($i = 0; $i -lt $protect.Count; $i++) { $t = $t.Replace($protect[$i], "@@KEEP$i@@") }

  # Social links: drop list items pointing at the old accounts, and sameAs entries.
  $t = [regex]::Replace($t, '<li>(?:(?!</li>).)*?(?:linkedin\.com/company/andramarkets|tiktok\.com/@andramarkets)(?:(?!</li>).)*?</li>\s*', '', 'Singleline')
  $t = [regex]::Replace($t, ',?\s*"https://www\.(?:linkedin\.com/company/andramarkets/?|tiktok\.com/@andramarkets)"', '')
  $t = [regex]::Replace($t, '"sameAs"\s*:\s*\[\s*,?', '"sameAs":[')
  $t = $t.Replace(", or follow the research on LinkedIn and TikTok", "").Replace(" LinkedIn TikTok", "")

  # Contacts and site address.
  $t = $t.Replace("andramarkets@gmail.com", $email).Replace("no-reply@andramarkets.com", "no-reply@feralmarkets.com")
  $t = [regex]::Replace($t, '(?:https?:)?//(?:www\.)?andramarkets\.com', $site)

  # The name itself, then code identifiers with the same casing.
  $t = [regex]::Replace($t, "Andra Markets(['’])(?![a-z])", 'Feral$1s')
  $t = $t.Replace("Andra Markets", "Feral")
  # Capitals only in code names (ANDRA_SEARCH), so ship or company names like "CHRIS ANDRA" stay.
  $t = [regex]::Replace($t, '(?<![A-Za-z])ANDRA(?=_)', 'FERAL')
  $t = [regex]::Replace($t, '(?<![A-Za-z])Andra', 'Feral')
  $t = [regex]::Replace($t, '(?<![A-Za-z])andra', 'feral')

  for ($i = 0; $i -lt $protect.Count; $i++) { $t = $t.Replace("@@KEEP$i@@", $protect[$i]) }
  if ($t -ne $o) {
    $n = ([regex]::Matches($o, '(?i)andra')).Count - ([regex]::Matches($t, '(?i)andra')).Count
    $total += $n
    "{0,4}  {1}" -f $n, $f.FullName.Substring($Root.Length + 1)
    if ($Apply) { [IO.File]::WriteAllText($f.FullName, $t, $utf8) }
  }
}
"total replaced: $total  (apply: $Apply)"
"left over (expected: the live news API in cx.js):"
foreach ($f in $files) {
  $t = [IO.File]::ReadAllText($f.FullName, $utf8)
  foreach ($m in [regex]::Matches($t, '(?i).{0,40}andra.{0,40}')) { "  {0}: {1}" -f $f.Name, $m.Value }
}

# Asset files named after the old brand.
Get-ChildItem (Join-Path $Root "public\assets") -Recurse -File | Where-Object Name -like "andra-*" | ForEach-Object {
  $new = $_.Name -replace '^andra-', 'feral-'
  $target = Join-Path $_.DirectoryName $new
  if (Test-Path $target) {
    "remove duplicate $($_.Name) ($new already there)"
    if ($Apply) { Remove-Item $_.FullName }
  } else {
    "rename file $($_.Name) -> $new"
    if ($Apply) { Rename-Item $_.FullName $new }
  }
}

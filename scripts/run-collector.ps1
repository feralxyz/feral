# Runs `bun run collect` from the project folder and appends the output to collector/data/collect.log.
# Used by the Windows scheduled task "Feral collector" (every 30 minutes); also fine to run by hand.

$ErrorActionPreference = "Continue"
$project = Split-Path -Parent $PSScriptRoot
$bun = Join-Path $env:USERPROFILE ".bun\bin\bun.exe"
$log = Join-Path $project "collector\data\collect.log"

Set-Location $project
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null

$start = Get-Date
Add-Content -Path $log -Encoding utf8 -Value "=== $($start.ToString('yyyy-MM-dd HH:mm:ss'))"
# cmd /c merges stderr into stdout without PowerShell wrapping each line as an error record.
[Console]::OutputEncoding = [Text.Encoding]::UTF8   # read bun's output as UTF-8 (the × in "10×")
$out = cmd /c "chcp 65001 >nul & `"$bun`" collector/run.ts 2>&1"
$code = $LASTEXITCODE
Add-Content -Path $log -Encoding utf8 -Value $out
Add-Content -Path $log -Encoding utf8 -Value "=== exit $code after $([int]((Get-Date) - $start).TotalSeconds) s`r`n"

# Keep the log from growing without end: last 3000 lines.
$lines = Get-Content $log -Encoding utf8
if ($lines.Count -gt 3000) { $lines | Select-Object -Last 3000 | Set-Content $log -Encoding utf8 }

exit $code

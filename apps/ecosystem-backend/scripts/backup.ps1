# Manual backup of the ecosystem schema. Needs pg_dump on PATH.
param([string]$EnvFile = '.env.production', [string]$OutDir = (Join-Path $env:USERPROFILE 'crater-backups'))
$ErrorActionPreference = 'Stop'
$api = Split-Path $PSScriptRoot
$line = Get-Content -LiteralPath (Join-Path $api $EnvFile) | Where-Object { $_ -match '^\s*ECO_DIRECT_URL\s*=' } | Select-Object -First 1
if (-not $line) { throw 'ECO_DIRECT_URL not found' }
$url = ($line -split '=', 2)[1].Trim().Trim('"', "'") -replace 'schema=[^&]*&?', '' -replace '[?&]$', ''
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$file = Join-Path $OutDir ("ecosystem-{0}.dump" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
pg_dump --format=custom --no-owner --no-acl --schema=ecosystem --file=$file $url
if ($LASTEXITCODE -ne 0) { throw 'Backup failed' }
Write-Host "Saved $file (contains personal data: keep it private)"

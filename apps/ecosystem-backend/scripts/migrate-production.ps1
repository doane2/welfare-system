# Applies migrations and the seed to PRODUCTION, using .env.production
$ErrorActionPreference = 'Stop'
$api = Split-Path $PSScriptRoot
foreach ($line in Get-Content -LiteralPath (Join-Path $api '.env.production')) {
  if ($line -match '^\s*([A-Za-z_]\w*)\s*=\s*(.*)$') {
    [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim().Trim('"', "'"), 'Process')
  }
}
if (-not $env:ECO_DIRECT_URL) { throw 'ECO_DIRECT_URL is missing' }
Write-Host "Target: $(([Uri]$env:ECO_DIRECT_URL).Host)"
if ((Read-Host 'Type PRODUCTION to continue') -cne 'PRODUCTION') { return }
Push-Location $api
try {
  npm run migrate:deploy
  if ($LASTEXITCODE -ne 0) { throw 'Migration failed' }
  npm run seed
  if ($LASTEXITCODE -ne 0) { throw 'Seed failed' }
} finally { Pop-Location }

# Restores a backup into an EMPTY test database and counts rows.
param([Parameter(Mandatory)][string]$File, [Parameter(Mandatory)][string]$TargetUrl)
$ErrorActionPreference = 'Stop'
if (([Uri]$TargetUrl).AbsolutePath -notmatch 'restore') { throw 'The target database name must contain "restore"' }
pg_restore --no-owner --no-acl --dbname=$TargetUrl $File
$sql = 'SELECT (SELECT count(*) FROM ecosystem."Member") AS members, (SELECT count(*) FROM ecosystem."MpesaTransaction") AS payments, (SELECT count(*) FROM ecosystem."CellContribution") AS contributions;'
$sql | psql $TargetUrl
if ($LASTEXITCODE -ne 0) { throw 'Restore check failed' }

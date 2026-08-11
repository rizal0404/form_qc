param(
    [string]$PostgresBin = 'C:\Program Files\PostgreSQL\16\bin',
    [int]$Port = 55442,
    [string]$TempParent = ''
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if ([string]::IsNullOrWhiteSpace($TempParent)) {
    $TempParent = Join-Path $repoRoot '.tmp'
}
$tmpParent = [IO.Path]::GetFullPath($TempParent)
$tmpVolumeRoot = [IO.Path]::GetPathRoot($tmpParent)
if (
    -not $tmpVolumeRoot -or
    $tmpParent.TrimEnd([IO.Path]::DirectorySeparatorChar) -eq
        $tmpVolumeRoot.TrimEnd([IO.Path]::DirectorySeparatorChar)
) {
    throw 'Temporary parent must not be a filesystem root'
}

New-Item -ItemType Directory -Path $tmpParent -Force | Out-Null
$runRoot = [IO.Path]::GetFullPath(
    (Join-Path $tmpParent ('psd-eval-pg-' + [guid]::NewGuid().ToString('N')))
)
if (-not $runRoot.StartsWith($tmpParent + [IO.Path]::DirectorySeparatorChar)) {
    throw 'Temporary run path is outside the intended temp parent'
}

$dataPath = Join-Path $runRoot 'data'
New-Item -ItemType Directory -Path $runRoot | Out-Null
$postgres = $null

try {
    & (Join-Path $PostgresBin 'initdb.exe') `
        -D $dataPath -A trust -U postgres --no-locale | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }

    $postgres = Start-Process `
        -FilePath (Join-Path $PostgresBin 'postgres.exe') `
        -ArgumentList '-D', "`"$dataPath`"", '-p', $Port `
        -WindowStyle Hidden `
        -PassThru

    $ready = $false
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        Start-Sleep -Milliseconds 250
        & (Join-Path $PostgresBin 'pg_isready.exe') `
            -h 127.0.0.1 -p $Port -U postgres -d postgres | Out-Null
        if ($LASTEXITCODE -eq 0) {
            $ready = $true
            break
        }
    }
    if (-not $ready) { throw 'Temporary PostgreSQL did not become ready' }

    foreach ($sqlFile in @(
        'tests/psdCementAnalysis/sql/migrationPrerequisites.sql',
        'supabase/migrations/20260803160000_create_psd_cements_analysis.sql',
        'supabase/migrations/20260803170000_allow_nullable_psd_context.sql',
        'supabase/migrations/20260810100000_allow_tabular_psd_entry.sql'
    )) {
        & (Join-Path $PostgresBin 'psql.exe') `
            -h 127.0.0.1 -p $Port -U postgres -d postgres `
            -v ON_ERROR_STOP=1 -f (Join-Path $repoRoot $sqlFile) | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "SQL validation failed: $sqlFile" }
    }

    $previousPgSslMode = $env:PGSSLMODE
    $env:PGSSLMODE = 'disable'
    $previousErrorActionPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $lintOutput = @(& supabase db lint `
        --db-url "postgresql://postgres@127.0.0.1:$Port/postgres" `
        --fail-on error 2>&1)
    $lintExitCode = $LASTEXITCODE
    $ErrorActionPreference = $previousErrorActionPreference
    if ($null -eq $previousPgSslMode) {
        Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
    }
    else {
        $env:PGSSLMODE = $previousPgSslMode
    }
    $lintOutput | ForEach-Object { Write-Output $_ }
    if ($lintExitCode -ne 0) {
        $lintText = $lintOutput -join "`n"
        if ($lintText -notmatch 'plpgsql_check.*not available') {
            throw 'Supabase CLI database lint failed'
        }
        Write-Warning 'Supabase CLI connected, but standalone PostgreSQL does not provide plpgsql_check; executable psql assertions continue.'
    }

    foreach ($sqlFile in @(
        'tests/psdCementAnalysis/sql/migrationAssertions.sql',
        'tests/psdCementAnalysis/sql/migrationRollback.sql'
    )) {
        & (Join-Path $PostgresBin 'psql.exe') `
            -h 127.0.0.1 -p $Port -U postgres -d postgres `
            -v ON_ERROR_STOP=1 -f (Join-Path $repoRoot $sqlFile) | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "SQL validation failed: $sqlFile" }
    }

    & (Join-Path $PostgresBin 'psql.exe') `
        -h 127.0.0.1 -p $Port -U postgres -d postgres -At `
        -c "select 'rollback=' || case when to_regclass('public.psd_cements_analysis') is null then 'ok' else 'failed' end;"
    if ($LASTEXITCODE -ne 0) { throw 'Final rollback query failed' }
}
finally {
    if ($postgres -and -not $postgres.HasExited) {
        & (Join-Path $PostgresBin 'pg_ctl.exe') `
            -D $dataPath -m fast -w stop | Out-Null
        if ($LASTEXITCODE -ne 0 -and -not $postgres.HasExited) {
            Stop-Process -Id $postgres.Id -Force
        }
        if (-not $postgres.WaitForExit(10000)) {
            throw "Temporary PostgreSQL process $($postgres.Id) did not stop"
        }
    }
    if (Test-Path -LiteralPath $runRoot) {
        $resolvedRun = [IO.Path]::GetFullPath($runRoot)
        if (-not $resolvedRun.StartsWith($tmpParent + [IO.Path]::DirectorySeparatorChar)) {
            throw 'Refusing cleanup outside the intended temp parent'
        }
        for ($cleanupAttempt = 0; $cleanupAttempt -lt 5; $cleanupAttempt++) {
            try {
                Remove-Item -LiteralPath $resolvedRun -Recurse -Force
                break
            }
            catch {
                if ($cleanupAttempt -eq 4) { throw }
                Start-Sleep -Milliseconds 250
            }
        }
    }
}

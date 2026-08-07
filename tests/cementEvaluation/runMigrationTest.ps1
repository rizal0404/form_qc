param(
    [string]$PostgresBin = 'C:\Program Files\PostgreSQL\16\bin',
    [int]$Port = 55441,
    [string]$TempParent = ''
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
if ([string]::IsNullOrWhiteSpace($TempParent)) {
    $TempParent = Join-Path ([IO.Path]::GetTempPath()) 'cemlab-qc-cement-evaluation'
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
    (Join-Path $tmpParent ('cement-eval-pg-' + [guid]::NewGuid().ToString('N')))
)
if (-not $runRoot.StartsWith($tmpParent + [IO.Path]::DirectorySeparatorChar)) {
    throw 'Temporary run path is outside .tmp'
}

$dataPath = Join-Path $runRoot 'data'
New-Item -ItemType Directory -Path $runRoot | Out-Null
$postgres = $null

try {
    & (Join-Path $PostgresBin 'initdb.exe') -D $dataPath -A trust -U postgres --no-locale | Out-Null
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
        'tests/cementEvaluation/sql/migrationPrerequisites.sql',
        'supabase/migrations/20260729120000_create_cement_evaluation_config.sql',
        'supabase/migrations/20260730110000_add_cement_evaluation_target_rpc.sql',
        'supabase/migrations/20260730150000_repair_cement_evaluation_read_access.sql',
        'supabase/migrations/20260731120000_add_cross_plant_cement_evaluation_profiles.sql',
        'supabase/migrations/20260803160000_create_psd_cements_analysis.sql',
        'supabase/migrations/20260803170000_allow_nullable_psd_context.sql',
        'supabase/migrations/20260804100000_integrate_psd_cement_evaluation.sql',
        'tests/cementEvaluation/sql/migrationAssertions.sql'
    )) {
        & (Join-Path $PostgresBin 'psql.exe') `
            -h 127.0.0.1 -p $Port -U postgres -d postgres `
            -v ON_ERROR_STOP=1 -f (Join-Path $repoRoot $sqlFile) | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "SQL validation failed: $sqlFile" }
    }

    & (Join-Path $PostgresBin 'psql.exe') `
        -h 127.0.0.1 -p $Port -U postgres -d postgres -At `
        -c "select 'profiles='||(select count(*) from cement_evaluation_profiles)||' maps='||(select count(*) from cement_evaluation_parameter_map)||' targets='||(select count(*) from cement_evaluation_targets)||' audit='||(select count(*) from security_audit_logs);"
    if ($LASTEXITCODE -ne 0) { throw 'Final migration count query failed' }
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
            throw 'Refusing cleanup outside .tmp'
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

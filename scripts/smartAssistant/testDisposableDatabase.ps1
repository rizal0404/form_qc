param(
    [string]$PostgresBin = $env:SMART_ASSISTANT_POSTGRES_BIN
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if ([string]::IsNullOrWhiteSpace($PostgresBin)) {
    $PostgresBin = 'C:\Program Files\PostgreSQL\16\bin'
}
$PostgresBin = [System.IO.Path]::GetFullPath($PostgresBin)
$InitDb = Join-Path $PostgresBin 'initdb.exe'
$PgCtl = Join-Path $PostgresBin 'pg_ctl.exe'
$Psql = Join-Path $PostgresBin 'psql.exe'
$IsReady = Join-Path $PostgresBin 'pg_isready.exe'
foreach ($binary in @($InitDb, $PgCtl, $Psql, $IsReady)) {
    if (-not (Test-Path -LiteralPath $binary -PathType Leaf)) {
        throw "PostgreSQL test binary was not found: $binary"
    }
}

$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node -ErrorAction Stop).Source
$tsxCli = Join-Path $repoRoot 'node_modules\tsx\dist\cli.mjs'
$qcReaderRunner = Join-Path $repoRoot 'server\scripts\smartAssistant\testQcReaderDisposable.ts'
foreach ($runnerPath in @($tsxCli, $qcReaderRunner)) {
    if (-not (Test-Path -LiteralPath $runnerPath -PathType Leaf)) {
        throw "SA-201 disposable reader runner file was not found: $runnerPath"
    }
}
$tempRoot = (Resolve-Path -LiteralPath $env:TEMP).Path.TrimEnd('\')
$clusterPath = Join-Path $tempRoot ("codex-sa102-" + [guid]::NewGuid().ToString('N'))
$dataPath = Join-Path $clusterPath 'data'
$logPath = Join-Path $clusterPath 'postgres.log'
$databaseName = 'smart_assistant_sa102_disposable'
$bootstrapDatabaseName = 'smart_assistant_sa102_bootstrap_disposable'
$serverStarted = $false
$serverStopped = $false

function Invoke-PsqlFile([string]$Database, [string]$FilePath) {
    $fullFile = [System.IO.Path]::GetFullPath($FilePath)
    Write-Output ("Running " + [System.IO.Path]::GetFileName($fullFile))
    & $Psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $script:port -U postgres -d $Database -f $fullFile
    if ($LASTEXITCODE -ne 0) {
        throw "psql failed for $([System.IO.Path]::GetFileName($fullFile))"
    }
}

function Invoke-QcReaderRunner([switch]$RowCap) {
    $previousDatabase = $env:SA201_DISPOSABLE_DATABASE
    $previousPort = $env:SA201_DISPOSABLE_PORT
    try {
        $env:SA201_DISPOSABLE_DATABASE = $script:databaseName
        $env:SA201_DISPOSABLE_PORT = [string]$script:port
        if ($RowCap) {
            & $script:node $script:tsxCli $script:qcReaderRunner '--row-cap'
        } else {
            & $script:node $script:tsxCli $script:qcReaderRunner
        }
        if ($LASTEXITCODE -ne 0) {
            throw 'SA-201 disposable QC reader runner failed'
        }
    } finally {
        if ($null -eq $previousDatabase) { Remove-Item Env:SA201_DISPOSABLE_DATABASE -ErrorAction SilentlyContinue }
        else { $env:SA201_DISPOSABLE_DATABASE = $previousDatabase }
        if ($null -eq $previousPort) { Remove-Item Env:SA201_DISPOSABLE_PORT -ErrorAction SilentlyContinue }
        else { $env:SA201_DISPOSABLE_PORT = $previousPort }
    }
}

try {
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
    $listener.Start()
    $script:port = $listener.LocalEndpoint.Port
    $listener.Stop()

    New-Item -ItemType Directory -Path $clusterPath | Out-Null
    Write-Output 'Initializing an isolated temporary PostgreSQL cluster.'
    & $InitDb -D $dataPath -U postgres --auth-local=trust --auth-host=trust --encoding=UTF8 --no-locale --no-instructions
    if ($LASTEXITCODE -ne 0) {
        throw 'initdb failed'
    }

    Write-Output "Starting temporary PostgreSQL on loopback port $script:port."
    & $PgCtl -D $dataPath -l $logPath -o "-h 127.0.0.1 -p $script:port" -w start
    if ($LASTEXITCODE -ne 0) {
        throw 'pg_ctl start failed'
    }
    $serverStarted = $true

    Write-Output 'Creating the disposable database.'
    & $Psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $script:port -U postgres -d postgres -c "CREATE DATABASE $databaseName TEMPLATE template0;"
    if ($LASTEXITCODE -ne 0) {
        throw 'could not create disposable database'
    }

    & $Psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p $script:port -U postgres -d postgres -c "CREATE DATABASE $bootstrapDatabaseName TEMPLATE template0;"
    if ($LASTEXITCODE -ne 0) {
        throw 'could not create bootstrap fixture database'
    }

    $version = & $Psql -X -At -h 127.0.0.1 -p $script:port -U postgres -d $databaseName -c "SELECT current_setting('server_version');"
    if ($LASTEXITCODE -ne 0) { throw 'could not read the disposable PostgreSQL version' }
    Write-Output "PostgreSQL $version"
    Invoke-PsqlFile $bootstrapDatabaseName (Join-Path $repoRoot 'server\src\db\init.sql')
    Invoke-PsqlFile $bootstrapDatabaseName (Join-Path $repoRoot 'tests\smartAssistant\sql\sa102_bootstrap_assert.sql')
    Invoke-PsqlFile $databaseName (Join-Path $repoRoot 'tests\smartAssistant\sql\sa102_disposable_fixture.sql')
    Invoke-PsqlFile $databaseName (Join-Path $repoRoot 'supabase\migrations\20261002120000_sa102_smart_assistant_database_foundation.sql')
    Invoke-PsqlFile $databaseName (Join-Path $repoRoot 'tests\smartAssistant\sql\sa102_disposable_assert.sql')
    Invoke-PsqlFile $databaseName (Join-Path $repoRoot 'tests\smartAssistant\sql\sa201_disposable_fixture.sql')
    Invoke-QcReaderRunner
    Invoke-PsqlFile $databaseName (Join-Path $repoRoot 'tests\smartAssistant\sql\sa201_rowcap_fixture.sql')
    Invoke-QcReaderRunner -RowCap
    Invoke-PsqlFile $databaseName (Join-Path $repoRoot 'tests\smartAssistant\sql\sa201_disposable_cleanup.sql')
    Invoke-PsqlFile $databaseName (Join-Path $repoRoot 'supabase\rollback\20261002120000_sa102_smart_assistant_database_foundation.sql')
    Invoke-PsqlFile $databaseName (Join-Path $repoRoot 'tests\smartAssistant\sql\sa102_rollback_assert.sql')
    Write-Output 'SA-102 foundation and SA-201 reader PostgreSQL disposable checks passed.'
}
finally {
    if ($serverStarted) {
        & $PgCtl -D $dataPath -m fast -w stop
        if ($LASTEXITCODE -eq 0) {
            $serverStopped = $true
        } else {
            $probe = & $IsReady -q -h 127.0.0.1 -p $script:port -U postgres
            $serverStopped = $LASTEXITCODE -ne 0
            if (-not $serverStopped) {
                Write-Warning "Temporary PostgreSQL is still running; preserving its data directory at $clusterPath"
            }
        }
    } else {
        $serverStopped = $true
    }

    $resolvedCluster = [System.IO.Path]::GetFullPath($clusterPath)
    $requiredPrefix = [System.IO.Path]::GetFullPath((Join-Path $tempRoot 'codex-sa102-'))
    if ($serverStopped -and $resolvedCluster.StartsWith($requiredPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        if (Test-Path -LiteralPath $resolvedCluster) {
            Remove-Item -LiteralPath $resolvedCluster -Recurse -Force
        }
    }
}

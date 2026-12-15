$ErrorActionPreference = "Stop"

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $projectRoot

if (-not (Test-Path -LiteralPath ".env")) {
    throw "Missing .env. Copy .env.example to .env and set the local PostgreSQL connection first."
}
if (
    -not (Test-Path -LiteralPath "node_modules\pg") -or
    -not (Test-Path -LiteralPath "node_modules\next")
) {
    throw "Node dependencies are missing. Run npm install first."
}

$nodePath = (Get-Command node -ErrorAction Stop).Source
Get-Command npm -ErrorAction Stop | Out-Null

$databaseProbe = @'
const { Client } = require("pg");

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing.");
  process.exit(2);
}

async function checkDatabase() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });
  let connected = false;
  try {
    await client.connect();
    connected = true;
    const result = await client.query(
      "SELECT to_regclass('public.app_users') IS NOT NULL AND " +
      "to_regclass('public.soil_records') IS NOT NULL AS schema_ready"
    );
    if (!result.rows[0].schema_ready) {
      console.error("Database is reachable, but the application schema is missing. Run npm run db:migrate.");
      process.exitCode = 1;
    } else {
      console.log("PostgreSQL connection and application schema verified.");
    }
  } catch (error) {
    console.error(`PostgreSQL check failed (${error.code || error.name}). Check .env and the PostgreSQL service.`);
    process.exitCode = 1;
  } finally {
    if (connected) await client.end();
  }
}

checkDatabase().catch((error) => {
  console.error(`PostgreSQL check failed (${error.code || error.name}).`);
  process.exitCode = 1;
});
'@
$databaseProbeEncoded = [Convert]::ToBase64String(
    [System.Text.Encoding]::UTF8.GetBytes($databaseProbe)
)
$databaseProbeBootstrap = "eval(Buffer.from('$databaseProbeEncoded','base64').toString('utf8'))"
& $nodePath --env-file=.env -e $databaseProbeBootstrap
if ($LASTEXITCODE -ne 0) {
    $pgServices = Get-Service -Name "postgresql*" -ErrorAction SilentlyContinue
    if ($pgServices) {
        foreach ($svc in $pgServices) {
            if ($svc.Status -ne "Running") {
                Write-Host "Starting local PostgreSQL service ($($svc.Name))..."
                try {
                    Start-Service -Name $svc.Name -ErrorAction Stop
                } catch {
                    throw "Could not start service $($svc.Name) ($($_.Exception.Message)). Start PostgreSQL manually as Administrator and retry."
                }
            }
        }
        & $nodePath --env-file=.env -e $databaseProbeBootstrap
    }
    if ($LASTEXITCODE -ne 0) {
        throw "PostgreSQL is unavailable or the database migrations are incomplete; no project services were started."
    }
}

$mlServiceUrl = (& $nodePath --env-file=.env -p process.env.ML_SERVICE_URL).Trim()
if ($LASTEXITCODE -ne 0) {
    throw "Unable to read ML_SERVICE_URL from .env."
}
if (-not $mlServiceUrl -or $mlServiceUrl -eq "undefined") {
    $mlServiceUrl = "http://127.0.0.1:8000"
}
try {
    $mlUri = [Uri]$mlServiceUrl
} catch {
    throw "ML_SERVICE_URL must be a valid local HTTP URL."
}
if (
    $mlUri.Scheme -ne "http" -or
    $mlUri.DnsSafeHost -notin @("127.0.0.1", "localhost", "::1") -or
    $mlUri.AbsolutePath.Trim("/") -ne "" -or
    $mlUri.UserInfo
) {
    throw "ML_SERVICE_URL must point to a local HTTP service, for example http://127.0.0.1:8000."
}
$mlPort = $mlUri.Port
$env:ML_SERVICE_URL = "http://127.0.0.1:$mlPort"

$pythonCandidates = @()
foreach ($candidatePath in @(
    ".venv-ml\Scripts\python.exe",
    ".venv\Scripts\python.exe"
)) {
    if (Test-Path -LiteralPath $candidatePath) {
        $pythonCandidates += (Resolve-Path -LiteralPath $candidatePath).Path
    }
}
$systemPython = Get-Command python -ErrorAction SilentlyContinue
if ($systemPython) {
    $pythonCandidates += $systemPython.Source
}

$pythonPath = $null
foreach ($candidate in ($pythonCandidates | Select-Object -Unique)) {
    & $candidate -c "import ml_service.app, xgboost, lightgbm, shap, torch" *> $null
    if ($LASTEXITCODE -eq 0) {
        $pythonPath = $candidate
        break
    }
}
if (-not $pythonPath) {
    throw "FastAPI dependencies are missing. Create .venv-ml and install ml_service\requirements.txt before starting."
}

$runtimeLogDirectory = Join-Path $env:TEMP "soil-analysis-system"
New-Item -ItemType Directory -Path $runtimeLogDirectory -Force | Out-Null

function Get-ListeningProcessId([int]$Port) {
    $connection = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if ($connection) {
        return $connection.OwningProcess
    }
    return $null
}

function Test-HttpEndpoint([string]$Uri) {
    try {
        $response = Invoke-WebRequest -Uri $Uri -Method Get -TimeoutSec 2 -UseBasicParsing
        return $response.StatusCode -eq 200
    } catch {
        return $false
    }
}

function Wait-ForEndpoint([string]$Uri, [string]$ServiceName, $Process) {
    for ($attempt = 0; $attempt -lt 60; $attempt += 1) {
        if ($Process -and $Process.HasExited) {
            throw "$ServiceName exited during startup. Check logs in $runtimeLogDirectory."
        }
        if (Test-HttpEndpoint $Uri) {
            return
        }
        Start-Sleep -Seconds 1
    }
    throw "$ServiceName did not become healthy. Check logs in $runtimeLogDirectory."
}

$mlHealthUrl = "http://127.0.0.1:$mlPort/health"
$mlProcess = $null
$mlListener = Get-ListeningProcessId $mlPort
if ($mlListener) {
    if (-not (Test-HttpEndpoint $mlHealthUrl)) {
        throw "Port $mlPort is already used by PID $mlListener, but it is not the soil ML service."
    }
    Write-Host "FastAPI is already healthy on http://127.0.0.1:$mlPort; not starting a duplicate."
} else {
    $mlOutput = Join-Path $runtimeLogDirectory "ml-service.stdout.log"
    $mlError = Join-Path $runtimeLogDirectory "ml-service.stderr.log"
    $mlProcess = Start-Process `
        -FilePath $pythonPath `
        -ArgumentList @(
            "-m",
            "uvicorn",
            "ml_service.app:app",
            "--host",
            "127.0.0.1",
            "--port",
            "$mlPort"
        ) `
        -WorkingDirectory $projectRoot `
        -PassThru `
        -RedirectStandardOutput $mlOutput `
        -RedirectStandardError $mlError
    Wait-ForEndpoint $mlHealthUrl "FastAPI" $mlProcess
    Write-Host "Started FastAPI (PID $($mlProcess.Id))."
}

$capabilities = Invoke-RestMethod -Uri "http://127.0.0.1:$mlPort/v1/capabilities" -TimeoutSec 5
if (
    $null -eq $capabilities.imageClassification -or
    $null -eq $capabilities.tabularClassification -or
    $null -eq $capabilities.laboratoryDeficiencyClassification -or
    $null -eq $capabilities.ruleBasedNpkScreening
) {
    throw "FastAPI on port $mlPort is healthy but uses an outdated capability contract. Restart that service process, then rerun this script."
}
foreach ($capability in @(
    $capabilities.imageClassification,
    $capabilities.tabularClassification,
    $capabilities.laboratoryDeficiencyClassification,
    $capabilities.ruleBasedNpkScreening
)) {
    if ($capability.available -isnot [bool]) {
        throw "FastAPI on port $mlPort returned invalid capability status. Check its logs and restart it."
    }
}

$nextPort = 3000
$nextUrl = "http://127.0.0.1:$nextPort/login"
$nextProcess = $null
$nextListener = Get-ListeningProcessId $nextPort
if ($nextListener) {
    if (-not (Test-HttpEndpoint $nextUrl)) {
        throw "Port $nextPort is already used by PID $nextListener, but it is not this Next.js application."
    }
    Write-Host "Next.js is already serving /login on port $nextPort; not starting a duplicate."
} else {
    $nextOutput = Join-Path $runtimeLogDirectory "next.stdout.log"
    $nextError = Join-Path $runtimeLogDirectory "next.stderr.log"
    $nextProcess = Start-Process `
        -FilePath $env:ComSpec `
        -ArgumentList @(
            "/d",
            "/s",
            "/c",
            "npm run dev -- --hostname 127.0.0.1 --port $nextPort"
        ) `
        -WorkingDirectory $projectRoot `
        -PassThru `
        -RedirectStandardOutput $nextOutput `
        -RedirectStandardError $nextError
    Wait-ForEndpoint $nextUrl "Next.js" $nextProcess
    Write-Host "Started Next.js (PID $($nextProcess.Id))."
}

$tabular = $capabilities.laboratoryDeficiencyClassification
Write-Host ""
Write-Host "Soil image classifier: $($capabilities.imageClassification.available) ($($capabilities.imageClassification.modelVersion))"
Write-Host "Visible symptom classifier: $($capabilities.visibleDeficiencyClassification.available) ($($capabilities.visibleDeficiencyClassification.modelVersion))"
Write-Host "Soil texture classifier: $($capabilities.soilTextureClassification.available)"
Write-Host "Laboratory deficiency classifier: $($tabular.available) ($($tabular.modelVersion))"
if (-not $tabular.available) {
    Write-Warning "Deficiency ML remains disabled: $($tabular.reason)"
    Write-Warning "No model is trained during startup. A source-verified dataset and matching review record are required."
}
Write-Host "Grad-CAM & SHAP explainability: image=$($capabilities.imageExplanation.available), tabular=$($capabilities.tabularExplanation.available)"
Write-Host "Rule-based NPK screening: $($capabilities.ruleBasedNpkScreening.available) ($($capabilities.ruleBasedNpkScreening.method))"
Write-Host ""
Write-Host "Frontend: http://localhost:$nextPort"
Write-Host "FastAPI:  http://127.0.0.1:$mlPort"
Write-Host "Logs:     $runtimeLogDirectory"

param(
  [ValidatePattern('^[a-z0-9][a-z0-9-]{2,39}$')][string]$ClinicId = 'local',
  [switch]$Admin,
  [ValidateRange(1024,65535)][int]$Port = 3000,
  [switch]$NoBrowser,
  # Internal: run as the hidden supervisor that keeps the server running (started by this script).
  [switch]$Serve
)

$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$hasher = [System.Security.Cryptography.SHA256]::Create()
try { $installationKey = ([BitConverter]::ToString($hasher.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($projectRoot.TrimEnd('\','/').ToLowerInvariant())))).Replace('-','').ToLowerInvariant() }
finally { $hasher.Dispose() }
$baseUrl = "http://127.0.0.1:$Port"
$pageUrl = if ($Admin) { "$baseUrl/admin" } else { "$baseUrl/c/$ClinicId/dashboard" }
$dataRoot = if ($env:CLINIC_DATA_DIR) { [System.IO.Path]::GetFullPath($env:CLINIC_DATA_DIR) } else { Join-Path $projectRoot 'data/local-clinic' }
# Exit code the server uses to ask the supervisor for a restart (e.g. after clinic-network access is switched).
$restartCode = 75

function Test-WisalReady {
  try {
    $health = Invoke-WebRequest -Uri "$baseUrl/api/health" -UseBasicParsing -TimeoutSec 2
    $result = $health.Content | ConvertFrom-Json
    return ($result.app -eq 'wisal' -and $result.installationKey -eq $installationKey)
  } catch { return $false }
}

if ($Serve) {
  $bundledNode = Join-Path $projectRoot 'runtime/node.exe'
  $nodePath = if (Test-Path -LiteralPath $bundledNode) { $bundledNode } else { (Get-Command node -ErrorAction Stop).Source }
  $nextCli = Join-Path $projectRoot 'node_modules/next/dist/bin/next'
  $standaloneEntry = Join-Path $projectRoot 'start-server.cjs'
  $logDirectory = Join-Path $dataRoot 'system/logs'
  New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
  $env:WISAL_LAUNCHER = '1'
  while ($true) {
    # Clinic-network access: the doctor switches it on from Settings; the reception PC then opens http://<this PC>:<port>.
    $bindHost = '127.0.0.1'
    $env:WISAL_LAN = '0'
    $networkFile = Join-Path $dataRoot 'system/network.json'
    if (Test-Path -LiteralPath $networkFile) {
      try { if ((Get-Content -LiteralPath $networkFile -Raw | ConvertFrom-Json).lan -eq $true) { $bindHost = '0.0.0.0'; $env:WISAL_LAN = '1' } } catch { }
    }
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss-fff'
    $mode = if (Test-Path -LiteralPath (Join-Path $projectRoot '.next/BUILD_ID')) { 'start' } else { 'dev' }
    if (Test-Path -LiteralPath $standaloneEntry) { $nodeArgs = @(('"' + $standaloneEntry + '"'), "$Port") }
    else {
      $nodeArgs = @(('"' + $nextCli + '"'), $mode, '--hostname', $bindHost, '--port', "$Port")
      if ($mode -eq 'dev') { $nodeArgs += '--webpack' }
    }
    $server = Start-Process -FilePath $nodePath -ArgumentList $nodeArgs -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDirectory "$stamp-out.log") -RedirectStandardError (Join-Path $logDirectory "$stamp-error.log") -PassThru -Wait
    if ($server.ExitCode -ne $restartCode) { break }
    Start-Sleep -Milliseconds 500
  }
  exit
}

try {
  if (-not (Test-WisalReady)) {
    $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($listener) {
      $existingReady = $false
      for ($attempt = 0; $attempt -lt 10; $attempt++) {
        if (Test-WisalReady) { $existingReady = $true; break }
        Start-Sleep -Milliseconds 300
      }
      if (-not $existingReady) { throw "Port $Port is already used by another installation or service. Close it or use a different port." }
    } else {
    $nextCli = Join-Path $projectRoot 'node_modules/next/dist/bin/next'
    $standaloneEntry = Join-Path $projectRoot 'start-server.cjs'
    if (-not (Test-Path -LiteralPath $nextCli) -and -not (Test-Path -LiteralPath $standaloneEntry)) { throw 'Application files are missing. Extract the entire Wisal package first.' }
    # The hidden supervisor starts the server and restarts it when asked (exit code 75).
    $serveArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ('"' + $PSCommandPath + '"'), '-Serve', '-ClinicId', $ClinicId, '-Port', "$Port")
    Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $serveArgs -WorkingDirectory $projectRoot -WindowStyle Hidden | Out-Null
    $ready = $false
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
      if (Test-WisalReady) { $ready = $true; break }
      Start-Sleep -Milliseconds 500
    }
    if (-not $ready) { throw 'Wisal did not become ready. Check the log files in data/local-clinic/system/logs.' }
    }
  }
  if (-not $NoBrowser) { Start-Process $pageUrl }
  Write-Output "Wisal ready: $pageUrl"
} catch {
  if (-not $NoBrowser) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show($_.Exception.Message, 'Wisal', 'OK', 'Error') | Out-Null
  }
  throw
}

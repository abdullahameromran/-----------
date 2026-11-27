param(
  [ValidatePattern('^[a-z0-9][a-z0-9-]{2,39}$')][string]$ClinicId = 'local',
  [switch]$Admin,
  [Parameter(Mandatory=$true)][string]$OutputPath,
  [ValidateRange(1024,65535)][int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$resolvedOutput = [System.IO.Path]::GetFullPath($OutputPath)
if ([System.IO.Path]::GetExtension($resolvedOutput) -ne '.lnk') { throw 'Output must be a Windows .lnk shortcut.' }
New-Item -ItemType Directory -Path (Split-Path -Parent $resolvedOutput) -Force | Out-Null
$shellObject = New-Object -ComObject WScript.Shell
# WScript's Save path uses the Windows ANSI code page on some installations.
# Save to a neutral temporary name, then copy with the Unicode .NET file API.
$temporaryShortcut = Join-Path ([System.IO.Path]::GetTempPath()) ('wisal-' + [guid]::NewGuid().ToString('N') + '.lnk')
$shortcut = $shellObject.CreateShortcut($temporaryShortcut)
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
$openScript = Join-Path $PSScriptRoot 'Open-Wisal.ps1'
$destination = if ($Admin) { '-Admin' } else { "-ClinicId $ClinicId" }
$escapedScript = $openScript.Replace("'", "''")
$openCommand = "& '$escapedScript' $destination -Port $Port"
$encodedCommand = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes($openCommand))
$shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -EncodedCommand $encodedCommand"
$shortcut.WorkingDirectory = $env:SystemRoot
$shortcut.WindowStyle = 7
$iconDirectory = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Wisal'
New-Item -ItemType Directory -Path $iconDirectory -Force | Out-Null
$iconTarget = Join-Path $iconDirectory 'wisal.ico'
[System.IO.File]::Copy((Join-Path $projectRoot 'public/wisal.ico'), $iconTarget, $true)
$shortcut.IconLocation = ($iconTarget + ',0')
$shortcut.Description = if ($Admin) { 'Wisal - Owner control room' } else { "Wisal - Clinic $ClinicId" }
try {
  $shortcut.Save()
  [System.IO.File]::Copy($temporaryShortcut, $resolvedOutput, $true)
} finally {
  if (Test-Path -LiteralPath $temporaryShortcut) { [System.IO.File]::Delete($temporaryShortcut) }
}
Write-Output $resolvedOutput

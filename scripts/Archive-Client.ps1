param([Parameter(Mandatory=$true)][string]$SourcePath, [Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference = 'Stop'
$source = [System.IO.Path]::GetFullPath($SourcePath)
$destination = [System.IO.Path]::GetFullPath($OutputPath)
# Antivirus often holds freshly written files (e.g. Open-Wisal.cmd) for a moment; retry instead of failing the export.
for ($attempt = 1; $attempt -le 6; $attempt++) {
  try {
    Compress-Archive -LiteralPath $source -DestinationPath $destination -CompressionLevel Optimal -Force
    break
  } catch {
    if ($attempt -eq 6) { throw }
    if (Test-Path -LiteralPath $destination) { Remove-Item -LiteralPath $destination -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds (2 * $attempt)
  }
}

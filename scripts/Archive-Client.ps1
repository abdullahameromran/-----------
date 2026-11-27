param([Parameter(Mandatory=$true)][string]$SourcePath, [Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference = 'Stop'
Compress-Archive -LiteralPath ([System.IO.Path]::GetFullPath($SourcePath)) -DestinationPath ([System.IO.Path]::GetFullPath($OutputPath)) -CompressionLevel Optimal -Force

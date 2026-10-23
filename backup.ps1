<#
.SYNOPSIS
    Automated Project & Database Backup Script for Windows PowerShell
.DESCRIPTION
    Creates a timestamped .zip archive of the project in the `backups/` directory,
    including complete source code, configuration, Supabase schemas, and database export.
.EXAMPLE
    .\backup.ps1
#>

$ErrorActionPreference = "Stop"

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host "   MAGNENTA - Automated Backup (PowerShell Runner)   " -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

# Check if Node.js is installed
if (Get-Command node -ErrorAction SilentlyContinue) {
    node "$PSScriptRoot\scripts\backup.js"
} else {
    Write-Warning "Node.js not found. Executing PowerShell native backup fallback..."

    $timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
    $backupDir = Join-Path $PSScriptRoot "backups"
    $zipPath = Join-Path $backupDir "magnenta_backup_$timestamp.zip"
    $stagingDir = Join-Path $backupDir "staging_$timestamp"

    if (-not (Test-Path $backupDir)) {
        New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
    }

    $excludeDirs = @("node_modules", "dist", "dist-ssr", "build", ".git", "backups", "coverage", "scratch")
    
    New-Item -ItemType Directory -Path $stagingDir -Force | Out-Null

    Get-ChildItem -Path $PSScriptRoot -Exclude $excludeDirs | ForEach-Object {
        if ($_.PSIsContainer) {
            if ($excludeDirs -notcontains $_.Name -and -not $_.Name.StartsWith(".")) {
                Copy-Item -Path $_.FullName -Destination (Join-Path $stagingDir $_.Name) -Recurse -Force
            }
        } else {
            Copy-Item -Path $_.FullName -Destination $stagingDir -Force
        }
    }

    Compress-Archive -Path "$stagingDir\*" -DestinationPath $zipPath -Force
    Remove-Item -Path $stagingDir -Recurse -Force

    Write-Host "Backup created: $zipPath" -ForegroundColor Green
}

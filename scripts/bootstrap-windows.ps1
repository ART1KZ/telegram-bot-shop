param(
  [switch]$SkipSystemInstall,
  [switch]$RunDev
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

function Write-Step {
  param([string]$Message)
  Write-Host "`n==> $Message" -ForegroundColor Cyan
}

function Ensure-Command {
  param(
    [string]$Name,
    [string]$Hint
  )

  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Command '$Name' not found. $Hint"
  }
}

function Install-WithWinget {
  param(
    [string]$Id,
    [string]$DisplayName
  )

  $listOutput = (& winget list --id $Id -e --accept-source-agreements 2>$null | Out-String)
  if ($listOutput -match [regex]::Escape($Id)) {
    Write-Host "[$DisplayName] already installed."
    return
  }

  Write-Step "Installing $DisplayName via winget"
  & winget install --id $Id -e --accept-source-agreements --accept-package-agreements
}

function Refresh-Path {
  $machinePath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = "$machinePath;$userPath"
}

Write-Step "Project root: $projectRoot"

if (-not $SkipSystemInstall) {
  Write-Step 'Checking system tools'
  Ensure-Command -Name 'winget' -Hint 'Install App Installer from Microsoft Store and rerun this script.'

  $isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $isAdmin) {
    Write-Warning 'Run PowerShell as Administrator for best results with package installation.'
  }

  Install-WithWinget -Id 'OpenJS.NodeJS' -DisplayName 'Node.js'
}

Refresh-Path

Write-Step 'Checking Node.js and npm'
Ensure-Command -Name 'node' -Hint 'Install Node.js and rerun this script.'
Ensure-Command -Name 'npm' -Hint 'Install npm and rerun this script.'

$nodeMajor = [int](& node -p "process.versions.node.split('.')[0]")
if ($nodeMajor -lt 24) {
  throw "Node.js 24+ required. Current major version: $nodeMajor"
}

Push-Location $projectRoot
try {
  Write-Step 'Installing project dependencies'
  cmd /c npm ci

  Write-Step 'Creating .env from .env.example (if missing)'
  cmd /c npm run env:sync

  Write-Step 'Generating Prisma client'
  cmd /c npm run prisma:generate

  Write-Step 'Applying Prisma schema to database'
  cmd /c npm run prisma:push

  Write-Step 'Building project'
  cmd /c npm run build

  Write-Host "`nBootstrap finished."
  Write-Host 'Open .env and fill required values: BOT_TOKEN, ADMIN_TELEGRAM_ID, SBP_REQUISITES.'
  Write-Host 'Development mode: npm run dev'
  Write-Host 'Production mode: npm start'

  if ($RunDev) {
    Write-Step 'Starting development mode'
    cmd /c npm run dev
  }
} finally {
  Pop-Location
}

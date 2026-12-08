$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

function Convert-SecureValueToText {
  param([Parameter(Mandatory = $true)][Security.SecureString]$SecureValue)

  $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
  try {
    return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
  }
  finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
  }
}

function Open-AdminBrowserWindow {
  param([Parameter(Mandatory = $true)][string]$Url)

  $browserCandidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  )

  foreach ($browserPath in $browserCandidates) {
    if (Test-Path -LiteralPath $browserPath) {
      Start-Process -FilePath $browserPath -ArgumentList "--new-window", $Url
      return
    }
  }

  # Chrome/Edge를 찾지 못한 경우 Windows 기본 브라우저로 엽니다.
  Start-Process $Url
}

if (-not (Test-Path -LiteralPath "node_modules")) {
  Write-Host "[ERROR] Required packages are not installed." -ForegroundColor Red
  Write-Host "Run npm.cmd install in this folder first."
  exit 1
}

if (-not (Test-Path -LiteralPath ".env")) {
  Write-Host "[ERROR] The .env file is missing." -ForegroundColor Red
  Write-Host "Copy .env.example to .env and check the database settings."
  exit 1
}

Write-Host ""
Write-Host "JBNU Defense AI Bootcamp Student Admin" -ForegroundColor Cyan
Write-Host ("App folder: " + $PSScriptRoot) -ForegroundColor Cyan
Write-Host "Passwords are hidden, kept in process memory, and cleared when the program exits."
Write-Host ""

$databaseSecureValue = Read-Host "MySQL bootcamp_app password" -AsSecureString
$adminSecureValue = Read-Host "Admin screen password" -AsSecureString
$adminConfirmSecureValue = Read-Host "Confirm admin screen password" -AsSecureString

$databasePlainValue = $null
$adminPlainValue = $null
$adminConfirmPlainValue = $null
$randomGenerator = $null

try {
  $databasePlainValue = Convert-SecureValueToText $databaseSecureValue
  $adminPlainValue = Convert-SecureValueToText $adminSecureValue
  $adminConfirmPlainValue = Convert-SecureValueToText $adminConfirmSecureValue

  if ([string]::IsNullOrWhiteSpace($databasePlainValue)) {
    Write-Host "[ERROR] Enter the MySQL password." -ForegroundColor Red
    exit 1
  }

  if ([string]::IsNullOrWhiteSpace($adminPlainValue)) {
    Write-Host "[ERROR] Enter the admin screen password." -ForegroundColor Red
    exit 1
  }

  if ($adminPlainValue -cne $adminConfirmPlainValue) {
    Write-Host "[ERROR] Admin screen passwords do not match." -ForegroundColor Red
    exit 1
  }

  $sessionBytes = New-Object byte[] 32
  $randomGenerator = [Security.Cryptography.RandomNumberGenerator]::Create()
  $randomGenerator.GetBytes($sessionBytes)
  $sessionSecretValue = [Convert]::ToBase64String($sessionBytes)

  $env:DB_PASSWORD = $databasePlainValue
  $env:ADMIN_PASSWORD = $adminPlainValue
  $env:SESSION_SECRET = $sessionSecretValue

  Write-Host ""
  Write-Host "Starting student admin: http://127.0.0.1:4310" -ForegroundColor Green
  Open-AdminBrowserWindow "http://127.0.0.1:4310"
  & node server.js
}
catch {
  Write-Host ""
  Write-Host "[STARTUP ERROR] $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
finally {
  if ($randomGenerator) { $randomGenerator.Dispose() }
  Remove-Item Env:DB_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:SESSION_SECRET -ErrorAction SilentlyContinue
  $databasePlainValue = $null
  $adminPlainValue = $null
  $adminConfirmPlainValue = $null
  $databaseSecureValue = $null
  $adminSecureValue = $null
  $adminConfirmSecureValue = $null
}

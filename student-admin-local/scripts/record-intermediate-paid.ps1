$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
Write-Host 'Record confirmed historical scholarship: 43 x KRW 1,200,000 + 6 x KRW 1,500,000 = KRW 60,600,000.'
Write-Host 'Existing different payment amounts will stop the entire operation.'
$account = Read-Host 'MySQL administrator user (Enter = root)'
if ([string]::IsNullOrWhiteSpace($account)) { $account = 'root' }
$securePassword = Read-Host 'MySQL administrator password (hidden, not saved)' -AsSecureString
$secretPointer = [IntPtr]::Zero
try {
  $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  $env:BENEFIT_MIGRATION_USER = $account
  $env:BENEFIT_MIGRATION_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCommand) { & $nodeCommand.Source scripts/record-intermediate-paid.js }
  else { & "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" scripts/record-intermediate-paid.js }
  if ($LASTEXITCODE -ne 0) { throw 'No partial payment records were committed. Check the message above.' }
}
finally {
  Remove-Item Env:BENEFIT_MIGRATION_USER -ErrorAction SilentlyContinue
  Remove-Item Env:BENEFIT_MIGRATION_PASSWORD -ErrorAction SilentlyContinue
  if ($secretPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer) }
  $securePassword = $null
}

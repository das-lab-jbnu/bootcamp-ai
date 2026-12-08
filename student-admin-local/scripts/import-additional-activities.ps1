$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
Write-Host 'Import additional activities from the verified workbook.'
Write-Host 'Missing dates, student identity mismatches and possible duplicates are held for review.'
Write-Host 'Existing course points and scholarship payment records will be preserved.'
$account = Read-Host 'MySQL administrator user (Enter = root)'
if ([string]::IsNullOrWhiteSpace($account)) { $account = 'root' }
$securePassword = Read-Host 'MySQL administrator password (hidden, not saved)' -AsSecureString
$secretPointer = [IntPtr]::Zero
try {
  $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  $env:BENEFIT_MIGRATION_USER = $account
  $env:BENEFIT_MIGRATION_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if ($nodeCommand) { & $nodeCommand.Source scripts/import-additional-activities.js }
  else { & "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" scripts/import-additional-activities.js }
  if ($LASTEXITCODE -ne 0) { throw 'Import stopped. Check the message above; do not share passwords.' }
}
finally {
  Remove-Item Env:BENEFIT_MIGRATION_USER -ErrorAction SilentlyContinue
  Remove-Item Env:BENEFIT_MIGRATION_PASSWORD -ErrorAction SilentlyContinue
  if ($secretPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer) }
  $securePassword = $null
}

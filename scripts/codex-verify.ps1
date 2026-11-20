$ErrorActionPreference = 'Stop'
# 一括検証: 型チェック → lint → テスト → ビルド
Set-Location (Split-Path -Parent $PSScriptRoot)
foreach ($step in @('typecheck', 'lint', 'test', 'build')) {
  Write-Host "== npm run $step"
  npm run $step
  if ($LASTEXITCODE -ne 0) { Write-Error "npm run $step failed"; exit 1 }
}
Write-Host 'All checks passed.'

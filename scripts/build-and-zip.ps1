$ErrorActionPreference = 'Stop'

Write-Host "=== SMART REVISION : Installation, Vérification, Build & Archive ZIP ===" -ForegroundColor Cyan

Write-Host "`n1/5 Installation des dépendances..." -ForegroundColor Yellow
npm install
if ($LASTEXITCODE -ne 0) { throw "Échec de npm install" }

Write-Host "`n2/5 Vérification TypeScript..." -ForegroundColor Yellow
npm run typecheck
if ($LASTEXITCODE -ne 0) { throw "Échec de la vérification TypeScript" }

Write-Host "`n3/5 Exécution des tests unitaires et d'intégration (Vitest)..." -ForegroundColor Yellow
npm run test
if ($LASTEXITCODE -ne 0) { throw "Échec des tests Vitest" }

Write-Host "`n4/5 Compilation de production PWA (Vite)..." -ForegroundColor Yellow
npm run build
if ($LASTEXITCODE -ne 0) { throw "Échec du build Vite" }

Write-Host "`n5/5 Création de l'archive smart-revision.zip..." -ForegroundColor Yellow
$zipPath = Join-Path $PSScriptRoot "..\smart-revision.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

$projectRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$excludeNames = @("node_modules", "dist", "coverage", "playwright-report", "test-results", ".git", "smart-revision.zip")
$items = Get-ChildItem -Path $projectRoot -Force | Where-Object { $excludeNames -notcontains $_.Name }
Compress-Archive -Path $items.FullName -DestinationPath $zipPath -Force

Write-Host "`nTerminé ! Archive créée : $zipPath" -ForegroundColor Green
Write-Host "Pour lancer les tests E2E Playwright : npx playwright install chromium && npm run test:e2e" -ForegroundColor Cyan

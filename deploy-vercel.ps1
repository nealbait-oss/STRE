$ErrorActionPreference = "Stop"

Write-Host "=== STRE · Despliegue Automático a Vercel (Web Responsiva + PWA) ===" -ForegroundColor Cyan

# 1. Verificar sesión en Vercel CLI
$whoami = npx --yes vercel whoami 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Host "Iniciando sesión en Vercel CLI (confirma en el navegador)..." -ForegroundColor Yellow
  npx --yes vercel login
}

# 2. Vincular proyecto en Vercel sin preguntas interactivas
Write-Host "Vinculando proyecto STRE en Vercel..." -ForegroundColor Cyan
npx --yes vercel link --yes

# 3. Sincronizar variables de .env hacia Vercel (production, preview, development)
if (Test-Path ".env") {
  Write-Host "Sincronizando variables de entorno (.env) con Vercel..." -ForegroundColor Cyan
  Get-Content ".env" | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $idx = $line.IndexOf("=")
      $key = $line.Substring(0, $idx).Trim()
      $val = $line.Substring($idx + 1).Trim()
      if ($key -and $val) {
        foreach ($targetEnv in @("production", "preview", "development")) {
          $val | npx --yes vercel env add $key $targetEnv --force 2>$null | Out-Null
        }
        Write-Host "  [OK] $key sincronizada" -ForegroundColor Green
      }
    }
  }
}

# 4. Compilar y desplegar a Producción
Write-Host "Desplegando bundle PWA a producción en Vercel..." -ForegroundColor Cyan
npx --yes vercel --prod --yes

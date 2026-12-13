# Windows .msix üretimi — electron-builder'ın `dir` çıktısını MakeAppx ile paketler.
#
# Kullanım (Windows, Windows 10/11 SDK kurulu):
#   pwsh -File scripts/build-msix.ps1
#   pwsh -File scripts/build-msix.ps1 -Version 1.0.0
#
# İmzalama (isteğe bağlı, Store dışı kurulum için zorunlu):
#   $env:WINDOWS_CERTIFICATE_BASE64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes("cert.pfx"))
#   $env:WINDOWS_CERTIFICATE_PASSWORD = "..."
param(
  [string]$Version = "",
  [string]$Stage = "release/msix-stage",
  [string]$Output = "release"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# Hata mesajını GitHub Actions anotasyonuna taşı: iş günlüğü olmadan da
# hangi adımın kırıldığı görünür.
trap {
  $line = $_.InvocationInfo.ScriptLineNumber
  Write-Host "::error file=scripts/build-msix.ps1,line=$line::$($_.Exception.Message)"
  Write-Host $_.ScriptStackTrace
  exit 1
}

Write-Host "::notice::MSIX hazırlığı başladı (kök: $root)"
if (-not $Version) {
  $Version = (Get-Content (Join-Path $root "package.json") -Raw | ConvertFrom-Json).version
}
$parts = @($Version.Split("."))
while ($parts.Count -lt 4) { $parts += "0" }
$fourPart = ($parts[0..3] -join ".")

$unpacked = Join-Path $root "release/win-unpacked"
$stagePath = Join-Path $root $Stage
if (-not (Test-Path (Join-Path $unpacked "Cracknostu.exe"))) {
  throw "release/win-unpacked/Cracknostu.exe bulunamadı. Önce: npx electron-builder --win nsis msi dir --publish never"
}

if (Test-Path $stagePath) { Remove-Item $stagePath -Recurse -Force }
New-Item -ItemType Directory -Path $stagePath | Out-Null
Copy-Item (Join-Path $unpacked "*") $stagePath -Recurse

# Manifest sürümü dört parçalı olmalı (1.0.0 → 1.0.0.0).
$manifest = Get-Content (Join-Path $root "packaging/msix/AppxManifest.xml") -Raw
$manifest = $manifest.Replace("__VERSION__", $fourPart)
$utf8 = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $stagePath "AppxManifest.xml"), $manifest, $utf8)

$assets = Join-Path $stagePath "Assets"
New-Item -ItemType Directory -Path $assets -Force | Out-Null
Copy-Item (Join-Path $root "src-tauri/icons/Square150x150Logo.png") $assets
Copy-Item (Join-Path $root "src-tauri/icons/Square44x44Logo.png") $assets
Copy-Item (Join-Path $root "src-tauri/icons/StoreLogo.png") $assets
Copy-Item (Join-Path $root "src-tauri/icons/icon.png") (Join-Path $assets "Cracknostu.png")

# Windows SDK içindeki makeappx.exe (en yeni x64 sürüm).
$makeappx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter makeappx.exe -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -match "\\x64\\" } |
  Sort-Object FullName -Descending |
  Select-Object -First 1
if (-not $makeappx) { throw "makeappx.exe bulunamadı; Windows 10/11 SDK'yı kurun." }

New-Item -ItemType Directory -Path (Join-Path $root $Output) -Force | Out-Null
$msix = Join-Path $root (Join-Path $Output "Cracknostu-$Version-x64.msix")
$makeappxOutput = (& $makeappx.FullName pack /d $stagePath /p $msix /o 2>&1 | Out-String)
Write-Host $makeappxOutput
if ($LASTEXITCODE -ne 0) {
  foreach ($line in ($makeappxOutput -split "`r?`n")) {
    if ($line.Trim()) { Write-Host "::error file=scripts/build-msix.ps1::MakeAppx: $($line.Trim())" }
  }
  throw "MakeAppx başarısız (kod $LASTEXITCODE)"
}

# Sertifika verilmişse imzala; verilmemişse imzasız .msix bırakılır.
if ($env:WINDOWS_CERTIFICATE_BASE64) {
  $pfx = Join-Path $env:RUNNER_TEMP "cracknostu.pfx"
  [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINDOWS_CERTIFICATE_BASE64))
  $signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter signtool.exe -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match "\\x64\\" } |
    Sort-Object FullName -Descending |
    Select-Object -First 1
  if (-not $signtool) { throw "signtool.exe bulunamadı." }
  & $signtool.FullName sign /fd SHA256 /a /f $pfx /p $env:WINDOWS_CERTIFICATE_PASSWORD $msix
  if ($LASTEXITCODE -ne 0) { throw "signtool başarısız (kod $LASTEXITCODE)" }
  Remove-Item $pfx -Force
}

Write-Host "MSIX hazır: $msix"

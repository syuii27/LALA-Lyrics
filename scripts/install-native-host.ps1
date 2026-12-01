# Compiles the zero-dependency Windows transparent lyrics overlay using built-in csc.exe
# and registers the current-user (HKCU) Microsoft Edge Native Messaging host.
# Run explicitly by the user; no administrator privileges required.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$HostName = 'com.amlyrics.desktop_overlay'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$CscPath = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$SourceCs = Join-Path $RepoRoot 'src\native\lyrics-overlay.cs'
$DistManifest = Join-Path $RepoRoot 'dist\manifest.json'
$SrcManifest = Join-Path $RepoRoot 'src\manifest.json'
$OutDir = Join-Path $RepoRoot 'dist\native'
$ExePath = Join-Path $OutDir 'lyrics-overlay.exe'
$HostJsonPath = Join-Path $OutDir "$HostName.json"
$RegPath = "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$HostName"

if (-not (Test-Path $CscPath)) {
  throw "Built-in .NET Framework csc.exe not found at: $CscPath"
}
if (-not (Test-Path $SourceCs)) {
  throw "Native overlay source not found at: $SourceCs"
}

$ManifestPath = if (Test-Path $DistManifest) { $DistManifest } else { $SrcManifest }
$Manifest = Get-Content -Raw -Encoding UTF8 $ManifestPath | ConvertFrom-Json
if (-not $Manifest.key) {
  throw "Missing fixed public 'key' in $ManifestPath"
}

# Compute deterministic Chromium/Edge Extension ID from DER SPKI public key (SHA-256 first 16 bytes -> a..p).
$KeyBytes = [Convert]::FromBase64String([string]$Manifest.key)
$Sha256 = [System.Security.Cryptography.SHA256]::Create()
try {
  $Hash = $Sha256.ComputeHash($KeyBytes)
} finally {
  $Sha256.Dispose()
}
$Sb = New-Object System.Text.StringBuilder 32
for ($i = 0; $i -lt 16; $i++) {
  $b = $Hash[$i]
  [void]$Sb.Append([char](97 + (($b -shr 4) -band 0xF)))
  [void]$Sb.Append([char](97 + ($b -band 0xF)))
}
$ExtensionId = $Sb.ToString()

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

# Stop any running overlay process from this exact path before overwriting exe.
Get-Process -Name 'lyrics-overlay' -ErrorAction SilentlyContinue | ForEach-Object {
  try {
    if ($_.Path -eq $ExePath) {
      Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 150
    }
  } catch {}
}

& $CscPath /nologo /optimize+ /unsafe /target:winexe /r:System.Drawing.dll "/out:$ExePath" $SourceCs
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $ExePath)) {
  throw "csc.exe compilation failed with exit code $LASTEXITCODE"
}

$HostObj = [ordered]@{
  name            = $HostName
  description     = 'Pure-transparent desktop lyrics overlay for Apple Music Web'
  path            = $ExePath
  type            = 'stdio'
  allowed_origins = @("chrome-extension://$ExtensionId/")
}
$HostJson = $HostObj | ConvertTo-Json -Depth 4
# Edge Native Messaging requires BOM-free UTF-8 JSON.
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($HostJsonPath, $HostJson + "`n", $Utf8NoBom)

New-Item -Path $RegPath -Force | Out-Null
Set-ItemProperty -Path $RegPath -Name '(default)' -Value $HostJsonPath

Write-Host "已编译并注册透明桌面歌词原生端："
Write-Host "  扩展 ID   : $ExtensionId"
Write-Host "  渲染程序  : $ExePath"
Write-Host "  主机清单  : $HostJsonPath"
Write-Host "  注册表项  : $RegPath"
Write-Host "请在 edge://extensions/ 刷新 dist/ 扩展，随后即可点击页面右下角“透明”开启。"
Write-Host "如需彻底清理，可运行：powershell -ExecutionPolicy Bypass -File scripts\uninstall-native-host.ps1"

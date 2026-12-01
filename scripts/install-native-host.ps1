# Compiles the zero-dependency Windows transparent lyrics overlay using built-in csc.exe
# and registers the current-user (HKCU) Microsoft Edge Native Messaging host.
# Run explicitly by the user; no administrator privileges required.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$HostName = 'com.amlyrics.desktop_overlay'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$SystemRoot = if ($env:SystemRoot) { $env:SystemRoot } else { 'C:\Windows' }
$CscCandidates = @(
  (Join-Path $SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
  (Join-Path $SystemRoot 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
)
$CscPath = $CscCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

$SourceCs = Join-Path $RepoRoot 'src\native\lyrics-overlay.cs'
$SrcManifest = Join-Path $RepoRoot 'src\manifest.json'
$DistManifest = Join-Path $RepoRoot 'dist\manifest.json'
$OutDir = Join-Path $RepoRoot 'dist\native'
$ExePath = Join-Path $OutDir 'lyrics-overlay.exe'
$HostJsonPath = Join-Path $OutDir "$HostName.json"
$RegPath = "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$HostName"

if (-not $CscPath) {
  throw "Built-in .NET Framework csc.exe not found under $SystemRoot\Microsoft.NET\Framework(64)\v4.0.30319\"
}
if (-not (Test-Path -LiteralPath $SourceCs)) {
  throw "Native overlay source not found at: $SourceCs"
}

# Prefer src\manifest.json so stale dist\manifest.json never overrides updated public key;
# fall back to dist\manifest.json for target-PC bundles copied without full src/.
$ManifestPath = if (Test-Path -LiteralPath $SrcManifest) {
  $SrcManifest
} elseif (Test-Path -LiteralPath $DistManifest) {
  $DistManifest
} else {
  throw "Neither $SrcManifest nor $DistManifest was found."
}

$Manifest = Get-Content -Raw -Encoding UTF8 -LiteralPath $ManifestPath | ConvertFrom-Json
$KeyProp = $Manifest.PSObject.Properties['key']
$ManifestKey = if ($null -ne $KeyProp -and $null -ne $KeyProp.Value) { [string]$KeyProp.Value } else { '' }
if ([string]::IsNullOrWhiteSpace($ManifestKey)) {
  throw "Missing fixed public 'key' in $ManifestPath"
}

# Compute deterministic Chromium/Edge Extension ID from DER SPKI public key (SHA-256 first 16 bytes -> a..p).
$KeyBytes = [Convert]::FromBase64String($ManifestKey)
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

[void][System.IO.Directory]::CreateDirectory($OutDir)

# Stop any running overlay process from this exact path and wait for file handles to release.
Get-Process -Name 'lyrics-overlay' -ErrorAction SilentlyContinue | ForEach-Object {
  try {
    if ($_.Path -and [string]::Equals($_.Path, $ExePath, [System.StringComparison]::OrdinalIgnoreCase)) {
      Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
      [void]$_.WaitForExit(3000)
    }
  } catch {}
}

& $CscPath /nologo /codepage:65001 /optimize+ /unsafe /target:winexe /r:System.Drawing.dll "/out:$ExePath" $SourceCs
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $ExePath)) {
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
Write-Host "  编译器    : $CscPath"
Write-Host "  渲染程序  : $ExePath"
Write-Host "  主机清单  : $HostJsonPath"
Write-Host "  注册表项  : $RegPath"
if (-not (Test-Path -LiteralPath $DistManifest)) {
  Write-Host "提示：尚未检测到 dist\manifest.json，请先运行 npm.cmd run build 生成 dist/ 后再到 edge://extensions/ 加载。"
} else {
  Write-Host "请在 edge://extensions/ 刷新 dist/ 扩展，随后即可点击页面右下角“透明”开启。"
}
Write-Host "如需彻底清理，可运行：powershell -ExecutionPolicy Bypass -File scripts\uninstall-native-host.ps1"

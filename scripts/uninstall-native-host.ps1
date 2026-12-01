# Removes the current-user (HKCU) Edge Native Messaging host registration and local dist/native/ build output.
# Pass -ForceRegistry to delete the HKCU key even if it currently points to a different directory.

param(
  [switch]$ForceRegistry
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$HostName = 'com.amlyrics.desktop_overlay'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$OutDir = Join-Path $RepoRoot 'dist\native'
$ExePath = Join-Path $OutDir 'lyrics-overlay.exe'
$HostJsonPath = Join-Path $OutDir "$HostName.json"
$RegPath = "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$HostName"

Get-Process -Name 'lyrics-overlay' -ErrorAction SilentlyContinue | ForEach-Object {
  try {
    if ($_.Path -and [string]::Equals($_.Path, $ExePath, [System.StringComparison]::OrdinalIgnoreCase)) {
      Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
      [void]$_.WaitForExit(3000)
    }
  } catch {}
}

if (Test-Path -LiteralPath $RegPath) {
  $RegItem = Get-ItemProperty -LiteralPath $RegPath -ErrorAction SilentlyContinue
  $DefaultProp = if ($null -ne $RegItem) { $RegItem.PSObject.Properties['(default)'] } else { $null }
  $CurrentTarget = if ($null -ne $DefaultProp -and $null -ne $DefaultProp.Value) { [string]$DefaultProp.Value } else { '' }
  $PointsHere = [string]::Equals($CurrentTarget, $HostJsonPath, [System.StringComparison]::OrdinalIgnoreCase)
  $TargetMissing = [string]::IsNullOrWhiteSpace($CurrentTarget) -or (-not (Test-Path -LiteralPath $CurrentTarget))

  if ($ForceRegistry -or $PointsHere -or $TargetMissing) {
    Remove-Item -LiteralPath $RegPath -Recurse -Force
    Write-Host "已删除注册表项：$RegPath"
  } else {
    Write-Host "保留注册表项：$RegPath（当前指向其他目录：$CurrentTarget；如需强制删除请附加 -ForceRegistry）"
  }
} else {
  Write-Host "未发现注册表项：$RegPath（无需删除）"
}

if (Test-Path -LiteralPath $OutDir) {
  Remove-Item -LiteralPath $OutDir -Recurse -Force
  Write-Host "已清理本地构建目录：$OutDir"
} else {
  Write-Host "未发现目录：$OutDir（无需删除）"
}

Write-Host "卸载完成，纯扩展 Document PiP 模式仍可继续使用。"

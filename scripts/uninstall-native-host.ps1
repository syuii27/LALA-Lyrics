# Removes the current-user (HKCU) Edge Native Messaging host registration and local dist/native/ build output.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$HostName = 'com.amlyrics.desktop_overlay'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$OutDir = Join-Path $RepoRoot 'dist\native'
$ExePath = Join-Path $OutDir 'lyrics-overlay.exe'
$RegPath = "HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\$HostName"

Get-Process -Name 'lyrics-overlay' -ErrorAction SilentlyContinue | ForEach-Object {
  try {
    if ($_.Path -eq $ExePath) {
      Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
      Start-Sleep -Milliseconds 150
    }
  } catch {}
}

if (Test-Path $RegPath) {
  Remove-Item -Path $RegPath -Recurse -Force
  Write-Host "已删除注册表项：$RegPath"
} else {
  Write-Host "未发现注册表项：$RegPath（无需删除）"
}

if (Test-Path $OutDir) {
  Remove-Item -Path $OutDir -Recurse -Force
  Write-Host "已清理本地构建目录：$OutDir"
} else {
  Write-Host "未发现目录：$OutDir（无需删除）"
}

Write-Host "卸载完成，无残留配置。纯扩展 Document PiP 模式仍可继续使用。"

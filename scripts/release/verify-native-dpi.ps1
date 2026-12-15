# Read-only physical Windows acceptance probe. Does not change display settings.
param(
    [Parameter(Mandatory=$true)][int]$ProcessId,
    [Parameter(Mandatory=$true)][ValidateSet(100,125,150)][int]$ExpectedPercent,
    [string]$OutputPath = "native-dpi-evidence.json"
)
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class NativeDpiProbe {
    [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr hwnd);
}
"@
$app = Get-Process -Id $ProcessId
$app.Refresh()
if ($app.MainWindowHandle -eq [IntPtr]::Zero) { throw 'Application main window unavailable' }
$dpi = [NativeDpiProbe]::GetDpiForWindow($app.MainWindowHandle)
$expectedDpi = [int](96 * $ExpectedPercent / 100)
$record = [ordered]@{
    recordedAtUtc = [DateTime]::UtcNow.ToString("o")
    process = $app.ProcessName
    actualDpi = $dpi
    expectedDpi = $expectedDpi
    expectedPercent = $ExpectedPercent
    matched = ($dpi -eq $expectedDpi)
}
$record | ConvertTo-Json | Set-Content -LiteralPath $OutputPath -Encoding utf8
$record | ConvertTo-Json
if ($dpi -ne $expectedDpi) { throw "Native window DPI differs from requested acceptance level" }

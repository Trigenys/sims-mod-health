param(
    [Parameter(Mandatory=$true)][string]$MsiPath,
    [Parameter(Mandatory=$true)][string]$SetDpiPath,
    [Parameter(Mandatory=$true)][string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
    throw 'Scale-changing qualification is restricted to disposable GitHub-hosted Windows runners'
}
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
if ((Get-FileHash -LiteralPath $MsiPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne '09e3e23161a216bb87e58ea36c13d84a97b0c1a1f855b5f3c2e57c0b830270ea') {
    throw 'Unexpected beta.11 artifact digest'
}
$original = (& $SetDpiPath value | Out-String).Trim()
if ($original -notmatch '^\d+$' -or [int]$original -lt 100) { throw "Interactive monitor scale unavailable: $original" }
function Invoke-Msi([string]$verb) {
    $p = Start-Process msiexec.exe -ArgumentList @($verb, ('"{0}"' -f (Resolve-Path $MsiPath).Path), '/qn', '/norestart') -PassThru -Wait
    if ($p.ExitCode -notin @(0,3010)) { throw "MSI $verb failed: $($p.ExitCode)" }
}
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class DpiWindowEvidence {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr v);
}
"@
Add-Type -AssemblyName System.Drawing
$installed = $false
$app = $null
try {
    Invoke-Msi '/i'
    $installed = $true
    $exe = @("$env:ProgramFiles/Sims Mod Health", "$env:LOCALAPPDATA/Programs/Sims Mod Health") |
        Where-Object { Test-Path $_ } |
        ForEach-Object { Get-ChildItem -LiteralPath $_ -File -Filter '*.exe' } |
        Where-Object { $_.Name -match 'sims.?mod.?health' } | Select-Object -First 1
    if (-not $exe) { throw 'Application executable not found' }
    foreach ($scale in @(100,125,150)) {
        & $SetDpiPath $scale
        Start-Sleep -Seconds 3
        $actual = (& $SetDpiPath value | Out-String).Trim()
        if ($actual -ne [string]$scale) { throw "Runner monitor rejected scale $scale, actual $actual" }
        $app = Start-Process -FilePath $exe.FullName -PassThru
        for ($i=0; $i -lt 45; $i++) {
            Start-Sleep -Seconds 1
            $app.Refresh()
            if ($app.HasExited) { throw "App exited at scale $scale" }
            if ($app.MainWindowHandle -ne [IntPtr]::Zero) { break }
        }
        if ($app.MainWindowHandle -eq [IntPtr]::Zero) { throw "No native window at scale $scale" }
        Start-Sleep -Seconds 3
        & "$PSScriptRoot/verify-native-dpi.ps1" -ProcessId $app.Id -ExpectedPercent $scale -OutputPath (Join-Path $OutputDirectory "dpi-$scale.json")
        $oldContext = [DpiWindowEvidence]::SetThreadDpiAwarenessContext([IntPtr](-4))
        try {
            [void][DpiWindowEvidence]::SetForegroundWindow($app.MainWindowHandle)
            Start-Sleep -Seconds 1
            $rect = New-Object DpiWindowEvidence+RECT
            if (-not [DpiWindowEvidence]::GetWindowRect($app.MainWindowHandle,[ref]$rect)) { throw 'Cannot read native window bounds' }
            $w = $rect.Right-$rect.Left; $h = $rect.Bottom-$rect.Top
            if ($w -lt 1 -or $h -lt 1 -or $w -gt 8192 -or $h -gt 8192) { throw 'Invalid window bounds' }
            $bmp = [System.Drawing.Bitmap]::new($w,$h)
            $graphics = [System.Drawing.Graphics]::FromImage($bmp)
            try {
                $graphics.CopyFromScreen($rect.Left,$rect.Top,0,0,$bmp.Size)
                $bmp.Save((Join-Path $OutputDirectory "window-$scale.png"),[System.Drawing.Imaging.ImageFormat]::Png)
                $colors = [System.Collections.Generic.HashSet[int]]::new()
                for ($y=0; $y -lt $h; $y+=16) { for ($x=0; $x -lt $w; $x+=16) { [void]$colors.Add($bmp.GetPixel($x,$y).ToArgb()) } }
                if ($colors.Count -lt 8) { throw 'Native screenshot is blank or insufficiently rendered' }
            } finally { $graphics.Dispose(); $bmp.Dispose() }
        } finally { if ($oldContext -ne [IntPtr]::Zero) { [void][DpiWindowEvidence]::SetThreadDpiAwarenessContext($oldContext) } }
        $app.CloseMainWindow() | Out-Null
        if (-not $app.WaitForExit(5000)) { Stop-Process -Id $app.Id -Force }
        $app = $null
        Write-Host "NATIVE_DPI_OK scale=$scale"
    }
} finally {
    if ($app -and -not $app.HasExited) { Stop-Process -Id $app.Id -Force }
    & $SetDpiPath ([int]$original)
    if ($installed) { Invoke-Msi '/x' }
}

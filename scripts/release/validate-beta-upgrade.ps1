param(
    [Parameter(Mandatory=$true)][string]$CandidateMsi,
    [Parameter(Mandatory=$true)][string]$ExpectedMsiVersion,
    [string]$PreviousMsi
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$old = Join-Path $env:RUNNER_TEMP 'smh-beta6.msi'
$url = 'https://github.com/Trigenys/sims-mod-health/releases/download/v0.1.0-beta.6/Sims-Mod-Health-v0.1.0-beta.6-windows-x64.msi'
$expected = '0eacbb955d7ecbc4e3e3e9ce35ec6ed04922a3e494a915de948e32fb9bca6f6f'
$oldSchema = 9
$oldLabel = 'beta.6'
if ($PreviousMsi) {
    $old = $PreviousMsi
    $expected = '75444f239e3f0dd95c59ad940d59d18018b11918cf6fa6a826d8070d80ddeafc'
    $oldSchema = 14
    $oldLabel = 'beta.10'
} else {
    Invoke-WebRequest -Uri $url -OutFile $old
}
if ((Get-FileHash -LiteralPath $old -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) {
    throw "Previous $oldLabel MSI digest mismatch"
}
function Read-MsiProperties([string]$Path) {
    $installer = New-Object -ComObject WindowsInstaller.Installer
    $database = $installer.GetType().InvokeMember('OpenDatabase', 'InvokeMethod', $null, $installer, @((Resolve-Path -LiteralPath $Path).Path, 0))
    $properties = @{}
    try {
        foreach ($name in @('ProductCode','UpgradeCode','ProductVersion')) {
            # MSI SQL identifiers use literal backticks.
            $query = 'SELECT `Value` FROM `Property` WHERE `Property` = ' + "'" + $name + "'"
            $view = $database.GetType().InvokeMember('OpenView', 'InvokeMethod', $null, $database, @($query))
            try {
                [void]$view.GetType().InvokeMember('Execute', 'InvokeMethod', $null, $view, $null)
                $record = $view.GetType().InvokeMember('Fetch', 'InvokeMethod', $null, $view, $null)
                if (-not $record) { throw "Missing MSI property $name" }
                try { $properties[$name] = [string]$record.GetType().InvokeMember('StringData', 'GetProperty', $null, $record, @(1)) }
                finally { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($record) }
            } finally { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($view) }
        }
        return $properties
    } finally {
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($database)
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($installer)
    }
}
function Get-InstalledProducts {
    $paths = @(
        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )
    @(foreach ($path in $paths) {
        Get-ItemProperty -Path $path -ErrorAction SilentlyContinue |
            Where-Object { $_.PSObject.Properties.Name -contains 'DisplayName' -and $_.DisplayName -eq 'Sims Mod Health' }
    })
}
$oldProperties = Read-MsiProperties $old
$newProperties = Read-MsiProperties $CandidateMsi
if ($newProperties.ProductVersion -ne $ExpectedMsiVersion) { throw 'Candidate MSI ProductVersion mismatch' }
if ($oldProperties.UpgradeCode -ne $newProperties.UpgradeCode) { throw 'MSI upgrade family changed' }
if ($oldProperties.ProductCode -eq $newProperties.ProductCode) { throw 'MSI ProductCode must change for major upgrade' }
$oldParts = ($oldProperties.ProductVersion -split '\.') | Select-Object -First 3
if ([version]$newProperties.ProductVersion -le [version]($oldParts -join '.')) { throw 'Candidate is not newer in the first three MSI fields' }
Write-Host "MSI upgrade: $($oldProperties.ProductVersion) -> $($newProperties.ProductVersion); UpgradeCode unchanged"
$appData = Join-Path $env:APPDATA 'com.trigenys.simsmodhealth'
$db = Join-Path $appData 'sims-mod-health.sqlite3'
if (Test-Path -LiteralPath $appData) {
    throw 'Clean-runner migration fixture precondition failed: app data already exists'
}
function Invoke-Installer([string]$Verb, [string]$Msi) {
    $proc = Start-Process msiexec.exe -ArgumentList @($Verb, ('"{0}"' -f $Msi), '/qn', '/norestart') -Wait -PassThru
    if ($proc.ExitCode -notin @(0,3010)) { throw "MSI $Verb failed: $($proc.ExitCode)" }
}
function Find-Executable {
    $paths = @(
        (Join-Path $env:ProgramFiles 'Sims Mod Health'),
        (Join-Path $env:LOCALAPPDATA 'Programs\Sims Mod Health')
    )
    foreach ($path in $paths) {
        if (Test-Path -LiteralPath $path) {
            $exe = Get-ChildItem -LiteralPath $path -File -Filter '*.exe' | Where-Object { $_.Name -match 'sims.?mod.?health' } | Select-Object -First 1
            if ($exe) { return $exe.FullName }
        }
    }
    throw 'Installed application executable not found'
}
function Launch-And-Close([int]$Version) {
    $proc = Start-Process -FilePath (Find-Executable) -PassThru
    try {
        $ready = $false
        for ($i=0; $i -lt 45; $i++) {
            Start-Sleep -Seconds 1
            $proc.Refresh()
            if ($proc.HasExited) { throw "Application exited before startup qualification: $($proc.ExitCode)" }
            if (Test-Path -LiteralPath $db) {
                $actual = & python -c "import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); print(c.execute('pragma user_version').fetchone()[0]); c.close()" $db
                if ($LASTEXITCODE -eq 0 -and [string]$actual -eq [string]$Version) { $ready=$true; break }
            }
        }
        if (-not $ready) { throw "Application did not reach schema $Version" }
        Start-Sleep -Seconds 2
        $proc.Refresh()
        if ($proc.HasExited) { throw 'Application exited during startup check' }
    } finally {
        if (-not $proc.HasExited) {
            [void]$proc.CloseMainWindow()
            if (-not $proc.WaitForExit(10000)) { Stop-Process -Id $proc.Id -Force; $proc.WaitForExit() }
        }
    }
}
$fixture = Join-Path $env:RUNNER_TEMP 'smh-migration-fixture'
$game = Join-Path $fixture 'Custom game'
New-Item -ItemType Directory -Path (Join-Path $game 'Game/Bin'), (Join-Path $game 'Data/Client') -Force | Out-Null
[IO.File]::WriteAllBytes((Join-Path $game 'Game/Bin/TS4_x64.exe'), [byte[]](1,2,3))
Set-Content -LiteralPath (Join-Path $game 'Game/Bin/Default.ini') -Value "[Version]`ngameversion = 1.119.0.0" -Encoding ascii
$mods = Join-Path $fixture 'Mods'
New-Item -ItemType Directory -Path $mods -Force | Out-Null
$payload = Join-Path $mods 'preserve.package'
[IO.File]::WriteAllBytes($payload, [byte[]](1,2,3,4,5))
$before = (Get-FileHash -LiteralPath $payload -Algorithm SHA256).Hash
Invoke-Installer '/i' $old
$registeredOld = @(Get-InstalledProducts)
if ($registeredOld.Count -ne 1 -or $registeredOld[0].PSChildName -ne $oldProperties.ProductCode) { throw 'Expected exactly the old installed MSI' }
Launch-And-Close $oldSchema
$oldExeHash = (Get-FileHash -LiteralPath (Find-Executable) -Algorithm SHA256).Hash
# Populate the database created by the actual previous executable, not a
# reconstructed schema. Keep every generated byte outside the user's folders.
@'
import sqlite3,sys
db,root,mods,digest,old_schema=sys.argv[1:]
c=sqlite3.connect(db)
assert c.execute("pragma user_version").fetchone()[0]==int(old_schema)
c.execute("insert into installations(id,game_root,mods_root,platform,game_version,discovered_at,last_seen_at) values(9001,?,?, 'windows','1.119.0.0','now','now')",(root,mods))
c.execute("insert into local_files(id,installation_id,relative_path,file_kind) values(9001,9001,'preserve.package','package')")
c.execute("insert into fingerprints(local_file_id,kind,value,algorithm_version,computed_at) values(9001,'sha256',?,'sha256-v1','now')",(digest.lower(),))
c.execute("insert into preferences(key,value_json,updated_at) values('beta-migration-fixture','true','now')")
if int(old_schema)==14:
    import pathlib
    game=str(pathlib.Path(root)/'Custom game')
    c.execute("insert into game_content_installations(install_root,provider,provider_evidence,game_version,version_evidence_kind,version_confidence,sentinel_json,first_seen_at,last_seen_at) values(?,'unknown','manual','1.119.0.0','default_ini','definitive','[]','now','now')",(game,))
c.commit()
c.close()
'@ | python - $db $fixture $mods $before $oldSchema
if ($LASTEXITCODE -ne 0) { throw "Failed to seed $oldLabel data" }
# Do not uninstall the previous MSI. Windows Installer must perform the upgrade itself.
Invoke-Installer '/i' $CandidateMsi
$registeredNew = @(Get-InstalledProducts)
if ($registeredNew.Count -ne 1 -or $registeredNew[0].PSChildName -ne $newProperties.ProductCode) { throw 'Direct upgrade did not replace the old product with exactly one new product' }
if ((Get-FileHash -LiteralPath (Find-Executable) -Algorithm SHA256).Hash -eq $oldExeHash) { throw 'Installed executable did not change' }
if (-not (Test-Path -LiteralPath $db)) { throw 'Upgrade removed the user database' }
Launch-And-Close 14
@'
import sqlite3,sys,pathlib
p=pathlib.Path(sys.argv[1]); c=sqlite3.connect(p)
assert c.execute("pragma user_version").fetchone()[0]==14
assert c.execute("pragma integrity_check").fetchone()[0]=='ok'
assert not c.execute("pragma foreign_key_check").fetchall()
assert c.execute("select relative_path from local_files where id=9001").fetchone()==('preserve.package',)
assert c.execute("select value_json from preferences where key='beta-migration-fixture'").fetchone()==('true',)
assert c.execute("select value from fingerprints where local_file_id=9001").fetchone()==(sys.argv[2].lower(),)
if int(sys.argv[3])==14:
    root=c.execute("select game_root from installations where id=9001").fetchone()[0]
    assert c.execute("select install_root from game_content_installations where provider_evidence='manual'").fetchone()==(str(pathlib.Path(root)/'Custom game'),)
c.close()
old_schema=int(sys.argv[3])
if old_schema==9:
    backups=list((p.parent/'database-upgrade-backups').glob('schema-9-*.sqlite3'))
    assert len(backups)==1
    with sqlite3.connect(backups[0]) as old:
        assert old.execute("pragma user_version").fetchone()[0]==9
        assert old.execute("pragma integrity_check").fetchone()[0]=='ok'
        assert old.execute("select value from fingerprints where local_file_id=9001").fetchone()==(sys.argv[2].lower(),)
    print("BETA6_DIRECT_UPGRADE_OK schema=9->14 backup=verified data=preserved")
else:
    assert old_schema==14
    print("BETA10_DIRECT_UPGRADE_OK schema=14->14 data=preserved")
'@ | python - $db $before $oldSchema
if ($LASTEXITCODE -ne 0) { throw 'Migrated data or pre-upgrade backup verification failed' }
if ((Get-FileHash -LiteralPath $payload -Algorithm SHA256).Hash -ne $before) { throw 'Mods bytes changed' }
Invoke-Installer '/x' $CandidateMsi
Write-Host "$oldLabel direct MSI upgrade and real application startup passed"

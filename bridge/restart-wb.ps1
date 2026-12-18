# Restart the Workbench that holds the NET API port, freeing its memory between build steps.
# Called by the bridge (MG_WB_RESTART_CMD) with the Workbench PID; kills only that PID, and only if it is a
# Workbench started on the Mapgenerator addon, then relaunches it on MG_Test.ent and waits for the NET API.
param([int]$WbPid, [int]$Port = 5775)
$p = Get-CimInstance Win32_Process -Filter "ProcessId=$WbPid"
if (-not $p -or $p.Name -notlike "ArmaReforgerWorkbench*" -or $p.CommandLine -notmatch "Mapgenerator") { Write-Output "not my Workbench: $WbPid"; exit 1 }
$exe = $p.ExecutablePath; $cmd = $p.CommandLine
$argsLine = if ($cmd.StartsWith('"')) { $cmd.Substring($cmd.IndexOf('"', 1) + 1) } else { $cmd.Substring($cmd.IndexOf(' ') + 1) }
Stop-Process -Id $WbPid -Force
while (Get-Process -Id $WbPid -ErrorAction SilentlyContinue) { Start-Sleep 2 }
# The Workbench resolves './addons' (base game data, addon 58D0FB3206B6F859) against its working directory:
# it must start in the game folder, not its own, or it stops on a "Missing Addon" popup.
$cwd = $env:MG_WB_CWD
if (-not $cwd) { $cwd = Join-Path (Split-Path (Split-Path (Split-Path $exe))) "Arma Reforger" }
if (-not (Test-Path (Join-Path $cwd "addons"))) { Write-Output "no addons folder in $cwd (set MG_WB_CWD to the game folder)"; exit 3 }
$n = Start-Process -FilePath $exe -ArgumentList $argsLine -WorkingDirectory $cwd -PassThru
Write-Output "relaunched $($n.Id)"
$t = (Get-Date).AddMinutes(15)
while ((Get-Date) -lt $t) { if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { Start-Sleep 20; exit 0 }; Start-Sleep 5 }
exit 2

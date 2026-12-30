param([string]$Model = 'qwen4-35b-a3b')
$ErrorActionPreference = 'Stop'
$node = (Get-Command node.exe -All | Where-Object Version -Like '24.*' | Select-Object -First 1).Source
if (!$node) { throw 'BriefReady requires Node 24 on PATH.' }
$dir = Join-Path $env:LOCALAPPDATA '.briefready'
$credential = Join-Path $dir 'round2-adaption.dpapi'
if (!(Test-Path -LiteralPath $credential)) { throw 'Missing private Adaption credential for this Windows user.' }
foreach ($port in 4004,5177) {
    if ([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains $port) {
        throw "Port $port is already in use. Check the running BriefReady demo first."
    }
}

function Start-BriefReadyProcess($folder, $arguments, $settings) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = $node
    $info.WorkingDirectory = Join-Path $PSScriptRoot $folder
    $info.Arguments = $arguments
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.EnvironmentVariables.Remove('ADAPTION_API_KEY')
    foreach ($entry in $settings.GetEnumerator()) {
        $info.EnvironmentVariables[$entry.Key] = $entry.Value
    }
    return [Diagnostics.Process]::Start($info)
}

function Wait-BriefReadyService($process, $url) {
    for ($i=0; $i -lt 30; $i++) {
        if ($process.HasExited) { throw "Failed to start $url" }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2
            if ($response.StatusCode -eq 200) { return }
        } catch { Start-Sleep -Milliseconds 400 }
    }
    throw "Timed out starting $url"
}

$secure = ConvertTo-SecureString ([IO.File]::ReadAllText($credential))
try {
    $api = Start-BriefReadyProcess 'backend' '--use-system-ca server.js' @{
        HOST='127.0.0.1'; PORT='4004'; FRONTEND_ORIGINS='http://127.0.0.1:5177'
        AI_PROVIDER='adaption'; ADAPTION_MODEL=$Model
        ADAPTION_API_KEY=[Net.NetworkCredential]::new('', $secure).Password
        DB_PATH=(Join-Path $dir 'live.sqlite')
    }
    Wait-BriefReadyService $api 'http://127.0.0.1:4004/health'
    $ui = Start-BriefReadyProcess 'frontend' 'node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5177 --strictPort' @{
        VITE_API_URL='http://127.0.0.1:4004'
    }
    Wait-BriefReadyService $ui 'http://127.0.0.1:5177/'
    Write-Output "BriefReady Live ($Model) http://127.0.0.1:5177/  API PID $($api.Id)  UI PID $($ui.Id)"
} catch {
    foreach ($child in @($ui,$api)) {
        if ($child -and !$child.HasExited) { $child.Kill() }
    }
    throw
} finally { $secure.Dispose() }

# progress.ps1 - live progress bar for a city build.
# Run:  powershell -ExecutionPolicy Bypass -File F:\mc-bot\progress.ps1          (real bot, bot.log)
#       powershell -ExecutionPolicy Bypass -File F:\mc-bot\progress.ps1 test     (test bot, test-bot.log)
param([string]$which = '')
$log = if ($which -eq 'test') { 'F:\mc-bot\test-bot.log' } else { 'F:\mc-bot\bot.log' }
$max = 0; $done = 0; $city = 'city'; $start = $null
Write-Host "Watching $log ... (Ctrl+C to close this window, the build keeps going)" -ForegroundColor Cyan
Get-Content $log -Wait -Tail 400 | ForEach-Object {
  $line = $_
  if ($line -match 'city (\d+) generated in .*?(\d+) tiles') { $city = "city #$($Matches[1])"; $max = [int]$Matches[2]; $done = 0; $start = Get-Date }
  elseif ($line -match 'maximum to (\d+)') { $max = [int]$Matches[1] }
  elseif ($line -match 'value to (\d+)') { $done = [int]$Matches[1]; if (-not $start) { $start = Get-Date } }
  elseif ($line -match 'Welcome to (.+?) \(') { Write-Progress -Activity "Building $city" -Completed; Write-Host "DONE: $($Matches[1]) is finished!" -ForegroundColor Green }
  elseif ($line -match 'City failed|City building stopped|Bot disconnected') { Write-Host ($line -replace '^.*?>> ', '') -ForegroundColor Red }
  if ($max -gt 0 -and $line -match 'value to|generated in') {
    $pct = [math]::Floor($done * 100 / $max)
    $status = "$pct%  -  $done / $max areas"
    if ($start -and $done -gt 0) {
      $el = (Get-Date) - $start
      $left = [TimeSpan]::FromSeconds($el.TotalSeconds / $done * ($max - $done))
      $status += "  -  {0:%h}h {0:mm}m passed, about {1:%h}h {1:mm}m left" -f $el, $left
    }
    Write-Progress -Activity "Building $city" -Status $status -PercentComplete $pct
  }
}

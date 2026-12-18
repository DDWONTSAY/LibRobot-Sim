$ErrorActionPreference = 'Stop'
$target = Join-Path $PSScriptRoot '../vendor/pose/pose.task'
$expected = '59929E1D1EE95287735DDD833B19CF4AC46D29BC7AFDDBBF6753C459690D574A'
$url = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

if (!(Test-Path -LiteralPath $target)) {
    $temp = "$target.$([guid]::NewGuid().ToString('N')).partial"
    try {
        Invoke-WebRequest -Uri $url -OutFile $temp
        if ((Get-FileHash -LiteralPath $temp).Hash -ne $expected) { throw 'Pose model download hash mismatch' }
        [IO.File]::Move($temp, $target)
    } finally {
        if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
    }
}
if ((Get-FileHash -LiteralPath $target).Hash -ne $expected) { throw 'Local pose model hash mismatch' }

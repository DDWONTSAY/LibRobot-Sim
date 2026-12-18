# Run from a clean build. Export an explicit set into a new directory, never a checkout.
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$version='0.34.0'
$exe=Get-Item LibRobot.exe
if ($exe.VersionInfo.FileVersion -ne "$version.0") {throw 'Version mismatch'}
$assembly=[Reflection.Assembly]::Load([IO.File]::ReadAllBytes($exe.FullName))
$names=$assembly.GetManifestResourceNames()
foreach ($name in $names) {
    if ($name -cnotmatch '^(?:Microsoft\.Web\.WebView2\.(?:Core|WinForms)\.dll|WebView2Loader\.dll|site/[\w/-]+(?:\.min)?\.(?:html|css|js|txt|wasm|task))$') {throw "Unexpected resource: $name"}
}
if ($names.Count -ne 98) {throw 'Review the resource inventory before updating the count'}
$base="LibRobot-v$version-win-x64-en-docs"
$out=New-Item -ItemType Directory ".local/$base-$([guid]::NewGuid().ToString('N').Substring(0,8))"
$public=New-Item -ItemType Directory "$out/public"
New-Item -ItemType Directory "$public/samples","$public/licenses" | Out-Null
$guide = Get-Content -LiteralPath 'release/README.md' -Encoding utf8 -Raw
$guide.Replace('](../samples/','](samples/').Replace('](../LICENSE)','](LICENSE)').Replace('](../NOTICE)','](NOTICE)') | Set-Content -LiteralPath "$public/README.md" -Encoding utf8 -NoNewline
foreach ($doc in 'THIRD_PARTY.md','console.png'){
    Copy-Item -LiteralPath "release/$doc" -Destination $public
}
foreach ($sample in 'scene-open.json','scene-closed.json','inspection.csv','mission-bin.json','workcell-rack.json','arc-arm.urdf'){
    Copy-Item -LiteralPath "samples/$sample" -Destination "$public/samples"
}
# Use exactly the notices that are inside the executable.
foreach ($name in $names | Where-Object { $_.EndsWith('.txt') }) {
    $leaf=if ($name -eq 'site/vendor/pose/license.txt') {'MediaPipe-LICENSE.txt'} else {[IO.Path]::GetFileName($name)}
    $stream=$assembly.GetManifestResourceStream($name)
    $file=[IO.File]::OpenWrite("$public/licenses/$leaf")
    try {$stream.CopyTo($file)} finally {$file.Dispose(); $stream.Dispose()}
}
Copy-Item -LiteralPath LICENSE,NOTICE -Destination $public
$payload=New-Item -ItemType Directory "$out/package"
Copy-Item "$public/*" -Recurse -Destination $payload
Copy-Item -LiteralPath $exe.FullName -Destination $payload
$zip="$out/$base.zip"
[IO.Compression.ZipFile]::CreateFromDirectory($payload,$zip)
$check=[IO.Compression.ZipFile]::OpenRead($zip)
try {
    if ($check.Entries.Count -ne 17) {throw 'Package file count mismatch'}
    $check.Entries.FullName | Sort-Object | Set-Content "$out/manifest.txt"
} finally {$check.Dispose()}
$names | Sort-Object | Set-Content "$out/resources.txt"
"$((Get-FileHash $zip).Hash.ToLowerInvariant())  $base.zip" | Set-Content "$out/SHA256SUMS-en-docs.txt" -Encoding ascii
$out.FullName

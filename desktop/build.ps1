$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$version='1.0.2903.40'
$hash='EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74'
New-Item -ItemType Directory -Force .local/wv | Out-Null
if (!(Test-Path .local/webview.zip)) {
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile .local/webview.zip
}
if ((Get-FileHash .local/webview.zip).Hash -ne $hash) {throw 'WebView2 archive hash mismatch'}
tar -xf .local/webview.zip -C .local/wv lib/net462 LICENSE.txt NOTICE.txt runtimes/win-x64/native/WebView2Loader.dll
if ($LASTEXITCODE -ne 0) {throw 'WebView2 extraction failed'}
$flags=@('/nologo','/optimize+','/target:winexe','/platform:x64','/codepage:65001','/win32manifest:desktop/app.manifest','/win32icon:desktop/LibRobot.ico','/out:LibRobot.exe')
foreach($assembly in 'Microsoft.Web.WebView2.WinForms.dll','Microsoft.Web.WebView2.Core.dll'){
    $path=".local/wv/lib/net462/$assembly"
    $flags+="/reference:$path"
    $flags+="/resource:$path,$assembly"
}
$flags+='/resource:.local/wv/runtimes/win-x64/native/WebView2Loader.dll,WebView2Loader.dll'
$flags+='/resource:.local/wv/LICENSE.txt,site/WebView2-LICENSE.txt'
$flags+='/resource:.local/wv/NOTICE.txt,site/WebView2-NOTICE.txt'
$flags+='/resource:vendor/LICENSE,site/Three-LICENSE.txt'
# Compile application assets separately. Preserve vendor bytes and global names shared by classic scripts.
$compiler='.local/esbuild.tgz'
if (!(Test-Path $compiler)) {
    Invoke-WebRequest 'https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.25.12.tgz' -OutFile $compiler
}
if ((Get-FileHash $compiler).Hash -ne 'C77076B48F96323CAE6257BD515E5EA96ECF38AB8F7FA34364D4FC4AE5905B74') {throw 'esbuild archive hash mismatch'}
New-Item -ItemType Directory -Force .local/compiler | Out-Null
tar -xf $compiler -C .local/compiler package/esbuild.exe
if ($LASTEXITCODE -ne 0) {throw 'esbuild extraction failed'}
# Pin local inference binaries and loaders. Keep vendor bytes unchanged on checkout.
& "$PSScriptRoot/fetch-pose.ps1"
$visionHashes=@{
    'vision.js'='EA86A96C1F61C4FF97E4B7BA764CD0A61A78D30CCEBE766DAA0F8F15F79049D1'
    'vision_wasm_internal.js'='4A97E2520BA506C680ECD6BA6ACFB146888AFA0E2746D57F205352BC6EBB82EB'
    'vision_wasm_internal.wasm'='F00EC4731FAA23B3E714D00E88D4D10E2DF5C0A427D3A2B4AE6E3526FDD14EF7'
}
foreach($asset in $visionHashes.Keys){
    if ((Get-FileHash "vendor/pose/$asset").Hash -ne $visionHashes[$asset]) {throw "Pose asset mismatch: $asset"}
}
$site=@('retarget.js','retarget-ui.js','retarget.css','response.js','line.js','line-ui.js','line-stage.js','line.css','vendor/robot-loaders.min.js','robot-model.js','robot-browser.js','robot-browser.css','appearance.css','appearance.js','observe.html','observe.css','observe.js','wrist.js','pose-ui.js','pose-worker.js','vendor/pose/license.txt','vendor/pose/vision.js','vendor/pose/vision_wasm_internal.js','vendor/pose/vision_wasm_internal.wasm','vendor/pose/pose.task','observe-ui.js','teaching.js','teaching-ui.js','teaching.css','index.html','style.css','minimal.css','model.js','gait.js','scene-model.js','world.js','world-view.js','world-ui.js','scene-editor.js','scene-editor.css','handling.js','handling-ui.js','terminal.js','terminal-ui.js','mission.js','mission-ui.js','mission.css','terminal.css','spatial.css','kinematics.js','link-geometry.js','leg.js','head.js','torso.js','upper-arm.js','forearm.js','hand.js','body3d.js','mesh.js','app.js','workcell.html','workcell.css','case-pack.js','workcell.js','workcell3d.js','cell-check.js','cell-check-ui.js','workflow.js','vendor/three.min.js','ie.css','ie.js','analysis-ui.js','layout.css','station-model.js','layout-ui.js','motion.js','motion-ui.js','motion.css','mod.js','parts.js','parts-ui.js','parts.css','domain.js','studio.js','studio.css','sheets.js','paper.js','batch.js','batch-ui.js','batch.css','vendor/exceljs.min.js','vendor/ExcelJS-LICENSE.txt')
$assets=@($site | Where-Object { $_ -match '^[\w-]+\.(js|css)$' })
& .local/compiler/package/esbuild.exe @assets --minify --charset=utf8 --legal-comments=inline --outdir=.local/site --log-level=warning
if ($LASTEXITCODE -ne 0) {throw 'Asset compilation failed'}
foreach ($file in $site) {
    $source=if ($assets -contains $file) {".local/site/$file"} else {$file}
    $flags+="/resource:$source,site/$file"
}
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" @flags .\desktop\LibRobot.cs
if ($LASTEXITCODE -ne 0) {throw 'C# compilation failed'}
Get-FileHash LibRobot.exe

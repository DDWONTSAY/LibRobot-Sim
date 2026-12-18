# Rebuild the optional offline loaders against the same Three.js global as the console.
$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if ((Get-FileHash .local/three.tgz).Hash -ne 'D462F9BB4A53D0A75F5EBBA49EC1C69847F166CD1BD6CBFDD98CE0B5B7988609') {throw 'Expected three-0.160.1.tgz at .local/three.tgz'}
$dir=New-Item -ItemType Directory -Force .local/loaders29
tar -xf .local/three.tgz -C $dir.FullName package/examples/jsm/loaders/GLTFLoader.js package/examples/jsm/loaders/STLLoader.js package/examples/jsm/loaders/OBJLoader.js package/examples/jsm/utils/BufferGeometryUtils.js
if ($LASTEXITCODE) {throw 'Extraction failed'}
'module.exports=THREE;' | Set-Content "$dir/global.js"
$modules=foreach ($loader in 'GLTFLoader','STLLoader','OBJLoader') { "export { $loader } from './package/examples/jsm/loaders/$loader.js';" }
$modules | Set-Content "$dir/index.js"
& .local/compiler/package/esbuild.exe "$dir/index.js" --bundle --minify --alias:three=./.local/loaders29/global.js --global-name=RobotLoaders --outfile=vendor/robot-loaders.min.js '--banner:js=/*! Three.js 0.160.1 loaders | MIT | see vendor/LICENSE */'
if ($LASTEXITCODE) {throw 'Bundling failed'}

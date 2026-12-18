# Contributing · 参与开发

English and Chinese reports are welcome. Search the [feature index](FEATURES.md) first. Include the version, entry point, steps, expected result and actual result. Use a synthetic example from [samples](samples) where possible. Read [SECURITY.md](SECURITY.md) for sensitive reports.

欢迎使用中文或英文。提交前请先查[功能索引](FEATURES.md)，说明版本、入口、复现步骤、预期与实际结果。优先使用合成示例，清除本机路径和现场信息。

## Local checks · 本地检查

Use Node.js 24 for the unit tests. Desktop checks require Windows x64, PowerShell 7 and the prerequisites in the [README](README.md).

```powershell
node --test *.test.js
./desktop/build.ps1
$check = Start-Process -FilePath .\LibRobot.exe -ArgumentList '--self-test' -WindowStyle Hidden -PassThru -Wait
Get-Content .\LibRobot-test.log -Tail 5
if ($check.ExitCode -ne 0) { throw 'Desktop self-test failed' }
./release/package.ps1
```

For UI changes install Microsoft Edge and make Playwright available to Node. Run the affected suites, for example `node robot-browser.test.cjs` and `node line.test.cjs`. The build creates `.local/` for temporary artifacts. Packaging writes a new directory there and performs no upload.

每次修改请聚焦一个问题，补上能复现问题的测试。界面改动请使用 Edge 和 Playwright 运行相关的 `*.test.cjs`，并说明测试过的窗口尺寸。提交前检查差异，排除构建缓存、第三方模型权重、个人视频、客户作业和日志。

Keep each pull request focused. Describe how you tested it, include regression coverage, and document any new dependencies, their origin and license. Use only material you have permission to contribute.

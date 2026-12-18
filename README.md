# LibRobot

[简体中文](README.zh-CN.md) · [User guide](release/README.md) · [Architecture](docs/architecture.md) · [Contributing](CONTRIBUTING.md)

**A desktop simulator for humanoid motion and robot workcells.** Start with a wave. Inspect the joints, plan a pick-and-place task, then see what happens when a bin moves or the next station stops accepting work.

![LibRobot waves, then steers its left wrist around an obstacle at a workcell](docs/demo.gif)

*Recorded in the simulator with built-in data. The second scene steps through a scripted obstacle in slow motion. [Replay the demo](docs/demo.md).*

## First run

Windows x64 · .NET Framework 4.6.2 or later · Microsoft Edge WebView2 Runtime. The interface and command vocabulary are in Simplified Chinese. The [English walkthrough](release/README.md) includes the on-screen labels.

From the source directory, run these commands in PowerShell 7 with Windows tar and the .NET Framework C# compiler installed.

```powershell
./desktop/build.ps1
./LibRobot.exe
```

The first build downloads the WebView2 SDK, esbuild and [Pose Landmarker Lite](vendor/pose/README.md) and checks SHA-256 hashes. The resulting executable includes the simulation and pose inference assets for offline use. If you already have a built package, extract it and launch `LibRobot.exe`.

## Things to try

| Goal | Start here | What to look for |
| --- | --- | --- |
| See a motion | 本体控制 → 挥手 | Compare commanded angles with simulated feedback |
| Inspect another robot | 导入机器人 → [arc-arm.urdf](samples/arc-arm.urdf) | Move four joints in the independent preview |
| Plan a route | 微型世界 → 编辑场景 | Compare [open](samples/scene-open.json) and [blocked](samples/scene-closed.json) layouts |
| Move the target | 工业作业 → 单步 → 移动料箱 | Set X to 515 and Z to 380 mm, apply and resume the task |
| Study a delay | 工业作业 → 产线模拟 → 突发事件模拟 | Trace a failed grasp or a blocked downstream station in the event log |
| Measure a cycle | 现场分析 → 开始分析 | Use the synthetic example without a camera |

Use **导入机器人** for ZIP files containing one URDF and its meshes. Use **工业作业 → 导入作业** for job archives. Imported robots stay in the preview. The built-in humanoid runs the tasks.

## Development

Run `node --test *.test.js` with Node.js 24. See [contributing](CONTRIBUTING.md) for browser tests and desktop checks. [Release notes](CHANGELOG.md) and the [feature index](FEATURES.md) are in Chinese.

LibRobot simulates motion locally. It has no hardware control interface. Sampled collision checks and estimated balance cannot establish real-world safety. Review exported data before sharing it.

Original code is licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) and [third-party components and model provenance](release/THIRD_PARTY.md).

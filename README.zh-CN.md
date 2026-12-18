# LibRobot

[English](README.md) · [使用手册](GUIDE.zh-CN.md) · [功能索引](FEATURES.md) · [架构图](docs/architecture.md) · [参与开发](CONTRIBUTING.md)

**在桌面上模拟人形机器人的动作与作业。** 先让机器人挥手，展开关节反馈，再试着把取料箱挪开，看看它怎样调整手腕、接着完成原来的工序。

![本体挥手与产线左腕绕障实录](docs/demo.gif)

*使用内置数据录制，后半段慢放路径障碍演练。[跟着演示操作](docs/demo.md)*

## 运行

Windows x64 需要 .NET Framework 4.6.2 或更高版本及 Microsoft Edge WebView2 Runtime。拿到桌面包后解压，双击 `LibRobot.exe` 即可。

使用源码时，在项目根目录打开 PowerShell 7。构建需要 Windows tar 和 .NET Framework 自带的 C# 编译器。

```powershell
./desktop/build.ps1
./LibRobot.exe
```

首次构建联网下载 WebView2 SDK、esbuild 和 [Pose Landmarker Lite](vendor/pose/README.md)，并逐项校验 SHA-256。构建后的程序可离线仿真和估计姿态。

## 先试这几个操作

| 想做什么 | 从哪里进入 | 可以观察什么 |
| --- | --- | --- |
| 看本体动作 | 本体控制 → 挥手 | 展开关节反馈，对比目标角和仿真角 |
| 换个机型看看 | 导入机器人 → [四轴机械臂](samples/arc-arm.urdf) | 拖动关节滑块，检查活动范围 |
| 看路线变化 | 微型世界 → 编辑场景 | 分别载入[通路](samples/scene-open.json)和[封路](samples/scene-closed.json)场景，预览去 B 区的路线 |
| 中途改变取料点 | 工业作业 → 单步 → 移动料箱 | P1 改为 X 515、Z 380 毫米，应用后接着取料 |
| 查排队原因 | 工业作业 → 产线模拟 → 突发事件模拟 | 制造一次抓取失败或下游堵塞，回看决策记录 |
| 测量作业周期 | 现场分析 → 开始分析 | 用内置合成画面观察手腕进出区域，无需摄像头 |

**ZIP 从哪里打开？** 一个 URDF 和配套网格放在同一 ZIP 中，保留相对路径，从「导入机器人」打开。作业案例 ZIP 走「工业作业 → 导入作业」。导入的机型可独立预览和试调关节，执行任务时仍使用内置机器人。[更多文件入口](FEATURES.md#文件该从哪里打开)

## 开发与使用边界

使用 Node.js 24 运行 `node --test *.test.js`。[贡献指南](CONTRIBUTING.md)介绍浏览器回归与桌面自测，[版本记录](CHANGELOG.md)列出历次变化。

程序仅做本地仿真，不能控制真机。采样干涉检查和重心估算无法判定真机安全。分享导出文件前请检查其中的画面、轨迹和作业信息。

项目原创代码采用 [Apache-2.0](LICENSE)。另见 [NOTICE](NOTICE) 和[第三方组件及模型来源](release/THIRD_PARTY.md)。

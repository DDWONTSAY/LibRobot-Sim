# Architecture · 架构

`desktop/build.ps1` compiles application scripts and styles, verifies the pose assets and embeds them in the Windows executable. `desktop/LibRobot.cs` serves the embedded files through WebView2. No project server is required.

```mermaid
flowchart TD
    Host["LibRobot.exe · WebView2"] --> Body["index.html · 本体控制"]
    Host --> Cell["workcell.html · 工业作业"]
    Host --> Field["observe.html · 现场分析"]
    Body --> Cmd["terminal.js · 动作指令"]
    Body --> World["world.js + mission.js · 导航与任务"]
    Body --> Preview["robot-browser.js · 独立机型预览"]
    Cmd --> Motion["model.js + body3d.js · 本体与渲染"]
    World --> Motion
    Cell --> Run["workflow.js + workcell.js · 作业执行"]
    Run --> Change["retarget.js · 调整料位"]
    Run --> Line["line.js + response.js · 调度与事件"]
    Cell --> IE["ie.js + studio.js · 工时与作业设计"]
    Field --> Pose["pose-worker.js · 本地姿态估计"]
    Pose --> Wrist["wrist.js · 手腕区域记录"]
```

| Entry point | Responsibility | Boundary |
| --- | --- | --- |
| [Console](../index.html) | Commands, pose feedback, static scenes and missions | Imported URDF joints have separate state |
| [Workcell](../workcell.html) | Task execution, work design and line scenarios | Incident forecasts use simulated time and sampled paths |
| [Observation](../observe.html) | Local video, camera and synthetic demonstrations | Wrist visits require review before interpreting a cycle |

三个页面共用桌面宿主。机型预览有独立状态。产线从工位作业生成演练场景，回放和调度比较在仿真中进行。现场分析使用本机视频或合成数据，区域记录需要人工复核。查看[现场分析说明](../OBSERVE.md)和[作业文件格式](../SOP.md)。

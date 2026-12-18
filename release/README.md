# LibRobot

LibRobot is a Windows simulator for humanoid robots. Give the robot a command, watch it plan a route, and compare the target and simulated angles at each joint. You can also design two-handed tasks and measure work cycles without connecting a robot.

**v0.34.0 · Windows x64 · Release candidate**

This package includes English documentation. The app, commands, and sample data are in Simplified Chinese. The guide pairs each English instruction with the label you’ll see on screen.

![LibRobot showing the 3D humanoid, command input, and action queue](console.png)

Use the moon or sun in the upper right to switch between light and dark themes. Click a part of the idle 3D robot to inspect its joint. Drag to orbit the view.

## Move a bin during an industrial task

Open 工业作业 and press 单步 once in the default task. Select 移动料箱 above the robot. Drag P1 or enter X 515 and Z 380 in millimetres. Select 应用位置 and resume. During playback the same tool pauses the clock and offers 应用并继续 to align the wrist and continue. Press Escape to discard the preview and stay paused.

The new coordinates apply to the current job. The simulator preserves inventory and completed steps. It checks bin footprints and sampled wrist reach. The user supplies the new location. This feature does not track moving objects or simulate continuous collisions.

## Simulate a robot on a production line

Open Industrial work (工业作业) and select Line simulation (产线模拟) beside the batch control. Play or scrub the current two-handed task between an upstream loader and a downstream processor. Each pallet represents one cycle. Try a downstream time of 10 seconds and zero output buffer, then select 重新模拟 to see when the robot has to wait.

Compare a scenario with a pinned baseline (设为基准), export both (导出方案), or load the saved scenario parameters (读取参数) against the active task. Simulation starts from initial stock and pauses the original playback. Confirmations are assumed to pass. Timings are estimates. The line uses the built-in two-arm model. Imported URDF files remain independent previews.

Select 自主调度 to mix the current job (A) with a second example or import a two-handed job JSON file (导入 B 作业). Use 下一次调序 to see which waiting pallet the robot chose and why. The comparison shows how the final delivery of each job changes relative to arrival order (顺序混排). Both jobs share the robot and station, with separate stock and zero changeover time. The rule assumes direct access to each waiting pallet. Saved mixed scenarios include job B without its pictures and use the active job as A when reopened.

### Try an incident

Expand 突发事件模拟 during playback or while paused. Select 料位缺料 for a shortage, 抓取失败 for a failed grasp, 路径障碍 for a temporary obstacle or 下游堵塞 for an eight-second downstream stall. The player jumps to the next applicable action. Select a decision in 决策记录 to revisit it, or 跳至处理结束 to move past the response. When manual help is required, confirm the simulated refill or obstacle removal in the playback bar, then press Play.

These are scripted incidents. The planner checks sampled wrist positions only. The forecast excludes time spent waiting for the operator. Loading a saved scenario recalculates the incidents and requires fresh confirmations. Changing policy or running a new simulation clears the incident list.

## Inspect another robot

Select **Import robot** (导入机器人) on the main console. Try the sliders on the [four-axis example](../samples/arc-arm.urdf), or use **Choose model files** (选择模型文件). The preview pauses the original simulation. Closing it resumes that simulation. Imported joints are independent of the humanoid controller and industrial workcell.

- Select one URDF with its STL or OBJ meshes, or a ZIP containing the same files with relative paths preserved. The preview supports fixed, revolute, continuous and prismatic joints. Expand Xacro first. Mimic joints are unsupported.
- A standalone STL, OBJ or plain uncompressed GLB 2.0 opens as a static shape. Textures, external dependencies, skinning and animation are unsupported. The maximum file size is 32 MB, with a 2 MB limit for URDF and a 64 MB total after extraction.
- In the built-in humanoid's full-body view, use the menu marked 实体 to inspect the skeleton (透视骨架) or an exploded view (分解视图). The display offsets leave the simulated joint positions unchanged.

## Help improve LibRobot

Please include the version, steps, expected result and actual result in bug reports. Use synthetic data and remove private paths.

- **Trying the simulator?** Tell us what you tried, what you expected, and what happened. For bugs, include your LibRobot and Windows versions and the steps to reproduce the problem.
- **Working in robotics or industrial engineering?** Describe a task you want to simulate, a motion that looks unrealistic, or a step missing from the workflow.

Issues are public. Please use fictional examples and leave out personal information, workplace footage, and confidential production data.

## Run the desktop build

1. Check that your PC has .NET Framework 4.6.2 or later and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
2. Compare the ZIP’s SHA-256 with the accompanying checksum file. The executable is unsigned, so Windows may show an unknown publisher warning. Follow your device’s security policy.
3. Extract the ZIP and double-click `LibRobot.exe`.

## Try your first command

1. Select **Front** (正面), then the **?** in the upper right. Choose **Walk three steps and wave** (走三步后挥手). Review the action queue on the right. The robot waits for you to start.
2. Select **Execute** (执行指令). The robot takes three steps and waves its right hand. Left and right refer to the robot’s perspective. Expand **Joint feedback** (关节反馈) to compare target and simulated angles.
3. Open **Mini World** (微型世界) with the default layout. Paste `双手搬运蓝件到 A 区` into the command box to carry the blue part to Zone A with both hands. Set the speed to **12×**, select **Execute**, then **Follow** (跟随) to watch the robot pick up, carry, and place the part.

## Inspect the head

In the 3D console, select **Head and neck** (头颈特写). Use **Front** (正面) or **Rear** (背面) to inspect the lens housing and rear grille. Select **Yaw** (转向), **Pitch** (俯仰) or **Roll** (侧倾) below the model to open that neck axis in joint control. Selecting a reading does not send a motion command. The lenses are visual details only.

## Check a step

Select **Lower-body close-up** (下肢特写) in the 3D console. Choose **Walk** (行走) and **Execute** (执行指令). Watch the knee angles and the four markers on each sole. A filled marker is within 2 mm of the ground. A hollow marker is above that threshold. When all four markers lift, the readout shows the height of the lowest corner in millimetres. The markers indicate proximity to the ground and do not measure force.

Under **Joint control** (节点控制), the arrows cycle through both hips, knees and ankles. Choose **Full body** (全身) to see the complete pose again.

## Inspect the torso

Select **Torso close-up** (躯干特写) in the 3D console. Choose **Rear** (背面) to inspect the back panel. Run `腰部转向 25 度，保持 2 秒，站立` to turn the waist, hold for two seconds and return to standing. Under **Joint control** (节点控制), the arrows cycle through the chest, waist and pelvis.

The 3D body view warns when a sampled upper-arm vertex enters the chest shell. Combined shoulder angles can still produce overlap. This limited visual check does not stop motion or validate whole-body clearance.

## Inspect an arm

In the 3D console, switch **Full body** (全身) to **Right arm** (右臂特写) or **Left arm** (左臂特写). Try **Wave** (挥手) on the right. Drag to orbit and scroll to zoom. The lower left shows elbow flexion in degrees. Under **Joint control** (节点控制), the arrows cycle through the selected shoulder, elbow and wrist. Return to **Full body** to see the balance indicator.

A single closure value moves each hand’s five fingers. The simulation uses a fixed grip target and does not calculate contact forces. The action queue counts completed motion steps. The task planner counts goals after verification or manual approval.

## Plan a sequence of tasks

Open **Mini World** (微型世界) and choose **Task planner** (任务编排) next to the command box. You set the goals and their order. The simulator chooses a hand, plans the route, and checks each result before moving on.

1. From the starting point in the default layout, select **Import list** (导入清单) and open [mission-bin.json](../samples/mission-bin.json).
2. Select **Check plan** (预检任务). Compare the walking distances for the two hands. The left hand takes a slightly shorter route to the bin, even though the right hand starts closer to the pickup position.
3. Select **Start** (开始执行). After pickup, the robot waits for approval. Select **Confirm and continue** (确认并继续) to place the part in the bin and return to the start.
4. To change the destination, open the planner during execution and select **Take over and edit** (接管并编辑). Edit the remaining goals, check the plan again, then select **Resume** (接续执行).

You can export the list (导出清单) for reuse or export the execution record (导出任务记录) for review. Save your work before resetting the scene or changing layouts.

## Compare two routes

In Mini World, return to the starting point (回起点). Export any custom layout you want to keep. Choose **Edit scene** (编辑场景) → **Import JSON** (导入 JSON), open a file from the `samples` folder, and select **Apply layout** (应用布局). Select Zone B to preview the route without moving the robot.

| Sample | What to look for |
| --- | --- |
| [scene-open.json](../samples/scene-open.json) | The bin is out of the way. The robot can go straight to Zone B. |
| [scene-closed.json](../samples/scene-closed.json) | The bins block the aisle. The planner reports that no route is available. Move one bin and try again. |

Applying a layout resets the parts and saves the layout locally when possible. To restore the original scene, select **Restore defaults** (恢复默认布局), then **Apply layout**.

## Explore industrial workflows

- **Chest-level assembly.** Open **Task design** (作业设计) → **Parts and assembly** (零件与装配) → **Chest-level assembly example** (胸前装配示例). The left hand holds the assembly while the right hand picks up and fits a cap. The finished part goes into a queue. Each step lasts one second for playback only.
- **Open a case pack.** Select **Import task** (导入作业) → **Choose local file** (选择本地文件). Pick a ZIP of up to 32 MB. Filter by product and station where available, select a job and check its summary. Save your execution record before choosing **Load** (加载). The app reads JSON files of up to 500 KB each in `plans/` or `<folder>/plans/`.
- **Inspect the timeline.** Use − or + to zoom and 整轮 to fit the entire cycle. Select an action to preview the end of the step. Select it again to return to the current position.

- **Two-handed tasks.** In **Industrial operations** (工业作业), select **Step** (单步) to see how the hands work together. The default task takes 17 MOD. At 0.129 seconds per MOD, that gives a standard time of 2.193 seconds.
- **Inspect the workstation.** Switch from **Station** (工位) to **Full body** (全身), **Left hand** (左手) or **Right hand** (右手). Click the zoom percentage to restore the selected view. Selecting a step shows its end pose with a **Preview** (步末预览) label. Choose **Return to execution position** (返回执行位置) to leave the preview.
- **Check for interference.** Import [the obstructed rack example](../samples/workcell-rack.json) and choose 干涉检查. The standard cycle (整轮计划) should flag five of six steps. Select step 3 to inspect the left forearm and rack. Current pose (当前姿态) includes a manual adjustment or an end-of-step preview. Opening the check pauses playback. Resume manually after closing it. Exported JSON includes the job name, geometry and detected overlaps.
- **Sampling limits.** The check ignores overlaps up to 0.5 mm. It can miss edge crossings and motion between samples. It does not verify self-collision, grip force or hardware safety.
- **Inspection checklist.** Choose **Import task** (导入作业), open [inspection.csv](../samples/inspection.csv), and select **Validate and load** (校验并加载). Checking the part number, inspecting the surface, and recording the result take 10 seconds in total, excluding time spent waiting for confirmation. The checklist provides prompts and timing only.
- **Cycle measurement.** Open **Field analysis** (现场分析), select **Start analysis** (开始分析), and select **Finish** (结束) after about seven seconds. The built-in synthetic example should yield a cycle of about four seconds. No camera is required.

## Limits and local data

LibRobot recognizes a fixed set of Chinese commands. It simulates motion locally and has not been tested on physical robots. It cannot control hardware. The planner uses a known, static layout. Its simplified balance and collision estimates cannot establish whether a real motion is safe. Some views switch to 2D when WebGL is unavailable.

Camera access requires your permission. Pose estimation runs locally. Review zone entries, hand assignments, and occlusions before using a cycle estimate. Wrist tracks alone cannot confirm that a task was completed.

Export records you want to keep before leaving a page. Check task details and trajectory data before sharing exports. The app stores its settings under `%LOCALAPPDATA%\LibRobot`.

## License

Original LibRobot code is licensed under [Apache-2.0](../LICENSE). See [NOTICE](../NOTICE) and the [third-party terms and model provenance](THIRD_PARTY.md). Review model redistribution terms before sharing this build.

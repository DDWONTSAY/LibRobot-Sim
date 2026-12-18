# Replay the demo · 复现演示

![Built-in humanoid waving and routing around an obstacle](demo.gif)

1. Launch LibRobot. Choose **挥手** (Wave) below the humanoid. Expand **关节反馈** (Joint feedback) to inspect the motion.
2. Open **工业作业** (Industrial operations) → **产线模拟** (Line simulation). Leave the default job in place and choose **自主调度** (Automatic dispatch).
3. Expand **突发事件模拟** (Incidents) and choose **路径障碍** (Path obstacle). Switch to the close view. Drag the timeline through 1.5–3.2 seconds and watch the left wrist pass the orange obstacle. The decision log reports the sampled clearance.

从本体控制台下方点击「挥手」，展开关节反馈可查看动作。进入「工业作业 → 产线模拟」，保留默认作业，选择「自主调度」。展开「突发事件模拟」并选择「路径障碍」。切到近景，拖动时间轴回看 1.5 至 3.2 秒之间的左腕轨迹，在决策记录中核对采样净距。

The GIF uses selected frames at a reduced playback speed. Use the simulator clock for timing. 动图有停顿和慢放，计时以仿真时钟为准。

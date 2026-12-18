# MediaPipe Pose Landmarker Lite

MediaPipe Tasks Vision runtime for offline pose estimation, distributed with its [Apache 2.0 license](license.txt). MediaPipe is a Google project. The upstream files below are unmodified. The build script verifies their SHA-256 hashes.

- [MediaPipe Tasks Vision on npm](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304), version 0.10.22-rc.20250304. The [npm archive](https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.22-rc.20250304.tgz) has SHA-256 22394F64B4AD92D1E97A586EA08002D73735A390B726AF40BEAC9BB3B0CC6563. Copied vision_bundle.cjs as vision.js, together with wasm/vision_wasm_internal.js and wasm/vision_wasm_internal.wasm.
- [Pose Landmarker Lite, float16, revision 1](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) is fetched separately as pose.task by [the build helper](../../desktop/fetch-pose.ps1). The source tree excludes the model weights. See [model provenance](../../release/THIRD_PARTY.md).
- [Google AI Edge integration reference](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web). Inference runs in a dedicated local Web Worker on CPU. No CDN or remote inference service is used.

The optional [reference photograph](https://storage.googleapis.com/mediapipe-assets/pose.jpg) used by the development test is not included in the repository or executable.

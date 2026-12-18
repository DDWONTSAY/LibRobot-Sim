# Third-party components

The Windows package includes the following licenses and notices. Each applies to the corresponding component.

| Component | Version | Included files |
| --- | --- | --- |
| [Microsoft WebView2 SDK](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40) | 1.0.2903.40 | [License](licenses/WebView2-LICENSE.txt) · [Notices](licenses/WebView2-NOTICE.txt) |
| [Three.js](https://www.npmjs.com/package/three/v/0.160.1) | 0.160.1 | [MIT](licenses/Three-LICENSE.txt) |
| [ExcelJS](https://www.npmjs.com/package/exceljs/v/4.4.0) | 4.4.0 | [MIT](licenses/ExcelJS-LICENSE.txt) |
| [MediaPipe Tasks Vision](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.22-rc.20250304) | 0.10.22-rc.20250304 | [Apache 2.0](licenses/MediaPipe-LICENSE.txt) |
| [Pose Landmarker Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) | float16, revision 1 | [Model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf) · separate model, embedded during desktop build |

The source archive excludes the model weights. Review the [model documentation](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) and applicable terms before redistributing a build. The project license covers original code only.

The offline GLB, OBJ and STL loaders are bundled from the Three.js examples using the Three.js runtime included here. Google provides MediaPipe and the pose model. The WebView2 Runtime comes with some Windows installations and can also be installed separately.

# LibRobot body models

The body console uses [hand.js](../hand.js) for both wrists. The four fingers and the opposing thumb each have three rigid links. The terminal supplies one closure value per hand, from 0 to 1. Each link inherits the previous hinge transform. Grip targets, balance calculations and task planning still use the existing wrist frame.

## Local review

The following PowerShell commands use the local FreeCAD 26.3 Python environment and Blender 5.3. Adjust the executable paths for other installations. Run from the repository root. Choose a fresh output directory for each review you want to keep.

```powershell
$out = ".local/hand"
node --test hand.test.js
node modeling/export-hand.cjs $out
& "E:/freecad/bin/python.exe" modeling/hand_cad.py $out
& "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --disable-autoexec --offline-mode --threads 4 --python-exit-code 1 --python modeling/hand_studio.py -- $out
```

- `open.step` shows the right hand open. `grasp.step` shows the left hand closed. Both use millimetres and put the wrist at the origin. Inspect either compound in FreeCAD or SOLIDWORKS.
- `LibRobot-hands.blend` contains both poses with a transform per link, a 58 mm reference sphere, lights and an orthographic camera. The camera view is saved as `hand.png`. The sphere is separate from the hands and omitted from STEP.
- The script exports the same sizes, pivot positions and quaternions used at runtime. The CAD pass rounds the boxes with fillets and checks each STEP file after reading it back. The runtime uses lighter meshes. Blender converts millimetres to metres and rotates the pose roots to point +Y up along Blender's +Z.

The grip centre is 125 mm below the wrist. The tests sample closure against a sphere and check thumb vertices against the upright stem and rim during two right-hand transfers. These checks cover selected poses and paths. They do not certify continuous clearance, force closure or manufacturing tolerances. The solids overlap at decorative surfaces and hinges. Use them for visual design and motion review only.

## Elbow to fingertips

For the longer assembly set `$out = ".local/forearm"` and use `node modeling/export-hand.cjs $out --forearm` in place of the hand export. Run the same FreeCAD and Blender steps with that directory. The two STEP files now use the elbow as their origin. The wrist sits at (0, -278, 0) mm with zero wrist rotation. Outputs include `LibRobot-forearms.blend` and `forearm.png`. Both modes write the same intermediate filenames, so use separate directories.

The elbow hinge and tapered sleeve form one rigid link per side. [link-geometry.js](../link-geometry.js) builds the runtime mesh and keeps the primitive descriptions for export. Run `node --test hand.test.js forearm.test.js` to check the grip and verify wrist registration across the joint ranges. The joint sweep checks alignment, mass and balance. The arm tests below address elbow clearance separately.

## Shoulder to fingertips

Use a fresh directory and run `node modeling/export-hand.cjs .local/arm --arm`. Pass `.local/arm` to both Python scripts above. The origin is the shoulder centre. The chest socket stays fixed while the upper arm rotates. The open right arm bends 18° and the grasping left arm bends 110°. Both wrists are neutral. The grip sphere follows the palm transform, including elbow rotation. Each STEP compound contains 154 solids. Blender writes `LibRobot-arms.blend` and `arm.png`.

Run `node --test upper-arm.test.js forearm.test.js hand.test.js`. The elbow check projects each primitive onto the normal of the plane bisecting the bend. It uses sharp corners to bound rounded boxes and excludes the coaxial hinge assembly. The two shell bounds stay at least 3.78 mm apart at 1° samples from 0° through 145°. This check covers upper-arm versus forearm shells only. Torso, wrist, fingers, joint internals and held objects require separate checks. The rig still uses 302 mm from shoulder to elbow and 278 mm from elbow to wrist.

The console and Mini World share these meshes. The industrial workcell fits the same link geometry to its own controller. The 2D fallback uses a separate renderer.

## Torso and shoulder clearance

Run `node modeling/export-torso.cjs .local/torso` in the repository root. Use the same Python commands above with `.local/torso` as the output directory. The neutral and turned configurations are saved as `neutral.step` and `turn.step`, each with 99 solids. The second pose uses 24° of waist yaw, 9° of forward flexion, −6° of waist roll and 8° of chest roll. Blender writes `LibRobot-torsos.blend` and `torso.png`. The fixed sockets belong to the chest. Their centres are 233 mm from the centreline on each side. The reference origin is the pelvis. The lumbar and chest frames rise by 128 and 275 mm respectively.

`node --test torso.test.js` compares simulated states to a bare rig and looks for separating planes between each upper-arm mesh and the chest mesh plus the fixed collars. The spindle inside the shoulder ball is excluded. The test covers 2° increments of individual shoulder axes and waist yaw, selected wave poses and samples during pickup and handoff on both sides. A positive projected gap bounds the mesh clearance for those poses only.

The 3D body console checks upper-arm vertices against the elliptical chest bands. A combined 90° abduction and 150° forward raise demonstrates the warning. This diagnostic has no influence on commands, task acceptance or joint limits. It can miss edge crossings and does not check trim, the socket, other links or the environment. The diagnostic is separate from the sampled mesh separation test and from the simulator's balance calculation.

## Legs and sole contact

Run `node modeling/export-legs.cjs .local/legs` and set `$out = ".local/legs"` for the FreeCAD and Blender commands above. Each pose contains the pelvis and both legs. FreeCAD checks 210 solids per file in `stand.step` and `squat.step`. Blender writes `LibRobot-legs.blend` and `leg.png`. The pelvis is the root of each pose. Each foot inherits the shin and thigh transforms on its side.

The hip-to-knee and knee-to-ankle lengths are 392 and 387 mm. The 138 × 270 mm sole sits 92 mm below the ankle, extending 95 mm toward the heel and 175 mm toward the toe. The four square-edged pads use the same corners as the support calculation. The 3D console draws a filled dot for each corner within 2 mm of the ground. This geometric threshold gives no information about contact forces.

Run `node --test leg.test.js`. At 1° samples from 0° through 125° the tapered thigh and shin shells have at least 4.64 mm of projected separation. This bound excludes the knee hinge and kneecap. In 666 sampled poses the boot mesh minimum agrees with the lowest sole corner. Samples cover walking with either lead foot, squatting, hip flexion, outward hip abduction with pelvic tilt, and combined ankle pitch and roll. The projected gap from pelvis to thigh sleeve stays above 12.27 mm in these samples, excluding the hip bearing and connecting shaft. Other joint pairs, combined extremes, and collisions between the two legs remain unchecked.

## Head and industrial station

From the project root run `node modeling/export-head.cjs .local/head`. Use the two Python commands from **Local review** with `$out = ".local/head"`. The neck pivot is the origin. The head centre is 137 mm above it along local Y. Each STEP compound (`front.step`, `rear.step`) contains 71 solids. Blender writes `LibRobot-heads.blend` and `head.png`. The second pose has 30° yaw and 9° pitch and is viewed from behind.

Run `node --test head.test.js` to verify the head pivot, industrial link registration and tool fingers. The console and Mini World share one rig. The industrial workcell and its layout editor fit the shared geometry to their existing Motion frames. The upper and lower arm meshes scale along their local Y axes. Wrist and finger control remain independent of the console grasp. The radial tool uses the shared finger segments with a 69 mm wrist-to-workpiece offset.

The station test compares 264 poses across two layouts, with and without manual offsets. A separate test samples both hands at 41 points in automatic closure. It clips triangle edges at the nominal 90 mm cylinder's upper rim and checks each finger against a radial tangent plane. Minimum projected clearance was 0.359 mm. The check covers the cylindrical sidewall of the standard sample only. Custom part profiles, manual finger offsets, fixtures and contact forces need separate validation.

The console audit below also tests 1,377 combinations of neck yaw (−80° to 80°), pitch (−35° to 45°) and roll (−40° to 40°), at 10° intervals. These static samples are reported separately as `neckSweep`. The audit does not simulate the industrial station.

## Offline self-contact audit

Run from the project root with Node.js and a separate Python environment. The commands below use the local Python 3.11 environment with MuJoCo 4.1.0 and NumPy 2.4.6. These packages are development tools only. Choose a new JSON path to keep previous reports.

```powershell
node --test contact.test.js
& .local/model-tools/venv/Scripts/python.exe -I -X utf8 modeling/audit.py .local/audit/run.json
```

[replay.cjs](replay.cjs) builds the console robot with a stub renderer. It checks that every batched link still matches the primitive vertex sequence. Each primitive becomes a separate convex mesh, including the head, neck and finger segments. The controller runs both in-place and workshop commands from the default state in 25 ms increments. Each sample includes the actual joint transforms, finger closure and foot corners. The script checks joint limits and requires every command to finish.

[audit.py](audit.py) replays these transforms in metres with +Y up. It evaluates positions and contacts without stepping dynamics. In v0.25.0 MuJoCo uses 654 robot shapes on 51 groups plus a horizontal plane. Free-joint inertias are placeholders. Eight sole sites must match the controller within 0.00001 mm. The report contains the commands, exclusions, per-case frame counts and largest penetration per pair above 0.1 mm. Witnesses include the timestamp in seconds, pose, primitive names and world contact point in metres. The script fails if a normal case triggers, a positive control misses its expected contact, or the replay is incomplete. The three deliberate contacts in the controls are expected even in a passing report.

The same replay on v0.24.0 and v0.24.1 produced the following results. Each row groups one or more default commands. The patch changes the transfer angles, shortening each handoff by two samples.

| Commands | v0.24.0 peak penetration | v0.24.1 samples | v0.24.1 hits above threshold |
| --- | --- | ---: | ---: |
| Walk, squat, wave | None detected | 1,161 | 0 |
| Hand off in both directions | 11.32 mm between thumbs | 7,484 | 0 |
| Take the carrier to the floor and back | 13.00 mm between elbow and knee covers | 12,967 | 0 |
| Deliver to the floor with either hand | 13.00 mm between elbow and knee covers | 15,795 | 0 |
| Deliver to the tote with either hand | None detected | 17,865 | 0 |

The audit omits pairs within one rigid group, most adjacent links that share joint hardware, and pairs within the same hand. See the exact exclusions in the JSON. It does not test the workpiece, carrier or surroundings other than the ground. Separate grip and navigation tests still apply. Contacts between frames can be missed. This audit does not validate friction, forces, stability under load or hardware safety.

## Industrial workcell sampling

The industrial view and [cell-check.js](../cell-check.js) build the same Three.js stage. The checker needs no WebGL context. It evaluates 41 points per hand, including the endpoints, plus samples immediately before and after the midpoint stock transfer. The checker merges coincident times and keeps the largest observed overlap per labelled pair per step. The JSON report uses millimetres in station coordinates (+X robot left, +Y up, +Z toward the operator). The field `t` is a fraction of the step and `stepSeconds` is elapsed time within it.

The checker tests upper arm, forearm, palm and digit vertices against the tabletop, bins, trays, zone bases and lips, optional equipment and visible parts. Horizontal rollers use enclosing boxes. A vertex result gives the distance of the deepest sampled vertex to the nearest target boundary. Carried layers are checked against equipment and other parts using upright boxes, cylinders and annuli. Overlap results give an estimated span and the centre of the bounding-box intersection. Queued stock at the pickup point represents subsequent units. Overlaps of 0.5 mm or less are ignored.

The industrial gripper follows a commanded transfer. The simulation does not compute force closure or prove a grip on narrow parts. Edge crossings, enclosed geometry and events between samples may be missed. This check omits robot self-contact, stationary pairs, table legs and support rails. It is separate from the MuJoCo ground and self-contact audit above.

Run `node --test cell-check.test.js` to replay the standard cycles and two rack placements. With [the supplied rack](../samples/workcell-rack.json) at Z = 368 mm, the left arm intersects the rack during transfer. Moving it to Z = 440 mm also brings a post into the carried part's path. Both placements pass static layout checks.

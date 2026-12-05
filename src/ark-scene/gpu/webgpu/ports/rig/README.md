# The animal material in TSL (port `rig:animal`, lane RIG-FIX)

`animal-material.ts` calls `gpuPort("rig:animal", material, options)` at the end of `animalMaterial`. In the WebGPU
build `animal.ts` sets the node material's `positionNode` (with `normalLocal`), `colorNode` and `setupOutput`. The WebGL
build is untouched (nothing is registered there).

## What a draw reads, and where it comes from

WebGPU allows 8 vertex buffers per draw, and r170 gives each attribute its own buffer. The WebGL draw of a rigged animal
uses 11 or 12. So the per-instance lists are read from a texture instead (`instance-data.ts`). The geometry and every
writer in the scene stay as they are.

| What | WebGL | WebGPU port |
|---|---|---|
| position, normal, uv | vertex attributes | vertex attributes (3 buffers) |
| arkJoints (u8×4), arkWeights (f32×4) | vertex attributes | vertex attributes (2 buffers; rigs only) |
| arkShellLayer (fur shells) | vertex attribute | vertex attribute (1 buffer; shells only) |
| instance matrix | 4 attribute slots | r170's InstanceNode: a uniform array up to the backend's block (WebGPU 1000, WebGL2 256), else 1 buffer (PERF's `instance-lists.ts`) |
| arkInstance (phase, dim, rest, sleep packed) | instanced attribute | instance texture, slot 0 |
| arkLook (yaw, pitch, weight, L2 body / chew) | instanced attribute | instance texture, slot 1 |
| arkCoat (wet, dust + antler/swell codes; vec2) | instanced attribute | instance texture, slot 2 (xy) |
| arkVary (hue, saturation, brightness, pattern) | instanced attribute | instance texture, slot 3 |
| arkRigA (row, next row, t, rig weight) | instanced attribute | instance texture, slot 4 |
| arkRigB (row, next row, t, share left) | instanced attribute | instance texture, slot 5 |

At most 7 vertex buffers: 3 + 2 (rig) + 1 (shells) + 1 (a matrix list past the uniform block).

### The instance texture

- RGBA32F, `INSTANCE_TEXTURE_WIDTH` = 3072 texels a row (`instance-layout.ts`, three-free).
- Instance `i`'s slot `s` is texel `i * 6 + s`, row-major. Six slots never split across a row.
- Kept per geometry (a mesh's lists live on its geometry, so a fur-shell mesh on the same geometry shares it).
- Before each draw (`onObjectUpdate`), each list whose `version` (or identity) changed is copied in, and the texture is
  re-uploaded. That is one copy of the moved lists a frame: 96 bytes per instance at most.
- Read: `instanceLists()(name)` gives the vec4 node (vertex stage). Use `varying(...)` to take it to the fragment
  stage. A coat or look port reads `arkCoat` as `instanceLists()("arkCoat").xy`.
- A list the geometry lacks reads as zero.

## Parity

The harness is `~/AnimalDex-work/rigfix/webgpu/harness` (`node build.mjs anim && node shoot.mjs anim <prefix> [query]`,
`python3 diff.py`). It draws a rigged tube, a chain of 4 bones with blended and 3-bone weights, on 12 instances. The
instances cover two clips with a blend, rig weights 0, 0.5 and 1, a dim, a lift, a Power look and the variation, in
linear and DQ skin. The same code runs through stock three (WebGL) and through three-shim with the port (WebGPU and its
WebGL2 backend).

| Run | Mean | Max |
|---|---|---|
| WebGPU vs WebGL, no MSAA | 0.002/255 | 5 |
| WebGL2 backend vs WebGL, no MSAA | 0.001/255 | 1 |
| WebGPU vs WebGL, MSAA (silhouette resolve only) | 0.09/255 | — |

## Not yet ported (by stage)

- Near level: IDLE (the procedural idle, the L2 body waves, droop, the look on non-rigs, tail habit, sleep curl and
  breath), the look chain's bone turn (`arkLookMask`), the live pose texture (a negative row), JAW_VERTEX (chew, rasp,
  trunk curl).
- Every level: DEFENCE_VERTEX/FRAGMENT (A6), SHAKE_VERTEX (A7).
- Shadows: the posed depth comes from `positionNode` (r170 takes the caster's own in the shadow pass; PERF's core
  553879d71 runs `onBeforeShadow` as WebGL does, so `castPosedShadow`'s count-0 cull works unchanged). The near fade's
  eye is the core's `viewEye` (the view camera, held through the shadow passes), as WebGL's `ARK_SHADOW_EYE`. Still to
  check on the posed shadow pictures (A3), and the planar shadow (A4: stencil, blend and a twin mesh) to port.
- The port runs once a material (`userData.arkRigNodes` set): animalMaterial ports itself, and a second call would wrap
  its own nodes.
- Model maps: in r170 a node material's `clone()` drops `map`, `color` and `roughness` (NodeMaterial.copy skips the stock
  fields), and GLTFLoader clones every material: in the node build the animals load white. Core (three-shim), told PERF.
- Lane LOOK's: LOOK_* (a kind with a look draws LOOK_FINISH's rim; the plain rim is drawn here only without one),
  sex coat and feather, pet coat, reflection. Their colour terms compose on this `colorNode` (they multiply or mix after
  it). Their rest-pose vertex edits (antler fold, swell) must come before the skin: ask RIG-FIX for the hook.

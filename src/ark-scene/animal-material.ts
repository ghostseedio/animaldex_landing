/**
 * The animals' material: the skin, lit like the rest of the world, drawn
 * instanced. Each instance carries `arkInstance` = (phase, dim, rest): rest
 * is 1 asleep (still, the head lowered, breathing slow).
 *
 * Asleep (`sleep.ts`, docs/ark/sleep.md), `arkInstance.w` carries its sleep,
 * packed (`packSleep`: no new attribute, a rig's fur shells already use every
 * slot a GPU has): eyes shut 0–1, the spine's curl in radians each half (+
 * toward its left), a tail flick 0–1, its breaths a second (`arkSleep` once
 * unpacked). The eyes shut (`animal-look-shader`),
 * and near the camera the body curls round, the chest rises and falls at its
 * species' pace and the tail flicks when it stirs. A rig gets the same breath
 * and curl on its skinned pose.
 *
 * The near level moves on its own: the call's idle motion
 * (`talking-model-renderer.ts`: breathing, the slow sway and look round, and
 * the body's own motion from `behaviour` — swim, flap, pulse, sway, a tail
 * that wags now and then) ported to run per instance, each on its own phase
 * so a herd never moves in step. It fades out between 18 and 25 m from the
 * camera, and the far level has none, so only animals near the camera move.
 *
 * Heads turn to look (`reactive.ts`, `head-look.ts`): each near instance
 * carries `arkLook` = (yaw, pitch, weight), and the head and neck turn about
 * the neck by it. A rigged animal with a look chain (`rig-player.ts`
 * `RigLookChain`, the rig contract's section 5) turns its neck and head
 * bones: a rotation in the rest pose about each bone's joint, under the
 * clip (`M_neck · R_neck`, `M_head · R_neck · R_head`), so a grazing head
 * turns sideways at the ground; within the chain's own limits, split by its
 * neck share. The others turn the front of the body about the neck, as the
 * sleeping droop does. The limits per body plan are applied before
 * (`head-look.ts`).
 *
 * "Dim" greys an animal toward the haze ("My animals" shows the viewer's
 * own in full colour and the rest dimmed). A negative dim lifts it instead:
 * the chosen animal under the sea (ARK-CONTACT, the owner's Cunner at night).
 */

import {Color, CustomBlending, DoubleSide, InstancedMesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, NotEqualStencilFunc, ReplaceStencilOp, RGBADepthPacking, SrcColorFactor, Vector2, Vector3, Vector4, ZeroFactor, type Camera, type Mesh, type OrthographicCamera, type Texture} from "three";
import {ARK_PLANAR, planarAttribute, planarDrawn} from "@/ark-scene/planar-shadows";
import type {RigLookChain} from "@/ark-scene/rig-player";
import {LIVE_DECLARATIONS, LIVE_FETCH} from "@/ark-scene/locomotion/pose-texture";
import {motionUniforms, type TalkingBehaviour} from "@/lib/talking-models/behaviour";
import {SKY} from "@/ark-scene/palettes";
import {ARK_RIM, ARK_SUN} from "@/ark-scene/glsl";
import {lookCacheKey, lookDefines, lookUniforms, registerLookMaterial, type SpeciesLook} from "@/ark-scene/animal-look";
import {FEATHER_LIGHT, SEX_COAT_FRAGMENT, type SexCoatUniforms} from "@/ark-scene/sex-coat";
import {ANTLER_FOLD, LOOK_ALBEDO, LOOK_FINISH, LOOK_FRAGMENT_DECLARATIONS, LOOK_LIGHT, LOOK_NORMAL, LOOK_ROUGHNESS, LOOK_VERTEX, LOOK_VERTEX_DECLARATIONS, SHELL_VERTEX} from "@/ark-scene/animal-look-shader";
import {coatShader, type PetCoatUniforms} from "@/ark-scene/pet-coat";
import {paintShader, type PetPaintUniforms} from "@/ark-scene/pet-paint";
import {varyShader} from "@/ark-scene/ark-variation";
import {L2_BODY_NONE, type L2BodyUniforms} from "@/ark-scene/locomotion/swim";
// 3.3 batch (A): defence moves (a ball, a shell, a swollen body, a shed tail, a wing flash).
import {DEFENCE_FRAGMENT, DEFENCE_FRAGMENT_DECLARATIONS, DEFENCE_VERTEX, DEFENCE_VERTEX_DECLARATIONS} from "@/ark-scene/defence-moves";
import {tailHabitUniform, type TailHabit} from "@/ark-scene/tail-habit";
// p3 (reflect): the reflection's draw of the same mesh (`water-reflect-render.ts`).
import {REFLECT_FRAGMENT, REFLECT_FRAGMENT_DECLARATIONS, REFLECT_VERTEX, REFLECT_VERTEX_DECLARATIONS, type ReflectUniforms} from "@/ark-scene/water-reflect-shader";
// p3 (shake): shaking off the water (the body from head to tail; a duck's wings).
import {SHAKE_VERTEX} from "@/ark-scene/water-shake";
import {holdTransform} from "@/ark-scene/held-transform";
import {gpuNodes, gpuPort} from "@/ark-scene/gpu/ports";

/** One clock for every animal, in seconds. */
export const ARK_CLOCK = {value: 0};

/**
 * `motionBody` from talking-model-renderer.ts, with the clock, gain and tail angle per instance.
 *
 * Motion pass lane L2 (`locomotion/swim.ts`, `locomotion/legless.ts`, `locomotion/l2-scene.ts`): a species with a swim
 * style or a legless mode (`motionPower` > 0) bends by its own envelope h + (1 - h) s^p (an eel's whole body, a tuna's
 * tail only, a whale's flukes up and down), with a sidewinder's lifting wave and a worm's stretch; a ray's fin waves
 * front to back (stingrays) or flaps (mantas). Its beat comes from the per-instance body channel (`arkLook.w` ≥ 1:
 * the phase by the distance it moved, so the tail beat follows its speed and a snake never slips), else the clock.
 */
const MOTION_BODY = `
{
    vec3 mp = transformed;
    float bodyRun = max(motionStill - motionRear, 0.001);
    float along = clamp((motionStill - mp.z) / bodyRun, 0.0, 1.0);
    float beat = motionClock * motionOmega;
    float bodyGain = 1.0;
    if (arkLook.w >= 1.0) {
        float whole = floor(arkLook.w);
        beat = (arkLook.w - whole) * 6.28318;
        bodyGain = (whole - 1.0) / 254.0;
    }
    float height = clamp((mp.y - motionBottom) / max(motionTop - motionBottom, 0.001), 0.0, 1.0);
    if (motionPower > 0.0 && motionFin > 2.5) {
        // Soft bodies (locomotion/swim.ts softBody, its reference): 3 a jelly's bell, 4 an octopus's arms, 5 a squid's
        // fins and mantle jet. motionHead is the shape (the bell's share of the height, the arms' root along the length).
        float amp = motionTip * motionGain * bodyGain;
        float j = motionHead;
        float H = max(motionTop - motionBottom, 0.001);
        float Lz = max(2.0 * (motionMidZ - motionRear), 0.001);
        float ym = 0.5 * (motionTop + motionBottom);
        if (motionFin > 5.5) {
            // 6 a seahorse's dorsal fin (swim.ts softBody "dorsal"): the thin plane behind the trunk's back edge (j of the
            // length), its rays swinging side to side, a ripple up the fin; held (the channel's gain 0) the fin rests and
            // the tail draws in its curl.
            float zf = (mp.z - motionRear) / Lz;
            float spanD = max(motionSpan, 0.001);
            float band = smoothstep(0.30, 0.36, height) * (1.0 - smoothstep(0.63, 0.69, height));
            float fin = band * smoothstep(0.0, 0.03, j - zf) * (1.0 - smoothstep(0.04, 0.1, abs(mp.x) / spanD));
            mp.x += amp * max(j - zf, 0.0) * Lz * fin * sin(2.0 * beat - height * motionWavesL2 * 6.28318);
            float held = 1.0 - clamp(bodyGain / 0.15, 0.0, 1.0);
            if (held > 0.0 && height < 0.3) {
                float pivotY = motionBottom + 0.3 * H;
                float pivotZ = motionRear + j * Lz;
                float th = 0.45 * held * ((0.3 - height) / 0.3);
                float dy = mp.y - pivotY;
                float dz = mp.z - pivotZ;
                mp.y = pivotY + dy * cos(th) - dz * sin(th);
                mp.z = pivotZ + dy * sin(th) + dz * cos(th);
            }
        } else if (motionFin < 3.5) {
            float hb = 1.0 - j;
            float u = beat / 6.28318;
            float fu = fract(u);
            float c = fu < 0.3 ? smoothstep(0.0, 0.3, fu) : 1.0 - smoothstep(0.3, 1.0, fu);
            float bell = smoothstep(hb - 0.04, hb + 0.04, height);
            float rim = 1.0 - clamp((height - hb) / max(j, 0.01), 0.0, 1.0);
            float rz = mp.z - motionMidZ;
            float k = amp * c * bell * (0.35 + 0.65 * rim);
            float dist = clamp((hb - height) / max(hb, 0.01), 0.0, 1.0);
            float fl = fract(u - dist * motionWavesL2 * 0.5);
            float cl = fl < 0.3 ? smoothstep(0.0, 0.3, fl) : 1.0 - smoothstep(0.3, 1.0, fl);
            float k2 = amp * cl * (1.0 - bell) * (1.0 - dist) * 0.8;
            float ang = atan(rz, mp.x);
            float sway = amp * 0.12 * H * pow(dist, 1.5);
            float run = dist * motionWavesL2 * 6.28318;
            mp.x = mp.x * (1.0 - k - k2) + sway * sin(beat - run + ang * 2.0);
            rz = rz * (1.0 - k - k2) + 0.7 * sway * cos(beat + 1.1 - run + ang * 2.0);
            mp.y = motionTop - (motionTop - mp.y) * (1.0 + 0.5 * amp * c * bell) - j * H * 0.5 * amp * cl * (1.0 - bell) * (1.0 - 0.5 * dist);
            mp.z = motionMidZ + rz;
        } else {
            float zj = motionRear + j * Lz;
            if (motionFin < 4.5) {
                float fw = max(mp.z - zj, 0.0);
                float d = length(vec2(mp.x, fw)) / Lz;
                float w = smoothstep(0.08, 0.45, d) * smoothstep(zj - 0.06 * Lz, zj + 0.02 * Lz, mp.z);
                float ph = beat - d * motionWavesL2 * 6.28318 + atan(mp.x, fw + 0.001) * 2.0;
                mp.y += amp * Lz * pow(w, 1.5) * sin(ph);
                float th = amp * 1.5 * w * sin(ph + 1.3);
                float dx = mp.x;
                float dz = mp.z - zj;
                mp.x = dx * cos(th) - dz * sin(th);
                mp.z = zj + dx * sin(th) + dz * cos(th);
                float q = clamp((zj - mp.z) / max(zj - motionRear, 0.001), 0.0, 1.0);
                float breath = 1.0 + 0.25 * amp * q * sin(beat);
                mp.x *= breath;
                mp.y = ym + (mp.y - ym) * breath;
            } else {
                float span = max(motionSpan, 0.001);
                float fin = smoothstep(0.35, 0.9, abs(mp.x) / span) * (1.0 - smoothstep(zj - 0.05 * Lz, zj, mp.z));
                mp.y += amp * span * 1.2 * pow(fin, 1.5) * sin(2.0 * beat - (zj - mp.z) / Lz * motionWavesL2 * 6.28318);
                float fj = fract(beat / 6.28318);
                float cj = fj < 0.3 ? smoothstep(0.0, 0.3, fj) : 1.0 - smoothstep(0.3, 1.0, fj);
                float mantle = (1.0 - smoothstep(zj - 0.15 * Lz, zj, mp.z)) * (1.0 - fin);
                float jet = 0.8 * amp * cj * mantle;
                float arms = smoothstep(zj, zj + 0.25 * Lz, mp.z);
                mp.x *= 1.0 - jet - 0.3 * amp * cj * arms;
                mp.y = ym + (mp.y - ym) * (1.0 - jet);
                mp.y += amp * 0.3 * Lz * arms * arms * sin(beat - (mp.z - zj) / Lz * 4.0);
                mp.x += amp * 0.2 * Lz * arms * arms * sin(beat + 1.0 - (mp.z - zj) / Lz * 3.0);
            }
        }
    } else if (motionPower > 0.0 && motionKind > 0.5 && motionKind < 1.5) {
        float env = motionHead + (1.0 - motionHead) * pow(along, motionPower);
        float wave = beat - along * motionWavesL2 * 6.28318;
        float size = motionGain * bodyGain;
        float bend = motionTip * size * env * sin(wave);
        if (motionAxisL2 < 0.5) { mp.x += bend; } else { mp.y += bend; }
        // Sidewinding: the lifting wave a quarter beat ahead of the sideways one (only the sections on the sand stay down).
        if (motionLift > 0.0) mp.y += motionLift * size * max(sin(wave + 1.5708), 0.0);
        // Peristalsis: each part stretches and squeezes as the wave passes (thinner where it is longer).
        if (motionStretch > 0.0) {
            float strain = motionStretch * size * sin(wave);
            mp.z -= motionStretch * size * cos(wave) * bodyRun / (6.28318 * max(motionWavesL2, 0.1));
            mp.xy *= 1.0 - 0.5 * strain;
        }
    } else if (motionPower > 0.0 && motionKind > 1.5 && motionKind < 2.5) {
        float reach = clamp((abs(mp.x) - motionSpan * 0.2) / max(motionSpan * 0.8, 0.001), 0.0, 1.0);
        float flaps = motionFin > 1.5 ? 1.0 : 0.0;
        float lag = flaps * reach * 0.6;
        mp.y += motionTip * motionGain * bodyGain * motionSpan * pow(reach, mix(2.0, 1.5, flaps)) * sin(beat - along * motionWavesL2 * 6.28318 - lag);
    } else if (motionKind > 0.5 && motionKind < 1.5) {
        float bend = motionAmp * motionGain * along * along * sin(beat - along * motionWaves * 6.28318);
        if (motionAxis < 0.5) { mp.x += bend; } else { mp.y += bend; }
    } else if (motionKind > 1.5 && motionKind < 2.5) {
        float reach = clamp((abs(mp.x) - motionSpan * 0.2) / max(motionSpan * 0.8, 0.001), 0.0, 1.0);
        mp.y += motionAmp * motionGain * motionSpan * reach * reach * sin(beat - reach * motionWaves * 6.28318);
    } else if (motionKind > 2.5 && motionKind < 3.5) {
        float squeeze = 1.0 + motionAmp * motionGain * sin(beat) * (0.3 + 0.7 * height);
        mp.x *= squeeze;
        mp.z = motionMidZ + (mp.z - motionMidZ) * squeeze;
        mp.y += motionAmp * motionGain * 0.25 * (1.0 - height) * sin(beat - 1.2) * (motionTop - motionBottom);
    } else if (motionKind > 3.5) {
        mp.x += motionAmp * motionGain * height * height * sin(beat + mp.z * 4.0);
        mp.z += motionAmp * motionGain * 0.5 * height * height * cos(beat * 0.7 + mp.x * 3.0);
    }
    if (tailLength > 0.0 && mp.z < tailBaseZ) {
        float into = clamp((tailBaseZ - mp.z) / tailLength, 0.0, 1.0);
        float swing = tailAngle * into;
        float dx = mp.x - tailBaseX;
        float dz = mp.z - tailBaseZ;
        float c = cos(swing);
        float s = sin(swing);
        mp.x = tailBaseX + dx * c - dz * s;
        mp.z = tailBaseZ + dx * s + dz * c;
    }
    transformed = mp;
}
`;

const MOTION_DECLARATIONS = `
// (x, y, z): the head look's yaw, pitch and weight; w: lane L2's body channel (0 none, >= 1 a wave's phase and gain).
attribute vec4 arkLook;
// The sleep packed in arkInstance.w (sleep.ts packSleep): four 6-bit fields; every divisor a power of two, so exact.
vec4 arkSleepOf(float packed) {
    // (0: an instance never written, or a mesh drawn without its sleep: awake.)
    if (packed < 0.5) return vec4(0.0);
    float p = floor(packed + 0.5);
    float eyes = floor(p / 262144.0);
    p -= eyes * 262144.0;
    float curl = floor(p / 4096.0);
    p -= curl * 4096.0;
    float flick = floor(p / 64.0);
    float breath = p - flick * 64.0;
    return vec4(eyes / 63.0, (curl - 31.0) / 25.0, flick / 63.0, breath / 50.0);
}
uniform float arkClock;
uniform float arkDroop;
// EATING gap C (chew.ts): the model's jaw: (pivot y, pivot z, mouth line y, the jaw's front z), (mouth x, half width,
// soft band, on).
uniform vec4 arkJaw;
uniform vec4 arkJawX;
// EATING gap H (trunk-feed.ts): an elephant's trunk: (root y, axis z, straight length, bend radius), (cut z, length, on, 0).
uniform vec4 arkTrunk;
uniform vec4 arkTrunkX;
uniform float motionKind;
uniform float motionAxis;
uniform float motionAmp;
uniform float motionOmega;
uniform float motionWaves;
uniform float motionStill;
uniform float motionRear;
uniform float motionSpan;
uniform float motionBottom;
uniform float motionTop;
uniform float motionMidZ;
uniform float tailBaseX;
uniform float tailBaseZ;
uniform float tailLength;
// PETS-RIG stage 6: for a bird whose head span is its own still_z (fallbackHeadSpan), the height the look and the sleep
// droop start above (x from, y to: its head sits over its body, so z alone took in the breast and the feet) and the
// look's pivot along the body (z: in its neck, not behind it). x far below the model: no change (everything else).
uniform vec3 arkHeadFloor;
// 3.3 batch (B): a bird's own tail habit (tail-habit.ts): (pump, cock, fan, rate), and the tail base's height.
uniform vec4 arkTailHabit;
uniform float arkTailBaseY;
// p2 (contact): 1 a tail that wags side to side (a mammal's, a lizard's), 0 a bird's (its feathers move as one: tailWagOf).
uniform float arkTailWag;
uniform float motionHead;
uniform float motionPower;
uniform float motionTip;
uniform float motionLift;
uniform float motionStretch;
uniform float motionFin;
uniform float motionWavesL2;
uniform float motionAxisL2;
`;

/**
 * A rigged animal (`rig-player.ts`): per vertex four bones of the rig's
 * bone texture (a row per frame, three texels per bone: the 3×4 rows), per
 * instance the clip now (A: its frame's row, the next row, how far between,
 * and the rig's weight against the rest pose) and the clip it is leaving
 * (B: the same three, and how much of it is left). At weight 0 the mesh is
 * in its rest pose, which is the near model's: the swap never pops. (A rig
 * bound in another stance carries the near model's as a row: `restRow`.)
 */
const RIG_DECLARATIONS = `
uniform highp sampler2D arkBones;
${LIVE_DECLARATIONS}
attribute vec4 arkJoints;
attribute vec4 arkWeights;
attribute vec4 arkRigA;
attribute vec4 arkRigB;
// BIG-CATS: the row of the near model's own stance in a rig bound in another (-1: its bind is the near model's).
uniform float arkRigRest;
// The look chain: the neck's and the head's texture index (-1: none), their joints in the rest pose, and the
// limits (yaw, pitch up, pitch down; radians) with the neck's share of the turn.
uniform vec2 arkLookBones;
uniform ivec2 arkLookMask;
uniform vec3 arkLookNeckPivot;
uniform vec3 arkLookHeadPivot;
uniform vec4 arkLookLimits;
mat4 arkLookNeck = mat4(1.0);
mat4 arkLookHead = mat4(1.0);
bool arkLooking = false;
/** T(pivot) · Ry(yaw) · Rx(pitch) · T(-pivot): yaw toward the animal's left (+x), pitch down (+). */
mat4 arkTurn(vec3 pivot, float yaw, float pitch) {
    float cy = cos(yaw);
    float sy = sin(yaw);
    float cp = cos(pitch);
    float sp = sin(pitch);
    mat3 r = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy) * mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp);
    return mat4(vec4(r[0], 0.0), vec4(r[1], 0.0), vec4(r[2], 0.0), vec4(pivot - r * pivot, 1.0));
}
mat4 arkBone(float row, float bone) {
    int x = int(bone + 0.5) * 3;
    int y = max(int(row + 0.5), 0);
    vec4 r0 = texelFetch(arkBones, ivec2(x, y), 0);
    vec4 r1 = texelFetch(arkBones, ivec2(x + 1, y), 0);
    vec4 r2 = texelFetch(arkBones, ivec2(x + 2, y), 0);
    // The locomotion layer's live pose (a negative row: locomotion/pose-texture.ts).
${LIVE_FETCH}    return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
}
mat4 arkBoneAt(vec3 at, float bone) {
    mat4 m = arkBone(at.x, bone) * (1.0 - at.z) + arkBone(at.y, bone) * at.z;
    if (arkLooking) {
        // The head's subtree (jaw, ears, eyes) and the neck's (a second neck bone) turn with them (ARK-ANIM).
        int bit = int(bone + 0.5);
        if (bit < 31) {
            if (((arkLookMask.y >> bit) & 1) == 1) return m * arkLookHead;
            if (((arkLookMask.x >> bit) & 1) == 1) return m * arkLookNeck;
        }
    }
    return m;
}
#ifdef ARK_DQ
// Lane BAKEOFF (the skin pass): a rig skinned with dual quaternions (its rig.json "skin": "dq"). The four bones' turns
// and moves are blended as dual quaternions, not as matrices: a joint that bends deep or twists keeps its volume (no
// pinched knee, no candy-wrapper), from the same bone texture. Each bone's matrix becomes a unit quaternion and a dual
// part, each flipped onto the first bone's hemisphere, blended, normalised and made a matrix again (so the normal, the
// look turn and the clip blends below are unchanged).
vec4 arkQuat(mat3 m) {
    float t = m[0][0] + m[1][1] + m[2][2];
    vec4 q;
    if (t > 0.0) {
        float s = sqrt(t + 1.0) * 2.0;
        q = vec4((m[1][2] - m[2][1]) / s, (m[2][0] - m[0][2]) / s, (m[0][1] - m[1][0]) / s, 0.25 * s);
    } else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) {
        float s = sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2.0;
        q = vec4(0.25 * s, (m[1][0] + m[0][1]) / s, (m[2][0] + m[0][2]) / s, (m[1][2] - m[2][1]) / s);
    } else if (m[1][1] > m[2][2]) {
        float s = sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2.0;
        q = vec4((m[1][0] + m[0][1]) / s, 0.25 * s, (m[2][1] + m[1][2]) / s, (m[2][0] - m[0][2]) / s);
    } else {
        float s = sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2.0;
        q = vec4((m[2][0] + m[0][2]) / s, (m[2][1] + m[1][2]) / s, 0.25 * s, (m[0][1] - m[1][0]) / s);
    }
    return normalize(q);
}
void arkDqAdd(mat4 m, float w, vec4 pivot, inout vec4 real, inout vec4 dual) {
    if (w <= 0.0) return;
    vec4 q = arkQuat(mat3(m));
    if (dot(q, pivot) < 0.0) q = -q;
    vec3 t = m[3].xyz;
    // the dual part: (t, 0) * q / 2
    vec4 d = 0.5 * vec4(q.w * t + cross(t, q.xyz), -dot(t, q.xyz));
    real += q * w;
    dual += d * w;
}
mat4 arkSkinAt(vec3 at) {
    mat4 m0 = arkBoneAt(at, arkJoints.x);
    vec4 pivot = arkQuat(mat3(m0));
    vec4 real = vec4(0.0);
    vec4 dual = vec4(0.0);
    arkDqAdd(m0, arkWeights.x, pivot, real, dual);
    if (arkWeights.y > 0.0) arkDqAdd(arkBoneAt(at, arkJoints.y), arkWeights.y, pivot, real, dual);
    if (arkWeights.z > 0.0) arkDqAdd(arkBoneAt(at, arkJoints.z), arkWeights.z, pivot, real, dual);
    if (arkWeights.w > 0.0) arkDqAdd(arkBoneAt(at, arkJoints.w), arkWeights.w, pivot, real, dual);
    float n = length(real);
    if (n < 1e-6) return m0;
    real /= n;
    dual /= n;
    vec3 v = real.xyz;
    float w = real.w;
    vec3 t = 2.0 * (w * dual.xyz - dual.w * v + cross(v, dual.xyz));
    float x2 = v.x * v.x, y2 = v.y * v.y, z2 = v.z * v.z;
    float xy = v.x * v.y, xz = v.x * v.z, yz = v.y * v.z, wx = w * v.x, wy = w * v.y, wz = w * v.z;
    return mat4(1.0 - 2.0 * (y2 + z2), 2.0 * (xy + wz), 2.0 * (xz - wy), 0.0,
        2.0 * (xy - wz), 1.0 - 2.0 * (x2 + z2), 2.0 * (yz + wx), 0.0,
        2.0 * (xz + wy), 2.0 * (yz - wx), 1.0 - 2.0 * (x2 + y2), 0.0,
        t, 1.0);
}
#else
mat4 arkSkinAt(vec3 at) {
    return arkBoneAt(at, arkJoints.x) * arkWeights.x + arkBoneAt(at, arkJoints.y) * arkWeights.y
        + arkBoneAt(at, arkJoints.z) * arkWeights.z + arkBoneAt(at, arkJoints.w) * arkWeights.w;
}
#endif
`;

/**
 * EATING gap C (`chew.ts`, owner 12-05): the jaw chews, on the model's mesh before its skin. A chew rides in
 * `arkLook.w` packed negative, w = -(1 + style + gain * 0.99) (lane L2's swimmers and crawlers use w >= 1). The lower
 * jaw (ahead of the jaw joint, below the line from the joint to the mouth's corner, within the jaw's width: `chew.ts`
 * jawUniform) turns down about the joint and swings across by its style: grind (ruminants: wide side to side, a small drop), ellipse (horses: across and down), gnaw (rodents and
 * lagomorphs: fast, up and down), shear (carnivores and the rest: up and down), cud (a ruminant's grind, slower), rasp
 * (gastropods: the mouth pushed out and drawn back). Rates as `CHEW_HZ`.
 */
const JAW_VERTEX = `
if (arkLook.w <= -1.0 && arkJawX.w > 0.5) {
    float chewK = -arkLook.w - 1.0;
    float chewStyle = floor(chewK);
    float chewGain = clamp((chewK - chewStyle) / 0.99, 0.0, 1.0);
    float chewHz = chewStyle < 0.5 ? 1.3 : chewStyle < 1.5 ? 1.15 : chewStyle < 2.5 ? 2.6 : chewStyle < 3.5 ? 2.0 : chewStyle < 4.5 ? 1.0 : 0.33;
    float chewOpen = chewStyle < 0.5 ? 0.065 : chewStyle < 1.5 ? 0.08 : chewStyle < 2.5 ? 0.09 : chewStyle < 3.5 ? 0.13 : 0.065;
    float chewAcross = chewStyle < 0.5 ? 0.28 : chewStyle < 1.5 ? 0.2 : chewStyle < 2.5 ? 0.05 : chewStyle < 3.5 ? 0.0 : 0.28;
    float chewPhase = arkClock * 6.28318 * chewHz + arkInstance.x * 53.0;
    float jawLen = max(arkJaw.w - arkJaw.y, 0.02);
    float jawAlong = (transformed.z - arkJaw.y) / jawLen;
    float jawTop = mix(arkJaw.x, arkJaw.z, clamp(jawAlong, 0.0, 1.0));
    float jawBand = arkJawX.z;
    float jawIn = smoothstep(-jawBand, jawBand, transformed.z - arkJaw.y) * (1.0 - smoothstep(arkJaw.w, arkJaw.w + jawBand, transformed.z))
        * (1.0 - smoothstep(jawTop - jawBand * 0.5, jawTop + jawBand * 0.5, transformed.y))
        * smoothstep(arkJaw.z - 3.0 * max(arkJaw.x - arkJaw.z, jawBand) - jawBand, arkJaw.z - 3.0 * max(arkJaw.x - arkJaw.z, jawBand), transformed.y)
        * (1.0 - smoothstep(arkJawX.y, arkJawX.y * 1.4, abs(transformed.x - arkJawX.x)));
    if (chewStyle > 6.5) {
        // (Lane C34-TALES, talk-face.ts: talking. The jaw (or the beak's lower half) held open by the gain, the voice's
        // own envelope, no rhythm of its own and no swing across; set only by the development films' face hook.)
        // (Round 2, the mouth read: the lower jaw's top edge (its lip) carries the opening to the fragment, where the skin
        // stretched across the gap is drawn as a mouth's dark red, not the fur's own colour (a black-chinned badger's open
        // jaw did not read). Only here, on the talk path; every other style leaves vArkMouth at 0.)
        // (Round 3, the owner's coordinator: a real bear's or dog's mouth is a dusky pink-grey, darker toward the back,
        // seen only with the gape open: the weight waits for a real gape, and vArkMouthBack (0 at the tip, 1 at the joint)
        // darkens it toward the throat.)
        vArkMouth = smoothstep(0.3, 0.75, chewGain) * jawIn * (1.0 - smoothstep(0.0, jawBand * 1.5, jawTop - transformed.y));
        vArkMouthBack = 1.0 - clamp(jawAlong, 0.0, 1.0);
        if (jawIn > 0.001) {
            float drop = chewGain * jawIn * 0.45;
            float dy = transformed.y - arkJaw.x;
            float dz = transformed.z - arkJaw.y;
            float cd = cos(drop);
            float sd = sin(drop);
            transformed.y = arkJaw.x + dy * cd - dz * sd;
            transformed.z = arkJaw.y + dy * sd + dz * cd;
        }
    } else if (chewStyle > 5.5) {
        // (EATING gap H, trunk-feed.ts trunkBend: an elephant's trunk, below its root and in front of its forelegs, hangs
        // straight to its bend, turns round it by pi * the gain, and runs on straight: curled fully, its tip at its mouth.)
        if (arkTrunkX.z > 0.5 && transformed.y < arkTrunk.x && transformed.z > arkTrunkX.x && arkTrunk.x - transformed.y > arkTrunk.z) {
            float trTh = 3.14159265 * chewGain;
            float trR = max(arkTrunk.w, 1e-4);
            float trDz = transformed.z - arkTrunk.y;
            float trArc = trR * trTh;
            float trSb = arkTrunk.x - transformed.y - arkTrunk.z;
            float trPh = trSb <= trArc ? trSb / trR : trTh;
            float trCy = arkTrunk.x - arkTrunk.z - trR * sin(trPh);
            float trCz = arkTrunk.y - trR * (1.0 - cos(trPh));
            if (trSb > trArc) {
                trCy -= (trSb - trArc) * cos(trTh);
                trCz -= (trSb - trArc) * sin(trTh);
            }
            transformed.y = trCy - trDz * sin(trPh);
            transformed.z = trCz + trDz * cos(trPh);
        }
    } else if (chewStyle > 4.5) {
        // (rasp: a snail's or a slug's radula: round the mouth (a ball of arkJawX.y about it), the head's underside pushed
        // out forward and down and drawn back, quick out, slow back.)
        float raspIn = 1.0 - smoothstep(arkJawX.y * 0.4, arkJawX.y, distance(transformed, vec3(arkJawX.x, arkJaw.z, arkJaw.y)));
        float raspU = fract(chewPhase / 6.28318);
        float rasp = chewGain * raspIn * arkJawX.y * 0.2 * (raspU < 0.3 ? smoothstep(0.0, 0.3, raspU) : 1.0 - smoothstep(0.3, 1.0, raspU));
        transformed.z += rasp;
        transformed.y -= rasp * 0.5;
    } else if (jawIn > 0.001) {
        float drop = chewGain * jawIn * chewOpen * (0.5 - 0.5 * cos(chewPhase));
        float dy = transformed.y - arkJaw.x;
        float dz = transformed.z - arkJaw.y;
        float cd = cos(drop);
        float sd = sin(drop);
        transformed.y = arkJaw.x + dy * cd - dz * sd;
        transformed.z = arkJaw.y + dy * sd + dz * cd;
        transformed.x += chewGain * jawIn * chewAcross * arkJawX.y * sin(chewPhase) * clamp(jawAlong, 0.0, 1.0);
    }
}
`;

/** The skin matrix this frame (before the normals), then applied to the position. */
const RIG_SKIN = `
// The head look on the chain's bones (the reactive layer's arkLook: + yaw to its left, + pitch up), clamped to the
// chain's limits; the neck takes its share, the head the rest and rides on the neck's turn.
if (arkLook.z > 0.001 && arkLookBones.y >= 0.0) {
    float lookYaw = clamp(arkLook.x, -arkLookLimits.x, arkLookLimits.x) * arkLook.z;
    float lookPitch = clamp(-arkLook.y, -arkLookLimits.y, arkLookLimits.z) * arkLook.z;
    float neckShare = arkLookBones.x >= 0.0 ? arkLookLimits.w : 0.0;
    arkLookNeck = arkTurn(arkLookNeckPivot, lookYaw * neckShare, lookPitch * neckShare);
    arkLookHead = arkLookNeck * arkTurn(arkLookHeadPivot, lookYaw * (1.0 - neckShare), lookPitch * (1.0 - neckShare));
    arkLooking = true;
}
mat4 arkSkin = arkSkinAt(arkRigA.xyz);
if (arkRigB.w > 0.001) arkSkin = arkSkin * (1.0 - arkRigB.w) + arkSkinAt(arkRigB.xyz) * arkRigB.w;
// The rig's weight blends from the near model's stance: the bind, or the rig's own row of it (arkRigRest).
mat4 arkRest = mat4(1.0);
if (arkRigRest >= 0.0 && arkRigA.w < 0.999) {
    arkRest = arkBone(arkRigRest, arkJoints.x) * arkWeights.x + arkBone(arkRigRest, arkJoints.y) * arkWeights.y
        + arkBone(arkRigRest, arkJoints.z) * arkWeights.z + arkBone(arkRigRest, arkJoints.w) * arkWeights.w;
}
arkSkin = arkRest * (1.0 - arkRigA.w) + arkSkin * arkRigA.w;
objectNormal = normalize(mat3(arkSkin) * objectNormal);
`;

const IDLE = `
#ifdef ARK_RIG
transformed = (arkSkin * vec4(transformed, 1.0)).xyz;
#endif
#ifdef ARK_MOTION
{
    vec3 arkOrigin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float motionGain = 1.0 - smoothstep(18.0, 25.0, distance(arkOrigin, cameraPosition));
#ifdef ARK_RIG
    // The rig's own idle takes over from the procedural one as it fades in.
    motionGain *= 1.0 - arkRigA.w;
#endif
    // Asleep (the hour and the species' activity): still, the head down, breathing slow.
    // (SEE-IT: a rest of 2 is a dead body: none of the living motion below, no breath, no tail, no sway.)
    float arkDead = step(1.5, arkInstance.z);
    motionGain *= 1.0 - arkDead;
    float arkRest = min(arkInstance.z, 1.0);
    float arkDroopRest = arkRest * (1.0 - arkDead);
#ifdef ARK_RIG
    // (A rig's own lying and sleeping clips carry its head: the droop on top bent a horse's muzzle and a bird's beak
    // down like rubber. ARK-ANIM, the owner on batch 13.)
    arkDroopRest *= 1.0 - arkRigA.w;
#endif
    if (arkDroopRest > 0.001 && arkDroop > 0.0) {
        float headFrom = motionStill - (motionStill - motionRear) * 0.14;
        float into = smoothstep(headFrom, motionStill + 0.04, transformed.z) * smoothstep(arkHeadFloor.x, arkHeadFloor.y, transformed.y);
        float droop = arkDroop * arkDroopRest * into;
        float py = mix(motionBottom, motionTop, 0.7);
        float dy = transformed.y - py;
        float dz = transformed.z - headFrom;
        float cd = cos(droop);
        float sd = sin(droop);
        transformed.y = py + dy * cd - dz * sd;
        transformed.z = headFrom + dy * sd + dz * cd;
    }
    // Looking (the reactive layer): the head and neck turn about the neck, within the plan's limits.
    if (arkLook.z > 0.001) {
        float run = max(motionStill - motionRear, 0.001);
        float neckFrom = motionStill - run * 0.3;
        float mask = smoothstep(neckFrom, motionStill - run * 0.12, transformed.z) * smoothstep(arkHeadFloor.x, arkHeadFloor.y, transformed.y);
        vec3 pivot = vec3(0.0, mix(motionBottom, motionTop, 0.62), arkHeadFloor.x > -1000.0 ? arkHeadFloor.z : neckFrom);
#ifdef ARK_RIG
        // A rig with a look chain turns its bones (RIG_SKIN), as far as the rig is in: this takes the rest.
        // (-2: a rig with no look at all, a low-chained sitting one: no turn of the front of the body either.)
        if (arkLookBones.y >= 0.0 || arkLookBones.y < -1.5) mask *= 1.0 - arkRigA.w;
#endif
        float lookYaw = arkLook.x * arkLook.z * mask;
        float lookPitch = arkLook.y * arkLook.z * mask;
        vec3 q = transformed - pivot;
        float cp = cos(lookPitch);
        float sp = sin(lookPitch);
        q.yz = vec2(q.y * cp + q.z * sp, -q.y * sp + q.z * cp);
        float cy = cos(lookYaw);
        float sy = sin(lookYaw);
        q.xz = vec2(q.x * cy + q.z * sy, -q.x * sy + q.z * cy);
        transformed = pivot + q;
    }
    // 3.3 batch (B): a bird's own tail habit (tail-habit.ts): a wagtail's pump, a wren's cocked tail, a swamphen's flick,
    // a fan. The model's marked tail turns up and down about its base (after the skin: a rigged bird's too), awake only.
    if (arkTailHabit.w > 0.0 && tailLength > 0.0 && transformed.z < tailBaseZ) {
        float habitGain = (1.0 - smoothstep(18.0, 25.0, distance(arkOrigin, cameraPosition))) * (1.0 - arkRest);
        float habitClock = arkClock + arkInstance.x * 61.0;
        float habitBeat = habitClock * arkTailHabit.w;
        float habitPump = arkTailHabit.x >= 0.0 ? arkTailHabit.x * sin(habitBeat) : -arkTailHabit.x * pow(max(sin(habitBeat), 0.0), 8.0);
        float habitInto = clamp((tailBaseZ - transformed.z) / tailLength, 0.0, 1.0);
        float habitSide = 1.0 - smoothstep(0.5, 0.9, abs(transformed.x - tailBaseX) / tailLength);
        float habitTurn = habitGain * (arkTailHabit.y + habitPump) * smoothstep(0.0, 0.3, habitInto) * habitSide;
        float hy = transformed.y - arkTailBaseY;
        float hz = transformed.z - tailBaseZ;
        float hc = cos(habitTurn);
        float hs = sin(habitTurn);
        transformed.y = arkTailBaseY + hy * hc - hz * hs;
        transformed.z = tailBaseZ + hy * hs + hz * hc;
        // (The fan opens and closes on a slow beat of its own.)
        float habitFan = habitGain * arkTailHabit.z * (0.5 + 0.5 * sin(habitClock * 1.1));
        transformed.x = tailBaseX + (transformed.x - tailBaseX) * (1.0 + habitFan * habitInto * habitSide);
    }
    if (motionGain > 0.0) {
        float awake = motionGain * (1.0 - 0.9 * arkRest);
        float motionClock = arkClock + arkInstance.x * 61.0;
        // A tail wags now and then, not all the time; asleep it flicks once as the animal stirs (sleep.ts sleepStir).
        float tailAngle = awake * 0.28 * sin(motionClock * 2.6) * smoothstep(0.4, 0.8, sin(motionClock * 0.23 + arkInstance.x * 9.0));
        tailAngle += motionGain * arkSleep.z * 0.5 * sin(motionClock * 8.0);
        tailAngle *= arkTailWag;
        {
            float motionGain = awake;
            ${MOTION_BODY}
        }
        // Breathing (slower and deeper asleep: the sleep breath below when it has one), and the call's slow sway and look round (its root motion).
        float breathe = 1.0 + motionGain * mix(0.012 * sin(motionClock * 1.7), arkSleep.w > 0.0 ? 0.0 : 0.018 * sin(motionClock * 0.9), arkRest);
        transformed.y = motionBottom + (transformed.y - motionBottom) * breathe;
        float yaw = 0.07 * awake * sin(motionClock * 0.29);
        float pitch = 0.02 * awake * sin(motionClock * 0.61);
        float cy = cos(yaw);
        float sy = sin(yaw);
        transformed.xz = vec2(cy * transformed.x + sy * transformed.z, -sy * transformed.x + cy * transformed.z);
        float cp = cos(pitch);
        float sp = sin(pitch);
        transformed.yz = vec2(cp * transformed.y - sp * transformed.z, sp * transformed.y + cp * transformed.z);
    }
    // Asleep (sleep.ts): near the camera only, on a rig too. The chest rises and falls at its species' pace (on the
    // shared clock), and a curled sleeper's spine bends round toward its side, the head and tail coming together.
    float arkSleepNear = 1.0 - smoothstep(18.0, 25.0, distance(arkOrigin, cameraPosition));
    if (arkSleepNear > 0.0 && (arkSleep.w > 0.0 || abs(arkSleep.y) > 0.001)) {
        float run = max(motionStill - motionRear, 0.001);
        float mid = (motionStill + motionRear) * 0.5;
        if (arkSleep.w > 0.0) {
            float inhale = 0.5 + 0.5 * sin(arkClock * 6.28318 * arkSleep.w + arkInstance.x * 37.0);
            float along = (transformed.z - mid) / (run * 0.5);
            float chest = exp(-along * along * 2.2) * arkRest * arkSleepNear;
            float centre = mix(motionBottom, motionTop, 0.45);
            transformed.y = centre + (transformed.y - centre) * (1.0 + 0.045 * inhale * chest);
            transformed.x *= 1.0 + 0.03 * inhale * chest;
        }
        float phi = arkSleep.y * arkSleepNear;
        if (abs(phi) > 0.001) {
            float bendR = run * 0.5 / phi;
            float th = (transformed.z - mid) / bendR;
            float r = bendR - transformed.x;
            transformed.x = bendR - r * cos(th);
            transformed.z = mid + r * sin(th);
        }
    }
}
#endif
`;

const DROOPING_PLANS = new Set(["mammal", "bird", "reptile", "frog", "turtle"]);
/** How far the material lowers the head asleep (radians at rest 1), by the model's plan: a sleep posture's head allows for it. */
export const ARK_DROOP = 0.32;
export function droopOf(plan: string | null | undefined): number {
    return DROOPING_PLANS.has(plan ?? "") ? ARK_DROOP : 0;
}

/**
 * p2 (contact; the owner, 2026-11-16: "the tails on birds are floppy"): whether the model's marked tail wags side to
 * side. The idle wag swings the tail about its base by an angle growing along it, so the tail bends: right for a dog's
 * or a lizard's, but a bird's tail is stiff feathers on a short stump, and on a macaw or a peacock that bend read as a
 * rubber tail flopping about. A bird (the MODEL's plan, `ark.json`) keeps its tail straight: it moves only as its kind
 * is known to move it (`tail-habit.ts`, a rigid hinge) and with its body.
 */
export function tailWagOf(plan: string | null | undefined): number {
    return plan === "bird" ? 0 : 1;
}

export type AnimalMaterialOptions = {
    map: Texture | null;
    behaviour: TalkingBehaviour | null;
    /** The model's lowest and highest y, for a model with no behaviour extent. */
    minY: number;
    maxY: number;
    animated: boolean;
    /** A rigged mesh: its bone texture (`rig-player.ts`). */
    rig?: Texture | null;
    /** Lane BAKEOFF: a rig skinned with dual quaternions (its rig.json `"skin": "dq"`; the shader's ARK_DQ). */
    dq?: boolean;
    /** A rigged mesh's live pose texture (the locomotion layer, `locomotion/pose-texture.ts`): rows the CPU poses. */
    pose?: Texture | null;
    /**
     * A rigged mesh's look chain (`rig-player.ts`): its neck and head bones, their rest joints and limits; null without
     * a head bone. (Named apart from `look`, the animal-look pass's surface.)
     */
    lookChain?: RigLookChain | null;
    /** A rigged mesh with no look at all (`RigModel.lookOff`): the shader's turn stays off for it too. */
    lookOff?: boolean;
    /**
     * BIG-CATS: the bone-texture row of the near model's own stance, on a rig bound in another (`rig-clips.ts`
     * NEAR_STANCE_CLIP): the rig's weight blends from it. Null or absent: the rig's bind is the near model's.
     */
    restRow?: number | null;
    /** The animal-look pass (`animal-look.ts`): the species' surface and eyes; null draws it as before. */
    look?: SpeciesLook | null;
    /** Which level this draws: the far level keeps the pass's cheapest form. */
    level?: "near" | "far";
    /** A fur-shell pass of the near (or rigged) mesh (`fur-shells.ts`), and how far its outer layer stands off (model units). */
    shell?: boolean;
    shellLength?: number;
    /** Lane L2's wave for this species (`locomotion/l2-scene.ts` l2BodyUniforms); absent: the talking model's own motion. */
    bodyMotion?: L2BodyUniforms | null;
    /** 3.3 batch (B): the species' tail habit (`tail-habit.ts`), for a model with its tail marked; absent: none. */
    tailHabit?: TailHabit | null;
    /**
     * p3 (reflect): this draws the reflection in still water (`water-reflect-render.ts`): mirrored about each instance's
     * own water plane, slid onto it, tinted and faded. Its uniforms are shared with the mesh's depth pass.
     */
    reflect?: ReflectUniforms | null;
    /** Lane COATS: a coat kind's coat uniforms (`pet-coat.ts` petCoatUniforms); absent: no coats (every other kind). */
    petCoat?: PetCoatUniforms | null;
    /** Lane PET-LOOK: a cat or dog body's paint (`pet-paint.ts` petPaintUniforms); absent: never painted. */
    petPaint?: PetPaintUniforms | null;
    /** Lane BAKEOFF: the kind's female map (`sex-coat.ts` sexCoatUniforms); absent: one map for both sexes. */
    sexCoat?: SexCoatUniforms | null;
    /** Lane BAKEOFF: the kind's feather strip (`sex-coat.ts` featherUniform: top, sheen, light through, back); absent: none. */
    feather?: Vector4 | null;
};

const POWER_LOOKS = new WeakMap<object, {value: Vector4}>();

/**
 * The head's span along the body (z) the shader's look and sleep droop use when the model has no body motion and no
 * tail (`motionUniforms` null): from the body's rear to `still` (where the head and neck begin to turn as one).
 * PETS-RIG stage 6 (the owner, 2026-11-30: "great white pelican's beak is bending"): this used the box's height (y)
 * for both, so on a long-billed bird the look's ramp (from 0.3 to 0.12 of the body back from `still`) and the droop's
 * fell across the middle of the bill and bent it whenever the rig was not fully in (beyond the rig distance, over the
 * rig caps, during a rig's fade). A bird's own `still_z` (its model file's, as `motionUniforms` reads it) and its z
 * extent put the ramps behind the head, so the bill turns and droops whole. Other plans keep the old values.
 */
export function fallbackHeadSpan(behaviour: TalkingBehaviour | null | undefined, minY: number, maxY: number): {still: number; rear: number; floor: [number, number, number]} {
    const still = behaviour?.still_z;
    if (!behaviour?.motion && !behaviour?.tail && behaviour?.plan === "bird" && typeof still === "number" && Number.isFinite(still)) {
        const rear = behaviour.extent?.min?.[2];
        // The neck rises from the body's top: the turn and droop fade in from 50% to 60% of the height (below a downturned bill's tip); the look turns
        // the neck about its own line (still_z), so its base twists instead of shearing sideways.
        const floor: [number, number, number] = [minY + (maxY - minY) * 0.5, minY + (maxY - minY) * 0.6, still];
        return {still, rear: typeof rear === "number" && Number.isFinite(rear) && rear < still ? rear : -0.5, floor};
    }
    return {still: maxY, rear: minY, floor: [-1e4, -1e4 + 1, 0]};
}

export function animalMaterial(options: AnimalMaterialOptions): MeshStandardMaterial {
    const material = new MeshStandardMaterial({map: options.map, roughness: 0.78, metalness: 0, envMapIntensity: 0.9});
    const span = fallbackHeadSpan(options.behaviour, options.minY, options.maxY);
    const motion = motionUniforms(options.behaviour) ?? {
        motionKind: 0,
        motionAxis: 0,
        motionAmp: 0,
        motionOmega: 1,
        motionWaves: 0,
        motionStill: span.still,
        motionRear: span.rear,
        motionSpan: 0.3,
        motionBottom: options.minY,
        motionTop: options.maxY,
        motionMidZ: 0,
        tailBaseX: 0,
        tailBaseZ: 0,
        tailLength: 0
    };
    const uniforms: Record<string, {value: unknown}> = {
        arkClock: ARK_CLOCK,
        arkDimTint: {value: new Color(SKY.horizon)},
        arkRim: ARK_RIM,
        // How far the head goes down asleep: animals with a head and neck to lower.
        arkDroop: {value: droopOf(options.behaviour?.plan)},
        arkHeadFloor: {value: new Vector3(...span.floor)},
        // 3.3 batch (B): the tail habit and the height of the tail's base (the model's own `tail.base`).
        arkTailHabit: {value: new Vector4(...tailHabitUniform(options.behaviour?.tail ? options.tailHabit : null))},
        arkTailBaseY: {value: options.behaviour?.tail?.base?.[1] ?? 0},
        arkTailWag: {value: tailWagOf(options.behaviour?.plan)},
        // EATING gap C: the jaw (off until the scene sets it from the model's mouth, `chew.ts` jawUniform).
        arkJaw: {value: new Vector4(0, 0, 0, 0)},
        arkJawX: {value: new Vector4(0, 0, 0, 0)},
        // EATING gap H: an elephant's trunk (off until the scene sets it, `trunk-feed.ts` trunkUniform).
        arkTrunk: {value: new Vector4(0, 0, 0, 0)},
        arkTrunkX: {value: new Vector4(0, 0, 0, 0)},
        ...Object.fromEntries(Object.entries(motion).map(([key, value]) => [key, {value}])),
        ...Object.fromEntries(Object.entries(options.bodyMotion ?? L2_BODY_NONE).map(([key, value]) => [key, {value}])),
        // 3.3 batch (A): the model's own box for its defence move (z from and to, y from and to; half its width).
        arkDefBox: {value: new Vector4(options.behaviour?.extent?.min?.[2] ?? -0.5, options.behaviour?.extent?.max?.[2] ?? 0.5, options.behaviour?.extent?.min?.[1] ?? options.minY, options.behaviour?.extent?.max?.[1] ?? options.maxY)},
        arkDefSpan: {value: Math.max(Math.abs(options.behaviour?.extent?.min?.[0] ?? 0.3), Math.abs(options.behaviour?.extent?.max?.[0] ?? 0.3))}
    };
    if (options.rig) {
        uniforms.arkBones = {value: options.rig};
        uniforms.arkRigRest = {value: options.restRow ?? -1};
        if (options.pose) uniforms.arkPoseBones = {value: options.pose};
        const chain = options.lookChain ?? null;
        uniforms.arkLookBones = {value: new Vector2(chain ? chain.neck : -1, chain ? chain.head : options.lookOff ? -2 : -1)};
        uniforms.arkLookNeckPivot = {value: new Vector3(...(chain?.neckPivot ?? [0, 0, 0]))};
        uniforms.arkLookHeadPivot = {value: new Vector3(...(chain?.headPivot ?? [0, 0, 0]))};
        uniforms.arkLookLimits = {value: new Vector4(chain?.yaw ?? 0, chain?.up ?? 0, chain?.down ?? 0, chain?.neckShare ?? 0)};
        // ARK-ANIM: the bones the look turns (bit masks; a chain from an older caller: just its two bones).
        uniforms.arkLookMask = {value: [chain?.neckMask ?? (chain && chain.neck >= 0 && chain.neck < 31 ? 1 << chain.neck : 0), chain?.headMask ?? (chain && chain.head >= 0 && chain.head < 31 ? 1 << chain.head : 0)]};
    }
    const level = options.level ?? (options.animated ? "near" : "far");
    Object.assign(uniforms, lookUniforms(options.look ?? null, level, options.shellLength ?? 0.01));
    material.userData.arkLook = {look: options.look ?? null, level, shell: Boolean(options.shell)};
    material.userData.arkOptions = options;
    // SHADOWS lane: the shadow pass draws the body as posed (`animalDepthMaterial`) and both its faces (an ear, a wing, a
    // fin or a tail is often one sheet: from behind it cast nothing, and a body's back faces let light under its feet).
    material.userData.arkUniforms = uniforms;
    material.shadowSide = DoubleSide;
    // Powers you can see (`power-show.ts`): the species' look while one of its animals shows its Power (`setVaryPower`);
    // one per species texture, so its fur shells and its reflection wear the same look.
    let power = options.map ? POWER_LOOKS.get(options.map) : undefined;
    if (!power) {
        power = {value: new Vector4(0, 0, 0, 0)};
        if (options.map) POWER_LOOKS.set(options.map, power);
    }
    material.userData.arkPower = power;
    material.defines = {...(options.animated ? {ARK_MOTION: ""} : {}), ...(options.rig ? {ARK_RIG: ""} : {}), ...(options.rig && options.pose ? {ARK_RIG_LIVE: ""} : {}), ...(options.rig && options.dq ? {ARK_DQ: ""} : {}), ...lookDefines(material)};
    if (options.petCoat) material.defines.ARK_PET_COAT = "";
    if (options.petPaint && options.map) material.defines.ARK_PET_PAINT = "";
    if (options.sexCoat) {
        material.defines.ARK_SEX_COAT = "";
        Object.assign(uniforms, options.sexCoat);
    }
    if (options.feather) {
        material.defines.ARK_FEATHER = "";
        uniforms.arkFeather = {value: options.feather};
    }
    if (options.reflect) {
        material.defines.ARK_REFLECT = "";
        Object.assign(uniforms, options.reflect);
    }
    const key = `${options.animated ? "ark-animal-near" : "ark-animal-far"}${options.rig ? (options.pose ? "-rig-live" : "-rig") : ""}${options.rig && options.dq ? "-dq" : ""}${options.reflect ? "-reflect" : ""}${options.petCoat ? "-coat" : ""}${options.petPaint && options.map ? "-paint" : ""}${options.sexCoat ? "-sex" : ""}${options.feather ? "-feather" : ""}`;
    material.customProgramCacheKey = () => key + lookCacheKey(material);
    if (options.look) registerLookMaterial(material);
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>
attribute vec4 arkInstance;
varying float vArkDim;
varying float vArkMouth;
varying float vArkMouthBack;
${MOTION_DECLARATIONS}
${DEFENCE_VERTEX_DECLARATIONS}
${options.rig ? RIG_DECLARATIONS : ""}
${LOOK_VERTEX_DECLARATIONS}
${options.reflect ? REFLECT_VERTEX_DECLARATIONS : ""}`)
            .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
${options.rig ? RIG_SKIN : ""}`)
            .replace("#include <begin_vertex>", `#include <begin_vertex>
vArkDim = arkInstance.y;
vArkMouth = 0.0;
vArkMouthBack = 0.0;
vec4 arkSleep = arkSleepOf(arkInstance.w);
${JAW_VERTEX}
${LOOK_VERTEX}
${IDLE}
${DEFENCE_VERTEX}
${SHAKE_VERTEX}
${SHELL_VERTEX}`)
            .replace("#include <project_vertex>", `#include <project_vertex>
${options.reflect ? REFLECT_VERTEX : ""}`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>
varying float vArkDim;
varying float vArkMouth;
varying float vArkMouthBack;
uniform vec3 arkDimTint;
uniform vec3 arkRim;
${DEFENCE_FRAGMENT_DECLARATIONS}
${LOOK_FRAGMENT_DECLARATIONS}
${options.sexCoat ? "uniform sampler2D arkSexMap;\nuniform float arkSexReady;" : ""}
${options.feather ? "uniform vec4 arkFeather;" : ""}
${options.reflect ? REFLECT_FRAGMENT_DECLARATIONS : ""}`)
            .replace("#include <map_fragment>", `#include <map_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.33, 0.22, 0.22), vec3(0.11, 0.07, 0.07), vArkMouthBack), clamp(vArkMouth * 1.6, 0.0, 0.7));
${options.sexCoat ? SEX_COAT_FRAGMENT : ""}
${LOOK_ALBEDO}
${DEFENCE_FRAGMENT}`)
            .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
${LOOK_ROUGHNESS}`)
            .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
${LOOK_NORMAL}`)
            .replace("#include <lights_fragment_begin>", `#include <lights_fragment_begin>
${LOOK_LIGHT}
${options.feather ? FEATHER_LIGHT : ""}`)
            .replace("#include <opaque_fragment>", `${LOOK_FINISH}
#include <opaque_fragment>
{
    float grey = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(vec3(grey), arkDimTint, 0.5) * 0.75, max(vArkDim, 0.0) * 0.82);
    // A lift (a negative dim): the chosen animal under the sea, read in the dark water: a little of its own colour
    // lit, and a soft cool rim where its body turns away. No outline.
    float arkLift = max(-vArkDim, 0.0);
    if (arkLift > 0.0) {
        float edge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
        gl_FragColor.rgb += arkLift * (diffuseColor.rgb * 0.45 + vec3(0.32, 0.42, 0.5) * edge);
    }
}
${options.reflect ? REFLECT_FRAGMENT : ""}`);
        // Each animal its own tint and mottling (`ark-variation.ts`, liveliness).
        varyShader(shader, options.maxY - options.minY, power);
        // Lane COATS: a pet's own coat (its kind's materials only), set before the variation (which a coat skips).
        coatShader(shader, options.petCoat ?? null, options.minY, options.maxY);
        // Lane PET-LOOK: its photo's whole look, likewise.
        paintShader(shader, options.map ? (options.petPaint ?? null) : null);
    };
    // WEBGPU: the node build draws it by its TSL port (`gpu/webgpu/ports/rig/animal.ts`); here, the material itself.
    return gpuPort("rig:animal", material, options);
}

/**
 * SHADOWS lane (2026-12-01): where the view's camera is, for the shadow pass's motion. The idle, the sleep's curl and
 * breath and the tail's habit come in by the distance to the camera; in the shadow pass three's `cameraPosition` is the
 * sun's, 400 m off, so they were all off in the shadow. Set by `castPosedShadow`'s hook from the view's own camera.
 */
export const ARK_SHADOW_EYE = {value: new Vector3()};

/**
 * SHADOWS lane: an animal's shadow from its body as drawn this frame. Three's own depth material drew every animal's
 * shadow in its model's rest pose: the rig's bones, the gait, a sleeper lying down, a head turned, a defence move, the
 * shake were all in the picture and none of it in the shadow (a lion asleep on its side cast a standing lion's shadow,
 * a trotting dog's legs never moved in it). The same vertex code as the animal's own material, on its own uniforms.
 * (Not the look pass's swell, nor colour: a shadow has none. Its antler fold, yes (lane STRUGGLE): a hind's or a
 * shed stag's shadow has no antlers, a peahen's no train.)
 */
export function animalDepthMaterial(material: MeshStandardMaterial): MeshDepthMaterial | null {
    // WEBGPU: none. The node renderer's shadow pass draws the caster with its own material's positionNode ("rig:animal",
    // the same vertex chain, its near fade from the core's viewEye), as this one draws it here.
    if (gpuNodes()) return null;
    const cached = material.userData.arkDepth as MeshDepthMaterial | undefined;
    if (cached) return cached;
    const options = material.userData.arkOptions as AnimalMaterialOptions | undefined;
    const uniforms = material.userData.arkUniforms as Record<string, {value: unknown}> | undefined;
    if (!options || !uniforms) return null;
    const depth = new MeshDepthMaterial({depthPacking: RGBADepthPacking});
    depth.defines = {...(options.animated ? {ARK_MOTION: ""} : {}), ...(options.rig ? {ARK_RIG: ""} : {}), ...(options.rig && options.pose ? {ARK_RIG_LIVE: ""} : {}), ...(options.rig && options.dq ? {ARK_DQ: ""} : {})};
    const key = `ark-animal-depth${options.animated ? "-near" : "-far"}${options.rig ? (options.pose ? "-rig-live" : "-rig") : ""}${options.rig && options.dq ? "-dq" : ""}`;
    depth.customProgramCacheKey = () => key;
    depth.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, {arkShadowEye: ARK_SHADOW_EYE});
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>
attribute vec4 arkInstance;
attribute vec2 arkCoat;
uniform vec4 arkAntler;
uniform vec3 arkShadowEye;
${MOTION_DECLARATIONS}
${DEFENCE_VERTEX_DECLARATIONS}
${options.rig ? RIG_DECLARATIONS : ""}`)
            .replace("#include <begin_vertex>", `vec3 objectNormal = vec3(normal);
${options.rig ? RIG_SKIN : ""}
#include <begin_vertex>
{
    float arkAntlerCode = mod(floor(arkCoat.y / 32.0 + 0.00001), 16.0);
${ANTLER_FOLD}
}
vec4 arkSleep = arkSleepOf(arkInstance.w);
${IDLE.replaceAll("cameraPosition", "arkShadowEye")}
${DEFENCE_VERTEX}
${SHAKE_VERTEX}`);
    };
    material.userData.arkDepth = depth;
    material.addEventListener("dispose", () => depth.dispose());
    return depth;
}

/**
 * SHADOWS lane, round 2 (`planar-shadows.ts`): the animal's body as posed this frame, through the same vertex code as
 * its material (as `animalDepthMaterial`, the idle measured from the view's own camera here), slid along the sun's rays
 * onto its instance's plane (`arkPlane`) and multiplied into the picture once (the stencil's first bit: legs over body,
 * one animal's shadow over another's, never twice as dark). `contact`: the same body straight down onto its plane, only
 * what is within a few centimetres of it (a hoof, a paw, a lying belly), darker the closer (the stencil's second bit).
 * An instance with nothing to draw this frame is dropped before any of its vertex code runs. Fog takes it as it takes
 * the ground under it.
 */
export function animalPlanarMaterial(material: MeshStandardMaterial, contact = false): MeshBasicMaterial | null {
    const cacheKey = contact ? "arkContact" : "arkPlanar";
    const cached = material.userData[cacheKey] as MeshBasicMaterial | undefined;
    if (cached) return cached;
    const options = material.userData.arkOptions as AnimalMaterialOptions | undefined;
    const uniforms = material.userData.arkUniforms as Record<string, {value: unknown}> | undefined;
    if (!options || !uniforms) return null;
    // (Not transparent: drawn last of the opaque world (`attachPlanarShadow` renderOrder), so the see-through grass and
    // leaves in front of it, drawn after it, are not darkened by a shadow on the ground behind them.)
    const planar = new MeshBasicMaterial({transparent: false, depthWrite: false, fog: true, toneMapped: false});
    planar.blending = CustomBlending;
    planar.blendSrc = ZeroFactor;
    planar.blendDst = SrcColorFactor;
    planar.polygonOffset = true;
    planar.polygonOffsetFactor = -2;
    planar.polygonOffsetUnits = -2;
    const bit = contact ? 2 : 1;
    planar.stencilWrite = true;
    planar.stencilRef = bit;
    planar.stencilFuncMask = bit;
    planar.stencilWriteMask = bit;
    planar.stencilFunc = NotEqualStencilFunc;
    planar.stencilZPass = ReplaceStencilOp;
    planar.defines = {...(options.animated ? {ARK_MOTION: ""} : {}), ...(options.rig ? {ARK_RIG: ""} : {}), ...(options.rig && options.pose ? {ARK_RIG_LIVE: ""} : {}), ...(options.rig && options.dq ? {ARK_DQ: ""} : {}), ...(contact ? {ARK_CONTACT: ""} : {})};
    const key = `ark-${contact ? "contact" : "planar"}${options.animated ? "-near" : "-far"}${options.rig ? (options.pose ? "-rig-live" : "-rig") : ""}${options.rig && options.dq ? "-dq" : ""}`;
    planar.customProgramCacheKey = () => key;
    planar.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms, ARK_PLANAR, {arkSun: ARK_SUN});
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", `#include <common>
attribute vec4 arkInstance;
attribute vec4 arkPlane;
attribute vec2 arkCoat;
uniform vec4 arkAntler;
uniform vec3 arkSun;
varying float vArkPlanar;
#ifdef ARK_CONTACT
varying float vArkOver;
varying float vArkReach;
#endif
${MOTION_DECLARATIONS}
${DEFENCE_VERTEX_DECLARATIONS}
${options.rig ? RIG_DECLARATIONS : ""}`)
            .replace("void main() {", `void main() {
    // (arkPlane.w: the shadow's strength in 255ths, whole, and the contact's, the fraction: planar-shadows.ts packStrengths.)
    #ifdef ARK_CONTACT
    float arkStrength = fract(arkPlane.w);
    #else
    float arkStrength = floor(arkPlane.w) / 255.0;
    #endif
    if (arkStrength < 0.004) {
        gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
        return;
    }`)
            .replace("#include <begin_vertex>", `vec3 objectNormal = vec3(normal);
${options.rig ? RIG_SKIN : ""}
#include <begin_vertex>
{
    float arkAntlerCode = mod(floor(arkCoat.y / 32.0 + 0.00001), 16.0);
${ANTLER_FOLD}
}
vec4 arkSleep = arkSleepOf(arkInstance.w);
${IDLE}
${DEFENCE_VERTEX}
${SHAKE_VERTEX}`)
            .replace("#include <project_vertex>", `vec4 arkWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
arkWorld = instanceMatrix * arkWorld;
#endif
arkWorld = modelMatrix * arkWorld;
vec3 arkPlaneN = vec3(arkPlane.x, sqrt(max(1.0 - arkPlane.x * arkPlane.x - arkPlane.y * arkPlane.y, 0.0)), arkPlane.y);
// Its height over its plane (a foot sunk a little in it stays where it is).
float arkOver = max(dot(arkPlaneN, arkWorld.xyz) - arkPlane.z, 0.0);
#ifdef ARK_CONTACT
// Straight down onto it; what touches it is the body's lowest few centimetres (6% of its height, 2 mm to 12 cm).
#ifdef USE_INSTANCING
vArkReach = clamp(0.06 * length(instanceMatrix[1].xyz) * (arkDefBox.w - arkDefBox.z), 0.002, 0.12);
#else
vArkReach = 0.06;
#endif
vec3 arkOnPlane = arkWorld.xyz - arkPlaneN * (arkOver - min(0.25 * vArkReach, 0.01));
vArkOver = arkOver;
vArkPlanar = min(arkStrength, 1.0);
#else
// Slid that far along the sun's rays down to it, the rays no flatter than about 9 degrees (a long evening shadow is
// capped, as the map's box would cut it); none on a wall or a leaf the sun is behind (that side is in its own shade).
// (Lifted off it by a little of the animal's size, a centimetre at most: a beetle's shadow floated a body over its ground.)
#ifdef USE_INSTANCING
float arkLift = clamp(0.03 * length(instanceMatrix[1].xyz) * (arkDefBox.w - arkDefBox.z), 0.001, 0.01);
#else
float arkLift = 0.01;
#endif
vec3 arkOnPlane = arkWorld.xyz - arkSun * (arkOver / max(dot(arkPlaneN, arkSun), 0.16)) + arkPlaneN * arkLift;
vArkPlanar = min(arkStrength, 1.0) * smoothstep(0.02, 0.15, dot(arkPlaneN, arkSun));
#endif
vec4 mvPosition = viewMatrix * vec4(arkOnPlane, 1.0);
gl_Position = projectionMatrix * mvPosition;`);
        shader.fragmentShader = `
uniform float arkPlanarShade;
uniform float arkContactShade;
uniform vec3 arkPlanarTint;
varying float vArkPlanar;
#ifdef ARK_CONTACT
varying float vArkOver;
varying float vArkReach;
#endif
#include <common>
#include <fog_pars_fragment>
void main() {
    #ifdef ARK_CONTACT
    float near = 1.0 - smoothstep(0.0, vArkReach, vArkOver);
    if (near < 0.02) discard;
    float k = vArkPlanar * arkContactShade * near * near;
    vec3 tint = vec3(0.0);
    #else
    float k = vArkPlanar * arkPlanarShade;
    vec3 tint = arkPlanarTint;
    #endif
    #ifdef USE_FOG
    #ifdef FOG_EXP2
    k *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
    // (ARK-SLOW 12-21: the underwater haze rides the linear fog's uniforms, a negative near: under-fog.ts.)
    k *= 1.0 - (fogNear < 0.0 ? 1.0 - exp(-fogNear * fogNear * vFogDepth * vFogDepth) : smoothstep(fogNear, fogFar, vFogDepth));
    #endif
    #endif
    gl_FragColor = vec4(mix(vec3(1.0), tint, k), 1.0);
}`;
    };
    // WEBGPU: the node build draws it by its TSL port (`gpu/webgpu/ports/rig/planar.ts`): the body's own posed point.
    const drawn = gpuPort("rig:planar", planar, {source: material, contact});
    material.userData[cacheKey] = drawn;
    material.addEventListener("dispose", () => drawn.dispose());
    return drawn;
}

/**
 * SHADOWS lane, round 2: the mesh's planar shadow (`animalPlanarMaterial`) and, near, its contact, children drawing the
 * same instances (their matrices, attributes and count) after the opaque world, each only when one of the instances
 * has one this frame (`planarDrawn`) and the mesh itself is shown (not held back for its shader). Never in the sun's
 * map, the ambient occlusion or a tap.
 */
const PLANAR_ORDER = 50;
function attachPlanarShadow(mesh: InstancedMesh) {
    for (const key of ["arkPlanarTwin", "arkContactTwin"]) {
        const old = mesh.userData[key] as InstancedMesh | undefined;
        if (old) mesh.remove(old);
    }
    planarAttribute(mesh);
    const options = (mesh.material as MeshStandardMaterial).userData.arkOptions as AnimalMaterialOptions | undefined;
    for (const contact of options?.animated ? [false, true] : [false]) {
        const material = animalPlanarMaterial(mesh.material as MeshStandardMaterial, contact);
        if (!material) return;
        const twin = new InstancedMesh(mesh.geometry, material, 0);
        twin.name = contact ? "ark-contact-shadow" : "ark-planar-shadow";
        twin.instanceMatrix = mesh.instanceMatrix;
        twin.frustumCulled = false;
        twin.castShadow = false;
        twin.receiveShadow = false;
        twin.renderOrder = PLANAR_ORDER;
        twin.userData.gtaoSkip = true;
        twin.raycast = () => {};
        twin.onBeforeRender = () => {
            twin.instanceMatrix = mesh.instanceMatrix;
            twin.count = (mesh.layers.mask & 1) !== 0 && planarDrawn(mesh, contact) ? mesh.count : 0;
            // (A material swapped since, the look pass's: its own from the next frame.)
            const next = animalPlanarMaterial(mesh.material as MeshStandardMaterial, contact);
            if (next && twin.material !== next) twin.material = next;
        };
        holdTransform(twin); // (Its body's instances, in its body's frame. PERF 12-04.)
        mesh.add(twin);
        mesh.userData[contact ? "arkContactTwin" : "arkPlanarTwin"] = twin;
    }
}

/**
 * SHADOWS lane: an animal mesh casts its posed body (`animalDepthMaterial`), its motion measured from the view's camera;
 * and, where the map does not draw it, its planar shadow (`attachPlanarShadow`).
 */
export function castPosedShadow(mesh: Mesh) {
    if ((mesh as InstancedMesh).isInstancedMesh) attachPlanarShadow(mesh as InstancedMesh);
    const depth = animalDepthMaterial(mesh.material as MeshStandardMaterial);
    if (depth) mesh.customDepthMaterial = depth;
    // PERF 12-04 r3: a species none of whose animals is in the map's box is left out of the shadow pass (its draw would
    // put nothing in the map: the box is what the sun's camera sees), its count given back straight after.
    let held = 0;
    mesh.onBeforeShadow = (_renderer, _scene, camera: Camera, shadowCamera: Camera) => {
        const e = camera.matrixWorld.elements;
        ARK_SHADOW_EYE.value.set(e[12], e[13], e[14]);
        // (A material swapped since: its own depth from the next shadow pass.)
        const next = animalDepthMaterial(mesh.material as MeshStandardMaterial);
        if (next && mesh.customDepthMaterial !== next) mesh.customDepthMaterial = next;
        const instanced = mesh as InstancedMesh;
        if (instanced.isInstancedMesh && instanced.count > 0 && !anyInShadowBox(instanced, shadowCamera as OrthographicCamera)) {
            held = instanced.count;
            instanced.count = 0;
        }
    };
    mesh.onAfterShadow = () => {
        if (held) (mesh as InstancedMesh).count = held;
        held = 0;
    };
}

/**
 * Whether any of a mesh's instances (as placed: its matrix's translation, with its body's reach: the geometry's bounding
 * radius at the instance's scale, half again for a pose's stretch, and half a metre) is inside the sun's camera's box
 * (across its rays: what is out of it there is never drawn into the map).
 */
export function anyInShadowBox(mesh: InstancedMesh, shadowCamera: OrthographicCamera): boolean {
    if (!shadowCamera.isOrthographicCamera) return true;
    const geometry = mesh.geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const radius = geometry.boundingSphere?.radius ?? 0;
    if (!Number.isFinite(radius)) return true;
    const l = shadowCamera.matrixWorldInverse.elements;
    const w = mesh.matrixWorld.elements;
    const zoom = shadowCamera.zoom || 1;
    const cx = (shadowCamera.left + shadowCamera.right) / 2;
    const cy = (shadowCamera.top + shadowCamera.bottom) / 2;
    const hx = (shadowCamera.right - shadowCamera.left) / (2 * zoom);
    const hy = (shadowCamera.top - shadowCamera.bottom) / (2 * zoom);
    const m = mesh.instanceMatrix.array;
    for (let i = 0, n = Math.min(mesh.count, mesh.instanceMatrix.count); i < n; i++) {
        const o = i * 16;
        const sx = m[o] * m[o] + m[o + 1] * m[o + 1] + m[o + 2] * m[o + 2];
        const sy = m[o + 4] * m[o + 4] + m[o + 5] * m[o + 5] + m[o + 6] * m[o + 6];
        const sz = m[o + 8] * m[o + 8] + m[o + 9] * m[o + 9] + m[o + 10] * m[o + 10];
        const reach = radius * Math.sqrt(Math.max(sx, sy, sz)) * 1.5 + 0.5;
        // (The instance's place in the world, then in the sun's camera's frame; the animals' meshes are at the scene's root,
        // unscaled, so the reach needs no more.)
        const ix = m[o + 12], iy = m[o + 13], iz = m[o + 14];
        const x = w[0] * ix + w[4] * iy + w[8] * iz + w[12];
        const y = w[1] * ix + w[5] * iy + w[9] * iz + w[13];
        const z = w[2] * ix + w[6] * iy + w[10] * iz + w[14];
        const lx = l[0] * x + l[4] * y + l[8] * z + l[12];
        const ly = l[1] * x + l[5] * y + l[9] * z + l[13];
        if (Math.abs(lx - cx) <= hx + reach && Math.abs(ly - cy) <= hy + reach) return true;
    }
    return false;
}

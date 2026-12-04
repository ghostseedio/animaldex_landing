/**
 * The binary wire, pinned to v1's bytes (contract §6.1 "unchanged from v1"; rule book Appendix C item 10; decision 540).
 *
 * ark-control runs as its own process and the page ships from the web container (contract §5), so a cached page and a
 * newer server can disagree on bytes while both say proto 2, and the 4002 handshake never fires. A round trip through one
 * module can't see a change made to both its encoder and its decoder. These frames were made once with v1's codec
 * (landing cce00003, src/ark-live/protocol.ts) and are checked both ways: the values encode to exactly these bytes, and
 * the bytes decode to exactly these values (each one is exact on the wire, so nothing here is approximate).
 *
 * A failure here is a wire change: it needs a new PROTOCOL_VERSION and a contract amendment, never an edit to these bytes.
 */

import assert from "node:assert/strict";
import test from "node:test";
import {
    CLIPS,
    CORRECTION_REASONS,
    decodeBinary,
    encodeCorrection,
    encodeMeter,
    encodePing,
    encodePong,
    encodePose,
    encodeSnapshot,
    ENTITY_FLAG,
    FRAME_OVERHEAD_BYTES,
    METER_CAUSES,
    METER_FLAG,
    MODES,
    MSG,
    MSG_RESERVED_NPC,
    POSE_BYTES,
    POSE_FLAG,
    SNAPSHOT_ENTITY_BYTES,
    SNAPSHOT_HEADER_BYTES,
    type CorrectionMessage,
    type Decoded,
    type MeterMessage,
    type PoseMessage,
    type SnapshotMessage
} from "@/ark-control/protocol";

const hex = (buffer: ArrayBuffer): string => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
/** A frame written as spaced hex, one group per field. */
const bytesOf = (frame: string): Uint8Array => Uint8Array.from(frame.replace(/ /g, "").match(/../g) ?? [], (h) => parseInt(h, 16));

const POSE_1CM: PoseMessage = {seq: 0x1234, t: 0xa1b2c3d4, x: 1.5, z: -2.5, y: 12.34, yaw: Math.PI / 2, pitch: 0.5, roll: -0.25, mode: "paddle", clip: "bank_l", speed: 12.3, flags: 5};
const POSE_2CM: PoseMessage = {seq: 0xfedc, t: 7, x: 600.5, z: -600.5, y: -3.5, yaw: Math.PI, pitch: -0.25, roll: 0.125, mode: "air", clip: "glide", speed: 25.5, flags: 0x18};
const SNAPSHOT: SnapshotMessage = {
    tick: 0x0badf00d,
    ack: 0x0102,
    flags: 3,
    entities: [
        {idx: 0x0201, x: 10.25, z: -0.75, y: 0.5, yaw: Math.PI, roll: 0.125, mode: "swim", clip: "strike", phase: 0.2, speed: 0.5, flags: 33},
        // Mode 7 and clip 31 fill the packed byte (mode << 5 | clip = 0xff).
        {idx: 7, x: -300, z: 250.5, y: -12.5, yaw: Math.PI / 2, roll: -0.5, mode: "strait", clip: "rest", phase: 1, speed: 3.2, flags: 8}
    ]
};
const CORRECTION: CorrectionMessage = {seq: 0xbeef, reason: "teleport", x: -40.5, z: 33.25, y: 2.5, yaw: Math.PI / 2, mode: "climb", clip: "hang"};
const METER: MeterMessage = {stamina: 0.2, exposure: 0.4, habitat: 1, cause: "heat", flags: 136, sessionLeft: 1199, dayLeft: 3000};

/** v1's bytes for each message type, with what they decode to. */
const VECTORS: Array<{name: string; unit: number; frame: string; encode: () => ArrayBuffer; decoded: Decoded}> = [
    {name: "PING", unit: 0.01, frame: "01 78563412", encode: () => encodePing(0x12345678), decoded: {type: "ping", c0: 0x12345678}},
    {name: "PONG", unit: 0.01, frame: "02 04030201 d4c3b2a1", encode: () => encodePong(0x01020304, 0xa1b2c3d4), decoded: {type: "pong", c0: 0x01020304, s: 0xa1b2c3d4}},
    // [3][seq][t][x][z][y][yaw][pitch][roll][mode][clip][speed][flags]
    {name: "POSE (1 cm)", unit: 0.01, frame: "03 3412 d4c3b2a1 9600 06ff d204 0040 28 ec 02 0e 7b 05", encode: () => encodePose(POSE_1CM, 0.01), decoded: {type: "pose", pose: POSE_1CM}},
    {name: "POSE (2 cm)", unit: 0.02, frame: "03 dcfe 07000000 4975 b78a a2fe 0080 ec 0a 04 0b ff 18", encode: () => encodePose(POSE_2CM, 0.02), decoded: {type: "pose", pose: POSE_2CM}},
    // [4][tick][ack][n][flags], then per animal [idx][x][z][y][yaw][roll][mode<<5|clip][phase][speed][flags]
    {
        name: "SNAPSHOT (two animals)",
        unit: 0.01,
        frame: "04 0df0ad0b 0201 02 03  0102 0104 b5ff 3200 80 0a 7d 33 05 21  0700 d08a da61 1efb 40 d8 ff ff 20 08",
        encode: () => encodeSnapshot(SNAPSHOT, 0.01),
        decoded: {type: "snapshot", snapshot: SNAPSHOT}
    },
    // [5][seq][reason][x][z][y][yaw][mode][clip]
    {name: "CORRECTION", unit: 0.01, frame: "05 efbe 02 2ef0 fd0c fa00 0040 05 14", encode: () => encodeCorrection(CORRECTION, 0.01), decoded: {type: "correction", correction: CORRECTION}},
    // [6][stamina][exposure][habitat][cause][flags][sessionLeft][dayLeft]
    {name: "METER", unit: 0.01, frame: "06 33 66 ff 02 88 af04 b80b", encode: () => encodeMeter(METER), decoded: {type: "meter", meter: METER}}
];

test("protocol golden: v1's message types, lists, indexes, flag bits and sizes, exactly", () => {
    assert.deepEqual({...MSG, NPC: MSG_RESERVED_NPC}, {PING: 1, PONG: 2, POSE: 3, SNAPSHOT: 4, CORRECTION: 5, METER: 6, NPC: 7}, "type 7 is v1's NPC frame, reserved");
    assert.deepEqual([...MODES], ["ground", "wade", "paddle", "swim", "air", "climb", "burrow", "strait"]);
    assert.deepEqual([...CLIPS], [
        "idle", "walk", "run", "sprint", "stalk", "swim", "paddle", "dive",
        "surface", "takeoff", "flap", "glide", "soar", "hover", "bank_l", "bank_r",
        "land", "perch", "climb", "leap", "hang", "burrow", "emerge", "slither",
        "hop", "enter_water", "exit_water", "shake_off", "lie", "strike", "plunge", "rest"
    ]);
    assert.deepEqual([...CORRECTION_REASONS], ["none", "speed", "teleport", "terrain", "mode", "time", "turn", "bounds", "enclosure", "held", "depth", "altitude", "exhausted", "crossing"]);
    assert.deepEqual([...METER_CAUSES], ["none", "cold", "heat", "dry", "salt", "fresh", "deep", "shallow", "open_sea", "far_from_home", "other_island"]);
    // (MOMENT_*: additive bits, contract §6.1 2026-12-04; a v1-bits peer passes the byte through and ignores them.)
    assert.deepEqual({...POSE_FLAG}, {RUN: 1, STALK: 2, SPRINT: 4, FIRST_PERSON: 8, STILL: 16, MOMENT_DUNG: 32, MOMENT_URINE: 64});
    assert.deepEqual({...ENTITY_FLAG}, {EXHAUSTED: 1, DISTRESSED: 2, CROSSING: 4, HELD: 8, TALKING: 16, YOURS: 32, MOMENT_DUNG: 64, MOMENT_URINE: 128});
    assert.deepEqual({...METER_FLAG}, {EXHAUSTED: 1, DISTRESSED: 2, UNCOMFORTABLE: 4, IN_DANGER: 8, NO_RUN: 16, ONE_WAY_DROP: 32, CAN_CROSS: 64, HUNGRY: 128});
    assert.deepEqual([POSE_BYTES, SNAPSHOT_HEADER_BYTES, SNAPSHOT_ENTITY_BYTES, FRAME_OVERHEAD_BYTES], [21, 9, 14, 66]);
});

test("protocol golden: every message type encodes to v1's bytes, and v1's bytes decode to its values", () => {
    for (const v of VECTORS) {
        const frame = bytesOf(v.frame);
        assert.equal(hex(v.encode()), hex(frame.buffer as ArrayBuffer), `${v.name}: encoded`);
        assert.deepEqual(decodeBinary(frame, v.unit), v.decoded, `${v.name}: decoded`);
        // As the socket hands it over: a view into a bigger buffer, at an offset (Node's pooled Buffers).
        const pooled = new Uint8Array(frame.length + 7);
        pooled.set(frame, 3);
        assert.deepEqual(decodeBinary(pooled.subarray(3, 3 + frame.length), v.unit), v.decoded, `${v.name}: decoded from a view`);
    }
    assert.deepEqual(VECTORS.map((v) => bytesOf(v.frame)[0]), [1, 2, 3, 3, 4, 5, 6], "one vector per message type");
});

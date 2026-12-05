import assert from "node:assert/strict";
import test from "node:test";
import {
    ACT_KINDS,
    BEHAVIOUR_ID,
    CLIPS,
    CONTROL_DENIED_REASONS,
    decodeBinary,
    encodeCorrection,
    encodeMeter,
    encodePing,
    encodePong,
    encodePose,
    encodeSnapshot,
    encodeText,
    ENGINE_MOVES,
    HUNT_RESULTS,
    METER_CAUSES,
    MODES,
    NARRATE_RECIPES,
    NOTICE_KEYS,
    PAGE_RELEASE_REASONS,
    parseClientText,
    parseServerText,
    PROTOCOL_VERSION,
    REFUSAL_CODES,
    RELEASE_REASONS,
    VOID_REASONS,
    CORRECTION_REASONS,
    type Decoded,
    type TextToClient,
    type TextToServer
} from "@/ark-control/protocol";

/** The contract's v2 messages (docs/ark/player-control-contract.md §6.2, §6.3), one of each shape. */
const UUID_A = "00000000-0000-4000-8000-0000000000f0";
const UUID_B = "00000000-0000-4000-8000-0000000000f1";
const ACT = "00000000-0000-4000-8000-0000000000ac";
const TOKEN = "0123456789abcdef0123456789abcdef";
const START = {x: -10.5, y: 0.5, z: -30.25, yaw: 1.5, mode: "ground" as const};

/** Behaviour ids as `behavioursOf` gives them: a template's id, a defence act's name. */
const SOME_BEHAVIOURS = ["pounce", "cache_food", "defence.rear_threat", "a:b-c_9"];

const CLIENT_MESSAGES: TextToServer[] = [
    {t: "hello", proto: 2, island: "wild"},
    {t: "hello", proto: 2, island: "town", tier: "lite", client: "ios", appVersion: "3.4.0+51"},
    {t: "view", x: 12.5, z: -40},
    {t: "view", x: 0, z: 0, r: 350},
    {t: "control", ticket: "v1.a.b.wild.1.c.sig", start: START},
    {t: "resume", sessionId: UUID_A, token: TOKEN},
    {t: "release"},
    ...PAGE_RELEASE_REASONS.map((reason): TextToServer => ({t: "release", reason})),
    {t: "act", act: "strike", seq: 1, target: {kind: "animal", id: UUID_B}},
    {t: "act", act: "strike", seq: 2, target: {kind: "contact"}},
    {t: "act", act: "strike", seq: 3, target: {kind: "farm", container: "farm-3", speciesProfileId: UUID_B}},
    {t: "act", act: "court", seq: 4, partnerId: UUID_B},
    {t: "act", act: "consent", offerId: UUID_A, accept: true},
    {t: "act", act: "consent", offerId: UUID_A, accept: false},
    ...ENGINE_MOVES.map((move, i): TextToServer => ({t: "act", act: "move", seq: 10 + i, move})),
    ...NARRATE_RECIPES.map((recipe, i): TextToServer => ({t: "act", act: "narrate", seq: 20 + i, recipe})),
    ...SOME_BEHAVIOURS.map((behaviour, i): TextToServer => ({t: "act", act: "behaviour", seq: 60 + i, behaviour}))
];

const SERVER_MESSAGES: TextToClient[] = [
    {t: "welcome", proto: 2, island: "wild", epochBase: 1_799_999_995_000, unit: 0.01, rate: 10, aoi: 32, tier: "high"},
    {t: "joined", idx: 3, animalId: UUID_A, slug: "red-fox", island: "wild", label: "@fern", named: true},
    {t: "joined", idx: 4, animalId: UUID_B, slug: "golden-eagle", island: "town", label: "Voyager 12", named: false},
    {t: "left", idx: 3},
    {t: "presence", idx: 3, label: "Voyager", named: false},
    {t: "control-ok", sessionId: UUID_A, resumeToken: TOKEN, idx: 3, animalId: UUID_B, slug: "red-fox", start: START, sessionLeft: 1200, dayLeft: 3600, stamina: 1},
    ...CONTROL_DENIED_REASONS.map((reason): TextToClient => ({t: "control-denied", reason})),
    ...RELEASE_REASONS.map((reason): TextToClient => ({t: "released", reason})),
    ...NOTICE_KEYS.map((key): TextToClient => ({t: "notice", key})),
    {t: "act", act: "threat", hunterIdx: 7},
    ...HUNT_RESULTS.map((result): TextToClient => ({t: "act", act: "outcome", seq: 5, actId: ACT, kind: "hunt", result, hunterIdx: 3, preyIdx: 4, preyId: UUID_B, at: 491.86})),
    {t: "act", act: "outcome", actId: ACT, kind: "hunt", result: "missed", hunterIdx: 3, at: 491.86},
    {t: "act", act: "outcome", actId: ACT, kind: "bond", result: "bond", hunterIdx: 3, preyId: UUID_B, at: 492, decidesAt: 492},
    {t: "act", act: "outcome", seq: 9, actId: ACT, kind: "move", result: "made", hunterIdx: 3, at: 491.9},
    ...VOID_REASONS.map((reason): TextToClient => ({t: "act", act: "void", actId: ACT, reason})),
    ...REFUSAL_CODES.map((code): TextToClient => ({t: "act", act: "refusal", seq: 6, code})),
    {t: "act", act: "court", offerId: UUID_A, fromIdx: 3, expiresIn: 30},
    ...NARRATE_RECIPES.map((recipe): TextToClient => ({t: "act", act: "narrate", idx: 3, recipe})),
    ...SOME_BEHAVIOURS.map((behaviour): TextToClient => ({t: "act", act: "behaviour", idx: 3, behaviour}))
];

test("protocol v2: the version is 2, and every text message of the contract round-trips exactly", () => {
    assert.equal(PROTOCOL_VERSION, 2);
    for (const m of CLIENT_MESSAGES) assert.deepEqual(parseClientText(encodeText(m)), m, JSON.stringify(m));
    for (const m of SERVER_MESSAGES) assert.deepEqual(parseServerText(encodeText(m)), m, JSON.stringify(m));
    // Each side reads only its own direction: no server message parses as a client's, and back.
    for (const m of SERVER_MESSAGES.filter((x) => x.t !== "act")) assert.equal(parseClientText(encodeText(m)), null, JSON.stringify(m));
    for (const m of CLIENT_MESSAGES.filter((x) => x.t !== "act")) assert.equal(parseServerText(encodeText(m)), null, JSON.stringify(m));
});

test("protocol v2: v1's dropped messages and modes are refused; the vocabularies are the contract's", () => {
    for (const t of ["cross", "turn-back", "talking", "strike"]) assert.equal(parseClientText(JSON.stringify({t, active: true, preyId: UUID_B})), null, t);
    for (const t of ["crossing", "npcs", "talk-ready", "hunt"]) assert.equal(parseServerText(JSON.stringify({t, phase: "start", base: 0, ids: []})), null, t);
    // `released` carries no plan any more (unknown fields are dropped, never passed on).
    assert.deepEqual(parseServerText(JSON.stringify({t: "released", reason: "player", plan: "stay"})), {t: "released", reason: "player"});
    assert.equal(parseServerText(JSON.stringify({t: "released", reason: "exposure"})), null, "v1's exposure is not an M1 end reason");
    assert.equal(MODES.length, 8);
    assert.equal(MODES.indexOf("strait"), 7);
    assert.equal(CLIPS.length, 32);
    assert.equal(CLIPS.indexOf("strike"), 29);
    assert.equal(CLIPS.indexOf("plunge"), 30);
    // The challenge outcome (DECISIONS 614), additive in protocol 2.
    assert.deepEqual([...ACT_KINDS], ["hunt", "bond", "move", "challenge", "bite", "swat"]);
    assert.deepEqual([...REFUSAL_CODES], ["not_due", "cooling_down", "cap_reached", "not_here", "not_now"]);
    assert.deepEqual([...VOID_REASONS], ["off", "late", "hunter_gone", "prey_gone", "island_changed", "hunter_fed", "too_few"]);
    assert.deepEqual(RELEASE_REASONS.slice(0, 20), ["player", "session_limit", "daily_limit", "silence", "disconnect", "cover", "sign_out", "died", "lying_up", "left", "moved", "carried", "dormant", "island", "caught", "rejections", "slow", "replaced", "shutdown", "off"]);
    assert.equal(RELEASE_REASONS[20], "lost");
    // The page's release reasons (decision 540) and the behaviour act (decision 550: an id, no list), additive in protocol 2.
    assert.deepEqual([...PAGE_RELEASE_REASONS], ["cover", "sign_out", "player", "lost"]);
    assert.equal(String(BEHAVIOUR_ID), String(/^[a-z0-9_:.-]{1,64}$/), "M2's own bound on behaviour_id");
});

test("protocol v2: 'off' is the only access refusal; there is no 'canary' reason (decision 541: nothing reveals an allow-list)", () => {
    assert.ok((CONTROL_DENIED_REASONS as readonly string[]).includes("off"));
    assert.ok(!(CONTROL_DENIED_REASONS as readonly string[]).includes("canary"));
    assert.equal(parseServerText(JSON.stringify({t: "control-denied", reason: "canary"})), null, "the page reads no such reason");
    // The rest of the list: the ticket's and the start's reasons, then ark-control's own.
    assert.deepEqual([...CONTROL_DENIED_REASONS], [
        "off", "not_yours", "age", "age_needed", "egg", "lying_up", "gone", "carried", "human", "sessile", "dormant",
        "cooldown", "daily_limit", "busy", "other_animal", "rate", "no_key", "moved",
        "bad_ticket", "expired", "used", "wrong_island", "start_pose", "full", "store", "slow", "not_now"
    ]);
});

test("protocol v2: every field is checked, unknown fields dropped, a wrong one refuses the message", () => {
    const strike = {t: "act", act: "strike", seq: 3, target: {kind: "contact"}};
    assert.deepEqual(parseClientText(JSON.stringify({...strike, extra: 1, target: {kind: "contact", id: UUID_B}})), strike);
    for (const bad of [
        {...strike, seq: 0},
        {...strike, seq: -1},
        {...strike, seq: 1.5},
        {...strike, seq: "3"},
        {...strike, target: {kind: "animal", id: "not-a-uuid"}},
        {...strike, target: {kind: "farm", container: "farm 3", speciesProfileId: UUID_B}},
        {...strike, target: {kind: "pond"}},
        {t: "act", act: "move", seq: 1, move: "courtship"},
        {t: "act", act: "narrate", seq: 1, recipe: "dance"},
        {t: "act", act: "behaviour", seq: 1, behaviour: "Hug!"},
        {t: "act", act: "behaviour", seq: 0, behaviour: "share"},
        {t: "release", reason: "bored"},
        {t: "release", reason: 3},
        {t: "act", act: "consent", offerId: UUID_A, accept: "yes"},
        {t: "act", act: "threat", hunterIdx: 2},
        {t: "hello", proto: "2", island: "wild"},
        {t: "hello", proto: 2, island: "mars"},
        {t: "view", x: Infinity, z: 0},
        {t: "view", x: 6000, z: 0},
        {t: "control", ticket: "x", start: {...START, mode: "fly"}},
        {t: "resume", sessionId: UUID_A, token: "short"}
    ]) assert.equal(parseClientText(JSON.stringify(bad)), null, JSON.stringify(bad));
    // A hello's optional fields are dropped when they don't fit; its proto is read whatever it is (so 4002 can be told apart).
    assert.deepEqual(parseClientText(JSON.stringify({t: "hello", proto: 1, island: "wild", tier: "ultra", client: "desktop", appVersion: "has space"})), {t: "hello", proto: 1, island: "wild"});
    for (const bad of [
        {t: "act", act: "outcome", actId: ACT, kind: "hunt", result: "made", hunterIdx: 1, at: 1},
        {t: "act", act: "outcome", actId: ACT, kind: "bond", result: "caught", hunterIdx: 1, at: 1},
        {t: "act", act: "outcome", actId: ACT, kind: "move", result: "bond", hunterIdx: 1, at: 1},
        {t: "act", act: "outcome", actId: ACT, kind: "hunt", result: "caught", hunterIdx: 70000, at: 1},
        {t: "act", act: "refusal", seq: 1, code: "protected"},
        {t: "act", act: "court", offerId: UUID_A, fromIdx: 1, expiresIn: -1},
        {t: "joined", idx: 1, animalId: UUID_A, slug: "red-fox", island: "wild", label: "", named: false},
        {t: "joined", idx: 1, animalId: UUID_A, slug: "red-fox", island: "wild", label: "Voyager"},
        {t: "welcome", proto: 2, island: "wild", epochBase: 0, unit: 0, rate: 10, aoi: 32, tier: "high"}
    ]) assert.equal(parseServerText(JSON.stringify(bad)), null, JSON.stringify(bad));
    // A move outcome names no move (the contract's shape): watchers learn which from the tick's `signature` event.
    assert.deepEqual(parseServerText(JSON.stringify({t: "act", act: "outcome", actId: ACT, kind: "move", result: "made", hunterIdx: 1, at: 1, move: "display"})), {t: "act", act: "outcome", actId: ACT, kind: "move", result: "made", hunterIdx: 1, at: 1});
    // Too long, not JSON, not an object, no `t`.
    assert.equal(parseClientText(JSON.stringify({t: "control", ticket: "x".repeat(2100), start: START})), null);
    for (const text of ["", "{", "[]", "null", "42", '"hello"', '{"proto":2}', '{"t":7}']) {
        assert.equal(parseClientText(text), null, text);
        assert.equal(parseServerText(text), null, text);
    }
    assert.equal(parseClientText(undefined), null);
});

/** A small seeded generator (mulberry32): the fuzz cases are the same every run. */
function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function encodeDecoded(d: Decoded, unit: number): ArrayBuffer {
    switch (d.type) {
        case "ping":
            return encodePing(d.c0);
        case "pong":
            return encodePong(d.c0, d.s);
        case "pose":
            return encodePose(d.pose, unit);
        case "snapshot":
            return encodeSnapshot(d.snapshot, unit);
        case "correction":
            return encodeCorrection(d.correction, unit);
        case "meter":
            return encodeMeter(d.meter);
    }
}

test("protocol v2 fuzz: 20,000 random binary frames never throw; whatever decodes re-encodes to the same bytes", () => {
    const random = rng(20261130);
    // Each type's own length most of the time (a snapshot: 9 B plus 14 B an animal), else any length up to 80 B.
    const sizes: Record<number, number> = {1: 5, 2: 9, 3: 21, 5: 14, 6: 10, 7: 12};
    let decoded = 0;
    for (let i = 0; i < 20_000; i++) {
        const unit = random() < 0.5 ? 0.01 : 0.02;
        const type = random() < 0.95 ? 1 + Math.floor(random() * 8) : Math.floor(random() * 256);
        const n = Math.floor(random() * 4);
        const length = random() < 0.7 ? (type === 4 ? 9 + 14 * n : sizes[type] ?? Math.floor(random() * 30)) : Math.floor(random() * 80);
        const bytes = new Uint8Array(length);
        for (let j = 0; j < length; j++) bytes[j] = Math.floor(random() * 256);
        if (length > 0) bytes[0] = type;
        // Index bytes near their range (one past it now and then), so the field checks are reached, not only the length's.
        const near = (at: number, count: number) => {
            if (at < length && random() < 0.8) bytes[at] = Math.floor(random() * (count + 1));
        };
        if (type === 3) {
            near(17, 8);
            near(18, 32);
        }
        if (type === 4 && length >= 9) bytes[7] = random() < 0.8 ? n : bytes[7];
        if (type === 5) {
            near(3, 14);
            near(12, 8);
            near(13, 32);
        }
        if (type === 6) near(4, 11);
        const d = decodeBinary(bytes, unit);
        if (!d) continue;
        decoded++;
        const again = new Uint8Array(encodeDecoded(d, unit));
        assert.deepEqual(decodeBinary(again, unit), d, `frame ${i}`);
        assert.equal(again.byteLength, length, `frame ${i} length`);
    }
    assert.ok(decoded > 5000, `enough frames decoded to mean something: ${decoded}`);
});

test("protocol v2 fuzz: valid frames with random values round-trip through the v1 codec stably", () => {
    const random = rng(7);
    const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    const span = (limit: number) => (random() * 2 - 1) * limit;
    for (let i = 0; i < 2_000; i++) {
        const unit = random() < 0.5 ? 0.01 : 0.02;
        const reach = 327 * (unit / 0.01);
        const pose = {seq: Math.floor(random() * 65536), t: Math.floor(random() * 2 ** 32), x: span(reach), y: span(300), z: span(reach), yaw: random() * 7, pitch: span(1.5), roll: span(1.5), mode: pick(MODES), clip: pick(CLIPS), speed: random() * 25, flags: Math.floor(random() * 256)};
        const once = decodeBinary(encodePose(pose, unit), unit);
        assert.ok(once?.type === "pose");
        if (once?.type !== "pose") return;
        assert.deepEqual(decodeBinary(encodePose(once.pose, unit), unit), once, "a decoded pose is a fixed point");
        const entities = Array.from({length: Math.floor(random() * 6)}, () => ({idx: Math.floor(random() * 65536), x: span(reach), y: span(300), z: span(reach), yaw: random() * 7, roll: span(1.5), mode: pick(MODES), clip: pick(CLIPS), phase: random(), speed: random() * 25, flags: Math.floor(random() * 256)}));
        const snap = decodeBinary(encodeSnapshot({tick: Math.floor(random() * 2 ** 32), ack: Math.floor(random() * 65536), flags: 0, entities}, unit), unit);
        assert.ok(snap?.type === "snapshot" && snap.snapshot.entities.length === entities.length);
        if (snap?.type === "snapshot") assert.deepEqual(decodeBinary(encodeSnapshot(snap.snapshot, unit), unit), snap);
        const correction = decodeBinary(encodeCorrection({seq: Math.floor(random() * 65536), reason: pick(CORRECTION_REASONS), x: span(reach), y: span(300), z: span(reach), yaw: random() * 7, mode: pick(MODES), clip: pick(CLIPS)}, unit), unit);
        assert.ok(correction?.type === "correction");
        const meter = decodeBinary(encodeMeter({stamina: random(), exposure: random(), habitat: random(), cause: pick(METER_CAUSES), flags: Math.floor(random() * 256), sessionLeft: Math.floor(random() * 1300), dayLeft: Math.floor(random() * 3700)}), unit);
        assert.ok(meter?.type === "meter");
    }
});

/** Mutate a message: drop, retype or add a field, at the top or one level down. */
function mutate(message: Record<string, unknown>, random: () => number): unknown {
    const copy = JSON.parse(JSON.stringify(message)) as Record<string, unknown>;
    const values: unknown[] = [null, 0, -1, 1.5, 2 ** 40, "", "x", "act", true, [], {}, {kind: "contact"}, UUID_A, "not_now", 1e308];
    const pickValue = () => values[Math.floor(random() * values.length)];
    const target = (() => {
        const nested = Object.keys(copy).filter((k) => copy[k] && typeof copy[k] === "object" && !Array.isArray(copy[k]));
        return nested.length && random() < 0.3 ? (copy[nested[Math.floor(random() * nested.length)]] as Record<string, unknown>) : copy;
    })();
    const keys = Object.keys(target);
    const roll = random();
    if (roll < 0.3 && keys.length) delete target[keys[Math.floor(random() * keys.length)]];
    else if (roll < 0.8 && keys.length) target[keys[Math.floor(random() * keys.length)]] = pickValue();
    else target[`k${Math.floor(random() * 5)}`] = pickValue();
    return copy;
}

const KNOWN_KEYS = new Set(["t", "proto", "island", "tier", "client", "appVersion", "x", "z", "r", "ticket", "start", "sessionId", "token", "act", "seq", "target", "partnerId", "offerId", "accept", "move", "recipe", "epochBase", "unit", "rate", "aoi", "idx", "animalId", "slug", "label", "named", "resumeToken", "sessionLeft", "dayLeft", "stamina", "reason", "key", "hunterIdx", "actId", "kind", "result", "preyIdx", "preyId", "at", "decidesAt", "code", "fromIdx", "expiresIn", "behaviour"]);

test("protocol v2 fuzz: 30,000 mutated text frames never throw; whatever parses is a fixed point with only known fields", () => {
    const random = rng(531);
    let parsed = 0;
    for (let i = 0; i < 30_000; i++) {
        const fromClient = random() < 0.5;
        const pool = (fromClient ? CLIENT_MESSAGES : SERVER_MESSAGES) as unknown as Array<Record<string, unknown>>;
        let message: unknown = pool[Math.floor(random() * pool.length)];
        const rounds = 1 + Math.floor(random() * 3);
        for (let r = 0; r < rounds; r++) message = mutate(message as Record<string, unknown>, random);
        let text = JSON.stringify(message);
        if (random() < 0.05) text = text.slice(0, Math.floor(random() * text.length));
        const parse = fromClient ? parseClientText : parseServerText;
        const out = parse(text);
        if (!out) continue;
        parsed++;
        assert.deepEqual(parse(encodeText(out)), out, text);
        for (const key of Object.keys(out)) assert.ok(KNOWN_KEYS.has(key), `${key} in ${text}`);
    }
    assert.ok(parsed > 3000, `enough mutants still parse to test the fixed point: ${parsed}`);
});

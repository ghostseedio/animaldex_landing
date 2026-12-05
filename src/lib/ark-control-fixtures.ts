/**
 * Test fixtures for the player-control tests (`ark-control-*.test.ts`): a small made-up island whose every cell is known,
 * a fake clock and fake links. Not used outside tests.
 *
 * The test island ("wild", 100 m square, x and z in [−50, 50]):
 * - land at height 0.5, grassland; desert for x < −30; polar for z > 20 (land only);
 * - the sea for x > 30, salt, getting deeper by 0.5 m a metre (to 10 m);
 * - a fresh lake round (−20, −20), radius 8, 2 m deep;
 * - a wall at x ∈ [0, 1), z ∈ [−10, 10): blocked;
 * - a cliff: for x ∈ [10, 14), z ∈ [−40, −30) the ground rises 2.25 m a metre (too steep to walk up);
 * - a tree at (5.5, −19.5): its trunk cell blocked, the cells round it climbable to 8 m;
 * - a zoo enclosure (pen 7) at x ∈ [−10, −5), z ∈ [30, 35); a smallholding's paddock (pen 100) at x ∈ [15, 20), z ∈ [−48, −43);
 * - soil on all grassland and desert land.
 */

import {CELL, WATER_KIND, type Terrain, type TerrainCell, type WaterKindCode} from "@/ark-control/terrain";
import type {IslandId} from "@/ark-control/islands";
import type {ArkZone} from "@/ark-scene/types";
import type {ClientLink, Room} from "@/ark-control/room";
import type {StartPose} from "@/ark-control/protocol";
import type {NpcStrikeAct, NpcStrikeRequest, NpcThreatAnswer, ThreatRequest, SwatAct, SwatRequest, BiteAct, BiteRequest, BondAnswer, BondRequest, ChallengeAct, ChallengeRequest, CheckFacts, EngineClient, EngineRefusal, HuntAct, HuntRequest, MoveAct, MoveRequest, SessionCheck, SessionCheckRequest} from "@/ark-control/engine";
import type {MemoryStore} from "@/ark-control/memory-store";
import {abilitiesOf} from "@/ark-control/species";
import {setSeaLevelSource} from "@/ark-control/sea-level";

// The sea at its mean level for every test on these fixtures (coordinator 70, 12-05: ark-control-validate's fox "3 !== 0"
// and perch-steer's crown descent failed on main only some hours of the day). Since afa325bb4 a sea cell's surface is the
// tide's at the wall clock (`sea-level.ts`), ±0.35 m at springs; at high water the fixtures' shore at 0 m is under it (the
// fox paddles and hops out onto the 0.5 m bank; a tree's foot at 0 stands in the water). These tests were written for the
// mean sea; the tide's own cases set it themselves (ark-sea-tide, ark-tide-shore).
setSeaLevelSource(() => 0);

export class GridTerrain implements Terrain {
    readonly half = 50;
    constructor(readonly island: IslandId = "wild") {}

    ground(x: number, z: number): number {
        if (x > 30) return 0 - Math.min((x - 30) * 0.5, 10);
        if (Math.hypot(x + 20, z + 20) < 8) return -2;
        if (x >= 10 && x < 14 && z >= -40 && z < -30) return 0.5 + (x - 10) * 2.25;
        if (x >= 14 && x < 20 && z >= -40 && z < -30) return 9.5;
        return 0.5;
    }

    cell(x: number, z: number): TerrainCell | null {
        if (Math.abs(x) >= this.half || Math.abs(z) >= this.half) return null;
        const cx = Math.floor(x) + 0.5;
        const cz = Math.floor(z) + 0.5;
        const height = this.ground(cx, cz);
        let water: WaterKindCode = WATER_KIND.NONE;
        let depth = 0;
        if (cx > 30) {
            water = WATER_KIND.SALT;
            depth = -height;
        } else if (Math.hypot(cx + 20, cz + 20) < 8) {
            water = WATER_KIND.FRESH;
            depth = 2;
        }
        const zone: ArkZone = depth > 0 ? (water === WATER_KIND.SALT ? "open_ocean" : "river_lake") : cz > 20 ? "polar" : cx < -30 ? "desert" : "grassland";
        const wall = cx >= 0 && cx < 1 && cz >= -10 && cz < 10;
        const trunk = Math.floor(x) === 5 && Math.floor(z) === -20;
        const nearTree = Math.hypot(cx - 5.5, cz + 19.5) < 1.6 && !trunk;
        let flags = 0;
        if (depth > 0) flags |= CELL.WATER;
        if (wall || trunk) flags |= CELL.BLOCKED;
        if (!wall && !trunk && depth <= 0) flags |= CELL.WALK;
        if (!wall && !trunk && depth <= 0 && (zone === "grassland" || zone === "desert")) flags |= CELL.SOIL;
        if (nearTree) flags |= CELL.CLIMB;
        if ((depth > 0 && depth < 0.6) || (depth <= 0 && height < 0.6)) flags |= CELL.SHORE;
        const pen = cx >= -10 && cx < -5 && cz >= 30 && cz < 35 ? 7 : cx >= 15 && cx < 20 && cz >= -48 && cz < -43 ? 100 : 0;
        const slope = cx >= 10 && cx < 14 && cz >= -40 && cz < -30 ? 2.25 : 0;
        return {height, flags, zone, depth, water, slope, pen, climbTop: nearTree ? 8 : 0};
    }

    height(x: number, z: number): number {
        return this.ground(x, z);
    }

    /** The zoo's one enclosure here: pen 7. */
    penOf(key: string): number | null {
        return key === "big_cat-1" ? 7 : null;
    }
}

export class FakeClock {
    constructor(public ms = 1_800_000_000_000) {}
    now = (): number => this.ms;
    advance(ms: number): void {
        this.ms += ms;
    }
}

export class FakeLink implements ClientLink {
    readonly texts: Array<Record<string, unknown>> = [];
    readonly binaries: ArrayBuffer[] = [];
    closed: number | null = null;
    room: Room | null = null;
    clientId: number | null = null;
    send(data: ArrayBuffer | string): void {
        if (typeof data === "string") this.texts.push(JSON.parse(data) as Record<string, unknown>);
        else this.binaries.push(data);
    }
    close(code = 1000): void {
        this.closed = code;
    }
    last(t: string): Record<string, unknown> | undefined {
        for (let i = this.texts.length - 1; i >= 0; i--) if (this.texts[i].t === t) return this.texts[i];
        return undefined;
    }
    all(t: string): Array<Record<string, unknown>> {
        return this.texts.filter((m) => m.t === t);
    }
    /** The act channel's messages of one kind (`outcome`, `refusal`, `narrate`, ...). */
    acts(act: string): Array<Record<string, unknown>> {
        return this.texts.filter((m) => m.t === "act" && m.act === act);
    }
}

/** The act id the fake engine answers with. */
export const ACT_ID = "00000000-0000-4000-8000-0000000000ac";

type Endpoint = "session-check" | "hunt" | "bond" | "move" | "challenge" | "bite" | "swat" | "threat" | "npc-strike";

/** The facts a session check answers for an animal nobody added (decision 548): a red fox on grassland. */
export const FOX_FACTS: CheckFacts = {move: "walk", slug: "red-fox", zone: "grassland", area: null, enclosure: null};

/** The session check's facts for a memory store's animal, as engine-live answers them (its mover class from its profile). */
export function factsFrom(store: MemoryStore): (animalId: string) => CheckFacts | null {
    return (animalId) => {
        const a = store.animals.get(animalId);
        return a ? {move: abilitiesOf(a.slug).move, slug: a.slug, zone: a.zone, area: a.area, enclosure: a.enclosure} : null;
    };
}

/** What the fake session check answers besides the animal's facts (set any fact here to override the animal's). */
export type FakeCheck = (Omit<SessionCheck, keyof CheckFacts> & Partial<CheckFacts>) | EngineRefusal;

/**
 * engine-live for tests: records every request and answers from its settable fields. With `hang`, answers wait for
 * `flush()` (an act in flight); `fail` rejects (a transport error). The session check answers the animal's facts from
 * `factsOf` (a store's animals with `factsFrom`; else `FOX_FACTS`), then `check`'s fields over them.
 */
export class FakeEngine implements EngineClient {
    readonly calls: Array<{endpoint: Endpoint; request: Record<string, unknown>}> = [];
    check: FakeCheck = {ok: true, until: 100.5, hunter: {preyKinds: [], dueFrom: 99, townKind: null}, court: true, moves: ["food_cache", "display"]};
    factsOf: (animalId: string) => CheckFacts | null;
    hunted: (r: HuntRequest) => {ok: true; act: HuntAct} | EngineRefusal = () => ({ok: true, act: {id: ACT_ID, step: 47219, at: 491.86, t: 491.8551, result: "missed", preyId: null}});
    bonded: (r: BondRequest) => BondAnswer = () => ({ok: true, act: {id: ACT_ID, kind: "bond", decidesAt: 492}});
    moved: (r: MoveRequest) => {ok: true; act: MoveAct} | EngineRefusal = (r) => ({ok: true, act: {id: ACT_ID, kind: "move", move: r.move, step: 47220, at: 491.9}});
    challenged: (r: ChallengeRequest) => {ok: true; act: ChallengeAct} | EngineRefusal = (r) => ({ok: true, act: {id: ACT_ID, kind: "challenge", result: "won", rivalId: r.rivalId, femaleId: r.femaleId, step: 47221, at: 491.9}});
    bitten: (r: BiteRequest) => {ok: true; act: BiteAct} | EngineRefusal = (r) => ({ok: true, act: {id: ACT_ID, kind: "bite", hostId: r.hostId, step: 47222, at: 491.9}});
    swatted: (r: SwatRequest) => {ok: true; act: SwatAct} | EngineRefusal = (r) => ({ok: true, act: {id: ACT_ID, kind: "swat", mosquitoId: r.mosquitoId, result: "swatted", step: 47222, at: 491.9}});
    /** D8 STAGE 2: none met by default. */
    threatened: (r: ThreatRequest) => {ok: true; threat: NpcThreatAnswer | null} | EngineRefusal = () => ({ok: true, threat: null});
    npcStruck: (r: NpcStrikeRequest) => {ok: true; act: NpcStrikeAct} | EngineRefusal = (r) => ({ok: true, act: {id: ACT_ID, step: 47223, at: 491.9, t: 491.9, result: "missed", preyId: r.animalId, hunterId: r.hunterId}});
    hang = false;
    fail = false;
    private pending: Array<() => void> = [];

    constructor(store?: MemoryStore) {
        this.factsOf = store ? factsFrom(store) : () => null;
    }

    private reply<T>(endpoint: Endpoint, request: object, value: () => T): Promise<T> {
        this.calls.push({endpoint, request: {...request} as Record<string, unknown>});
        if (this.fail) return Promise.reject(new Error("engine down"));
        if (this.hang) return new Promise((resolve) => this.pending.push(() => resolve(value())));
        return Promise.resolve(value());
    }

    flush(): void {
        const pending = this.pending;
        this.pending = [];
        for (const answer of pending) answer();
    }

    of(endpoint: Endpoint): Array<Record<string, unknown>> {
        return this.calls.filter((c) => c.endpoint === endpoint).map((c) => c.request);
    }

    sessionCheck(r: SessionCheckRequest) {
        return this.reply("session-check", r, (): SessionCheck | EngineRefusal => {
            const c = this.check;
            return c.ok ? {...(this.factsOf(r.animalId) ?? FOX_FACTS), ...c} : c;
        });
    }
    hunt(r: HuntRequest) {
        return this.reply("hunt", r, () => this.hunted(r));
    }
    challenge(r: ChallengeRequest) {
        return this.reply("challenge", r, () => this.challenged(r));
    }
    swat(r: SwatRequest) {
        return this.reply("swat", r, () => this.swatted(r));
    }
    bite(r: BiteRequest) {
        return this.reply("bite", r, () => this.bitten(r));
    }
    bond(r: BondRequest) {
        return this.reply("bond", r, () => this.bonded(r));
    }
    move(r: MoveRequest) {
        return this.reply("move", r, () => this.moved(r));
    }
    threat(r: ThreatRequest) {
        return this.reply("threat", r, () => this.threatened(r));
    }
    npcStrike(r: NpcStrikeRequest) {
        return this.reply("npc-strike", r, () => this.npcStruck(r));
    }
}

/** A key for tests only (32 bytes 0..31, base64): the contract's test vector key. */
export const TEST_KEY = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
export const USER_A = "00000000-0000-4000-8000-00000000000a";
export const USER_B = "00000000-0000-4000-8000-00000000000b";
export const ANIMAL_FOX = "00000000-0000-4000-8000-0000000000f0";
export const ANIMAL_FOX2 = "00000000-0000-4000-8000-0000000000f1";
export const ANIMAL_EAGLE = "00000000-0000-4000-8000-0000000000e0";
export const ANIMAL_SALMON = "00000000-0000-4000-8000-0000000000a0";
export const ANIMAL_ZOO = "00000000-0000-4000-8000-0000000000c0";
export const ANIMAL_GOAT = "00000000-0000-4000-8000-0000000000b0";
export const ANIMAL_DOLPHIN = "00000000-0000-4000-8000-0000000000d0";
export const ANIMAL_PREY = "00000000-0000-4000-8000-0000000000e1";

/**
 * Send a control frame and wait, in real time (up to 5 s), for the room's answer. The ticket check runs on Web Crypto,
 * which finishes off the event loop, so a fixed number of turns is not enough on a slow machine (CI).
 */
export async function sendControl(room: Room, id: number, link: FakeLink, ticket: string, start: StartPose): Promise<void> {
    const answers = () => link.all("control-ok").length + link.all("control-denied").length;
    const before = answers();
    room.message(id, JSON.stringify({t: "control", ticket, start}));
    const end = Date.now() + 5_000;
    while (answers() === before) {
        if (Date.now() > end) throw new Error("no control answer within 5 s");
        await new Promise((resolve) => setTimeout(resolve, 2));
    }
    await settle(10);
}

/** Let pending promises (the store's) settle. */
export async function settle(times = 5): Promise<void> {
    for (let i = 0; i < times; i++) await new Promise((resolve) => setImmediate(resolve));
}

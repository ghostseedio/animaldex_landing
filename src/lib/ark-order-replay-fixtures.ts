/**
 * Order replays, lane R2: real replay files made by the live room's own code (lane R1's recorder in `Room`, the order
 * sessions' own scripts and validator) on the control tests' made-up island (`ark-control-fixtures.ts`), for the viewer's
 * proof tests (`ark-order-replay-viewer.test.ts`) and its picture harness (scripts/ark-order-replay-fixtures.mts, which
 * moves them onto the real island). Not used outside tests and the harness.
 *
 * Every pose the room accepted is kept beside each file (`accepted`), so a test can check that the viewer draws nothing
 * but those poses and the straight line between two of them.
 */

import {homeRadius, Room, type RoomOptions} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {AUTOPILOT_POLL_MS} from "@/ark-control/autopilot";
import type {PoseMessage} from "@/ark-control/protocol";
import type {AnimalFacts} from "@/ark-control/rules";
import type {Abilities} from "@/ark-control/species";
import type {Accepted} from "@/ark-control/validate";
import type {OrderClaim, OrderDecision, OrderPlan} from "@/ark-control/order-plans";
import {OrderRecorder, type OrderResult, type ReplayFile, type ReplaySink, type SinkAnswer} from "@/ark-control/order-recorder";
import {FakeClock, FakeEngine, FakeLink, GridTerrain, sendControl, settle, TEST_KEY, USER_A, USER_B} from "@/lib/ark-control-fixtures";

export const REPLAY_FIXTURE_HOME = {x: -10, z: -30};
export const RF = {
    ZEBRA: "00000000-0000-4000-8000-0000000000b1",
    FOX: "00000000-0000-4000-8000-0000000000b2",
    ORANG: "00000000-0000-4000-8000-0000000000b3",
    LION: "00000000-0000-4000-8000-0000000000b4",
    ZEBRA2: "00000000-0000-4000-8000-0000000000b5",
    DEER: "00000000-0000-4000-8000-0000000000b6",
    HARE: "00000000-0000-4000-8000-0000000000b7"
} as const;
export const RF_SLUGS: Record<string, string> = {
    [RF.ZEBRA]: "plains-zebra",
    [RF.FOX]: "red-fox",
    [RF.ORANG]: "bornean-orangutan",
    [RF.LION]: "african-lion",
    [RF.ZEBRA2]: "plains-zebra",
    [RF.DEER]: "red-deer",
    [RF.HARE]: "european-hare"
};

/** Each animal its own owner (one person steers one animal at a time); the fox is USER_A's (its owner takes it over). */
const OWNER: Record<string, string> = Object.fromEntries(Object.keys(RF_SLUGS).map((id, i) => [id, id === RF.FOX ? USER_A : i === 0 ? USER_B : `00000000-0000-4000-8000-0000000000c${i}`]));

export type ReplayWritten = {file: ReplayFile | null; packed: {bytes: Uint8Array; sha256: string} | null; result: OrderResult; answer: SinkAnswer | null};
export type ReplayFixture = {name: string; written: ReplayWritten; sessionId: string; accepted: Accepted[]};

const plan = (over: Partial<OrderPlan> & Pick<OrderPlan, "kind" | "act">): OrderPlan => ({asked: 1, count: 1, give_up_at: null, engine: false, ...over});
export const RF_PLANS = {
    zebraSpinDizzy: plan({kind: "routine", act: "spin", asked: 10, count: 5, give_up_at: 5, beat: "dizzy"}),
    zebraAlarm: plan({kind: "alarm", act: "warn_group", beat: "alarm_call", engine: true}),
    orangRefuse: plan({kind: "none", act: "fight", count: 0, beat: "look_at_owner", target: "brown-bear"}),
    foxToWater: plan({kind: "goto", act: "go_to", place: "water", engine: true}),
    foxSpin: plan({kind: "routine", act: "spin", asked: 6, count: 6}),
    stay: plan({kind: "stay", act: "groom"}),
    spinTen: plan({kind: "routine", act: "spin", asked: 10, count: 10})
};

class Sink implements ReplaySink {
    async orderResult(): Promise<SinkAnswer> {
        return {ok: true, outcome: "done", replay: "ready"};
    }
}

function world(extra: Partial<RoomOptions> = {}) {
    const clock = new FakeClock();
    const epochBase = clock.ms - 5000;
    const store = new MemoryStore(clock.now);
    store.ordersOn = true;
    for (const [id, slug] of Object.entries(RF_SLUGS)) store.addAnimal({id, slug, zone: "grassland", area: null, island: "wild", enclosure: null, owners: [OWNER[id]]});
    const engine = new FakeEngine(store);
    const written: ReplayWritten[] = [];
    const rec = new OrderRecorder({island: "wild", sink: new Sink(), envAt: () => ({ark_day: 412.5, weather: {kind: "clear", cloud: 0.15, rain: 0, wind: 0.2, fog: 0, storm: 0}}), onWritten: (w) => written.push(w)});
    const homeOf = (facts: AnimalFacts, a: Abilities) => ({...REPLAY_FIXTURE_HOME, r: homeRadius(a)});
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase, homeOf, orders: true, orderRecorder: rec, ...extra});
    // (Every pose the room accepts, by session; `corruptEvery`: a teleport every n-th pose, which the validator refuses.)
    const accepted = new Map<string, Accepted[]>();
    const r = room as unknown as {takePose: (s: {id: string; motion: {last: Accepted}}, wire: PoseMessage, now: number, client: unknown) => boolean};
    const orig = r.takePose.bind(room);
    let n = 0;
    let corruptEvery = 0;
    r.takePose = (s, wire, now, client) => {
        n++;
        const w = corruptEvery > 0 && n % corruptEvery === 0 ? {...wire, x: wire.x + 30} : wire;
        const ok = orig(s, w, now, client);
        if (ok) accepted.set(s.id, [...(accepted.get(s.id) ?? []), {...s.motion.last}]);
        return ok;
    };
    return {clock, store, room, written, accepted, corrupt: (every: number) => (corruptEvery = every)};
}

let nextOrder = 7000;
function order(store: MemoryStore, animalId: string, p: OrderPlan, o: {decision?: OrderDecision; layer?: "engine" | "scene"} = {}): string {
    const orderId = String(nextOrder++);
    const c: Omit<OrderClaim, "nonce" | "slot" | "slotRank" | "speciesProfileId"> = {orderId, userId: OWNER[animalId], animalId, island: "wild", decision: o.decision ?? "accept", layer: o.layer ?? (p.engine ? "engine" : "scene"), plan: p};
    store.ordersWaiting.push(c);
    return orderId;
}

async function launch(room: Room, clock: FakeClock) {
    clock.advance(AUTOPILOT_POLL_MS);
    room.tick();
    await settle(20);
}

async function run(room: Room, clock: FakeClock, seconds: number, until?: () => boolean) {
    for (let i = 0; i < seconds * 10; i++) {
        clock.advance(100);
        room.tick();
        await settle(1);
        if (until?.()) return;
    }
}

async function wait(list: ReplayWritten[], n: number): Promise<void> {
    for (let i = 0; i < 600 && list.length < n; i++) await new Promise((r) => setTimeout(r, 5));
    if (list.length < n) throw new Error(`waited for ${n} replay file(s), got ${list.length}`);
}

/** The files, each with the poses its room accepted. Deterministic (a fake clock; the order ids restart each call). */
export async function makeOrderReplays(): Promise<ReplayFixture[]> {
    nextOrder = 7000;
    const out: ReplayFixture[] = [];
    // 1. The herd's alarm: a zebra calls with a lion, another zebra, a deer and a hare on their own orders near it (its cast).
    {
        const w = world();
        order(w.store, RF.ZEBRA, RF_PLANS.zebraAlarm);
        order(w.store, RF.LION, RF_PLANS.stay);
        order(w.store, RF.ZEBRA2, RF_PLANS.stay);
        order(w.store, RF.DEER, RF_PLANS.stay);
        order(w.store, RF.HARE, RF_PLANS.stay);
        order(w.store, RF.FOX, RF_PLANS.foxSpin);
        await launch(w.room, w.clock);
        const zebraSession = w.room.sessionFor(RF.ZEBRA)!.id;
        await run(w.room, w.clock, 90, () => w.room.sessionCount() === 0);
        await wait(w.written, 6);
        const one = w.written.find((x) => x.file?.animal === RF.ZEBRA)!;
        out.push({name: "zebra_alarm_cast", written: one, sessionId: zebraSession, accepted: w.accepted.get(zebraSession) ?? []});
    }
    // 2. The zebra spins, gets dizzy and gives up at 5 (its judged partial).
    {
        const w = world();
        order(w.store, RF.ZEBRA, RF_PLANS.zebraSpinDizzy, {decision: "partial"});
        await launch(w.room, w.clock);
        const s = w.room.sessionFor(RF.ZEBRA)!.id;
        await run(w.room, w.clock, 60, () => w.room.sessionCount() === 0);
        await wait(w.written, 1);
        out.push({name: "zebra_spin_dizzy", written: w.written[0], sessionId: s, accepted: w.accepted.get(s) ?? []});
    }
    // 3. The orangutan refuses to fight a bear: its refusal beat only.
    {
        const w = world();
        order(w.store, RF.ORANG, RF_PLANS.orangRefuse, {decision: "refuse"});
        await launch(w.room, w.clock);
        const s = w.room.sessionFor(RF.ORANG)!.id;
        await run(w.room, w.clock, 30, () => w.room.sessionCount() === 0);
        await wait(w.written, 1);
        out.push({name: "orangutan_refuses", written: w.written[0], sessionId: s, accepted: w.accepted.get(s) ?? []});
    }
    // 4. The fox walks to water. (Its start "on the far side of the island" was never one: it was put at its zone's middle, a few steps
    // from the lake. An order finds its animal where it is drawn now, and from there no water is in reach in time.)
    {
        const w = world();
        order(w.store, RF.FOX, RF_PLANS.foxToWater);
        await launch(w.room, w.clock);
        const s = w.room.sessionFor(RF.FOX)!.id;
        await run(w.room, w.clock, 190, () => w.room.sessionCount() === 0);
        await wait(w.written, 1);
        out.push({name: "fox_walks_to_water", written: w.written[0], sessionId: s, accepted: w.accepted.get(s) ?? []});
    }
    // 4b. The zebra spins ten times, past 20 s: the file keeps its first 3 s and its last 17 s (a cut).
    {
        const w = world();
        order(w.store, RF.ZEBRA, RF_PLANS.spinTen);
        await launch(w.room, w.clock);
        const s = w.room.sessionFor(RF.ZEBRA)!.id;
        await run(w.room, w.clock, 120, () => w.room.sessionCount() === 0);
        await wait(w.written, 1);
        out.push({name: "zebra_spin_ten_cut", written: w.written[0], sessionId: s, accepted: w.accepted.get(s) ?? []});
    }
    // 5. The fox's spin, cut short when its owner takes over (interrupted: steered); the validator refusing a teleport every 13th pose.
    {
        const w = world();
        w.corrupt(13);
        order(w.store, RF.FOX, RF_PLANS.spinTen);
        await launch(w.room, w.clock);
        const s = w.room.sessionFor(RF.FOX)!.id;
        await run(w.room, w.clock, 4);
        const link = new FakeLink();
        const lid = w.room.connect(link);
        link.room = w.room;
        link.clientId = lid;
        w.room.message(lid, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "3.6.0"}));
        const minted = await w.store.mint(USER_A, RF.FOX, "wild", TEST_KEY);
        if (minted.ok) await sendControl(w.room, lid, link, minted.ticket, {x: REPLAY_FIXTURE_HOME.x, y: 0.5, z: REPLAY_FIXTURE_HOME.z, yaw: 0, mode: "ground"});
        await wait(w.written, 1);
        out.push({name: "fox_spin_taken_over", written: w.written[0], sessionId: s, accepted: w.accepted.get(s) ?? []});
    }
    return out;
}

/**
 * Animal Bond live autopilot (lane bond-live): what N autopilot sessions cost the room's tick, in process, with the real
 * Room, mover and validator on the test island (`GridTerrain`) and the memory store. No network, no database.
 *
 *   npx tsx scripts/ark-autopilot-bench.mts [--sessions 50] [--seconds 30]
 *
 * It reports the tick's mean ms with N sessions walking and with none (the difference is the autopilot's), the
 * per-session µs a tick, and the bytes one watcher in view received per second.
 */

import {homeRadius, Room} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {AUTOPILOT_POLL_MS} from "@/ark-control/autopilot";
import {FakeClock, FakeEngine, FakeLink, GridTerrain, TEST_KEY} from "@/lib/ark-control-fixtures";

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1] ?? "");
const N = Number(args.get("sessions") ?? 50);
const SECONDS = Number(args.get("seconds") ?? 20);
const hex = (n: number, w: number) => n.toString(16).padStart(w, "0");
const uuid = (kind: number, i: number) => `00000000-0000-4000-8${hex(kind, 3)}-${hex(i, 12)}`;

async function bench(n: number) {
    const clock = new FakeClock();
    const store = new MemoryStore(clock.now);
    store.autopilotOn = true;
    const engine = new FakeEngine(store);
    const room = new Room({island: "wild", terrain: new GridTerrain("wild"), ticketKey: TEST_KEY, store, engine, now: clock.now, epochBase: clock.ms - 5000, autopilot: true, maxControllers: 400, log: process.env.BENCH_LOG ? (m: string) => console.error(m) : undefined,
        // (Each one's home ~25 m from any water on the test island (lake round (−20, −20), sea past x 30), so a fox walks
        // ~35 s: live through most of the window.)
        homeOf: (f, a) => {
            const i = parseInt(f.id.slice(-12), 16);
            return {x: -5 + (i % 5) * 5, z: -42 - Math.floor(i / 5) * 2, r: homeRadius(a)};
        }});
    for (let i = 0; i < n; i++) {
        const animal = uuid(1, i);
        const user = uuid(2, i);
        store.addAnimal({id: animal, slug: "red-fox", zone: "grassland", area: null, island: "wild", enclosure: null, owners: [user]});
        store.autopilotWaiting.push({intentId: uuid(3, i), intent: "go_to_water", userId: user, animalId: animal, island: "wild"});
    }
    const watcher = new FakeLink();
    const id = room.connect(watcher);
    room.message(id, JSON.stringify({t: "hello", proto: 2, island: "wild", tier: "high", client: "web", appVersion: "bench"}));
    room.message(id, JSON.stringify({t: "view", x: -10, z: -30, r: 200}));
    // (Start them: the room claims at most 5 a poll and 20 at once by design; the bench lifts nothing, so it polls until they are in.)
    for (let k = 0; k < 400 && room.sessionCount() < Math.min(n, 20); k++) {
        clock.advance(AUTOPILOT_POLL_MS);
        room.tick();
        for (let j = 0; j < 30; j++) await new Promise((r) => setImmediate(r));
    }
    const live = room.sessionCount();
    const before = {ms: room.counters.tickMs, ticks: room.counters.ticks, bytes: room.counters.bytesOut};
    let sessionTicks = 0;
    for (let t = 0; t < SECONDS * 10; t++) {
        sessionTicks += room.sessionCount();
        clock.advance(100);
        room.tick();
        await new Promise((r) => setImmediate(r));
    }
    const ticks = room.counters.ticks - before.ticks;
    return {live, liveAtEnd: room.sessionCount(), sessionTicks, ticks, totalMs: room.counters.tickMs - before.ms, tickMs: (room.counters.tickMs - before.ms) / ticks, bytesPerS: (room.counters.bytesOut - before.bytes) / SECONDS, rss: process.memoryUsage().rss};
}

const none = await bench(0);
const some = await bench(N);
// (Per session-tick: the extra tick time over the ticks with no session, shared by the sessions live on each tick.)
const perSessionUs = ((some.totalMs - none.tickMs * some.ticks) * 1000) / Math.max(some.sessionTicks, 1);
console.log(JSON.stringify({sessionsAsked: N, sessionsLive: some.live, sessionsLiveAtEnd: some.liveAtEnd, meanLive: +(some.sessionTicks / some.ticks).toFixed(1), tickMsNone: +none.tickMs.toFixed(4), tickMsWith: +some.tickMs.toFixed(4), perSessionUsPerTick: +perSessionUs.toFixed(1), corePerSession: +((perSessionUs * 10) / 1e6).toFixed(6), watcherBytesPerS: Math.round(some.bytesPerS), rssMb: Math.round(some.rss / 1e6)}, null, 1));

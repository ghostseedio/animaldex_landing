// Local recording only (not shipped): the real room (kept orders on) and the real judge, on a memory store with a made-up
// account. No database, no engine-live (the session check passes from the store's own animal), no model call.
import {readFileSync, createReadStream, existsSync, statSync} from "node:fs";
import {createServer} from "node:http";
import {connect} from "node:net";
import {join, extname} from "node:path";
import {Gate} from "../../ark-control/ws";
import {EgressMeter} from "../../ark-control/meter";
import {ControlApp} from "../../ark-control/app";
import {Room, type Store} from "@/ark-control/room";
import {MemoryStore} from "@/ark-control/memory-store";
import {noEngine, type EngineClient} from "@/ark-control/engine";
import {Atlas} from "@/ark-control/terrain";
import {configureIsland, type IslandId} from "@/ark-control/islands";
import {abilitiesOf} from "@/ark-control/species";
import {townIndoors} from "@/ark-control/indoors-town";
import {townTanks} from "@/ark-control/water-tanks-town";
import {townKeptPlace} from "@/ark-control/kept-place";
import {decodeAtlas, homeOf as atlasHomeOf} from "@/ark-scene/positions/positions";
import positionsAtlasV2 from "@/ark-scene/positions/atlas.json";
import {judgeOrder} from "../../../first-choice-ios/supabase/functions/_shared/ark-will/judge.ts";
import {temperamentOf} from "../../../first-choice-ios/supabase/functions/_shared/ark-will/hash.ts";
import {chipOrderOf} from "../../../first-choice-ios/supabase/functions/_shared/ark-orders/chip-order.ts";
import {vocabularyOf} from "../../../first-choice-ios/supabase/functions/_shared/ark-orders/acts.ts";
import {buildOrder} from "../../../first-choice-ios/supabase/functions/_shared/ark-orders/turn.ts";
import {handleArkOrderHints, resetArkOrderHintsCache} from "../../../first-choice-ios/supabase/functions/ark-order-hints/handler.ts";
import {CAST, USER, fixture} from "./fixture";

const [atlasDir, siteDir, port] = [process.argv[2], process.argv[3], Number(process.argv[4] ?? 8793)];
const key = Buffer.alloc(32, 7).toString("base64");
const log = (l: string) => process.stdout.write(`${new Date().toISOString()} ${l}\n`);
const snapshot = fixture();

const memory = new MemoryStore(Date.now);
memory.ordersOn = true;
for (const c of Object.values(CAST)) {
    const row = snapshot.animals.find((a) => a.id === c.id)!;
    memory.addAnimal({id: c.id, slug: c.slug, zone: row.zone as never, area: c.area as never, island: c.area ? "town" : "wild", enclosure: c.enclosure, owners: [USER], slot: row.slot ?? null, slot_rank: row.slot_rank ?? null, species_profile_id: row.species_profile_id} as never);
}
const engine: EngineClient = {
    ...noEngine,
    sessionCheck: async (r) => {
        const a = memory.animals.get(r.animalId);
        if (!a) return {ok: false, code: "not_now"};
        return {ok: true, until: 0, move: abilitiesOf(a.slug).move, slug: a.slug, zone: a.zone, area: a.area, enclosure: a.enclosure, hunter: null, court: false, moves: []};
    }
};
const positions = decodeAtlas(positionsAtlasV2 as never);
const rooms = new Map<IslandId, Room>();
for (const island of ["wild", "town"] as const) {
    const terrain = Atlas.fromBytes(new Uint8Array(readFileSync(join(atlasDir, `atlas-${island}.bin`))));
    configureIsland(island, {half: terrain.half});
    if (island === "town") {
        terrain.indoors = townIndoors();
        terrain.tanks = townTanks(terrain.open);
    }
    const cancels = new Map();
    rooms.set(island, new Room({island, terrain, ticketKey: key, store: memory as Store, engine, now: Date.now, epochBase: Date.now(), orders: true, orderPollMs: 1000, keptPlace: townKeptPlace, autopilotCancels: cancels, autopilotHome: (claim, facts) => {
        if (claim.slot === null) return null;
        const h = atlasHomeOf(positions, {island, zone: facts.zone, slug: facts.slug, speciesId: claim.speciesProfileId ?? "", slot: claim.slot, rank: claim.slotRank ?? 0});
        return h ? {x: h.x, z: h.z} : null;
    }, log}));
}
const app = new ControlApp({rooms, gate: new Gate({origins: [`http://127.0.0.1:${port}`], allowNoOrigin: true, maxSockets: 50, perAddress: 50}), meter: new EgressMeter({}), capAlert: null, trustRealIp: false, statsToken: null, stamp: "local-recording", idleMs: 3_600_000, dev: null, health: () => ({engine: true, store: true}), extraStats: () => ({}), log} as never);
await app.listen(port + 1, "127.0.0.1");
app.start();

let next = 9000;
/** What the database would answer for one made-up animal; its put gives the order to the real room. */
const given = new Map<string, Array<{act: string; decision: string; request: string}>>();
function localAdmin(c: (typeof CAST)[keyof typeof CAST]) {
    const kind = `00000000-0000-4000-8000-0000000000f${Object.values(CAST).indexOf(c)}`;
    const answers: Record<string, (args: any) => unknown> = {
        ark_orders_allowed: () => true,
        first_story_on: () => true,
        ark_kept_orders_allowed: () => true,
        user_age_band: () => "adult",
        app_feature_enabled: () => false,
        voyage_animal_now_v1: () => null,
        server_texts: () => ({locale: "en", texts: {}}),
        apply_animal_order_trust_v1: () => ({ok: true}),
        ark_order_moment_put_v1: () => ({ok: true, story: false}),
        voyage_animal_orders_state_v1: () => {
            const had = given.get(c.id) ?? [];
            return {ok: true, animal_id: c.id, ark_day: 1, last_order_at: had.length ? new Date().toISOString() : null, trust: {trust: 0.6}, recent: {}, orders: had.map((o) => ({act: o.act, decision: o.decision, reasons: [], status: "pending"}))};
        },
        voyage_chat_self_facts_v2: () => ({enabled: true, aboard: true, animal_id: c.id, kind_species_profile_id: kind, species: c.slug, status: "alive", age: {ark_days: 30, stage: "adult"}, place: {island: c.area ? "town" : "wild", zone: "grassland", ...(c.area ? {area: c.area, kept: true} : {})}}),
        voyage_animal_order_put_v1: (a) => {
            const had = given.get(c.id) ?? [];
            if (had.some((o) => o.request === a.p_request)) return {ok: true, replay: true, layer: "scene", engine_on: true, effective_ark_day: 1};
            given.set(c.id, [{act: a.p_act, decision: a.p_decision, request: a.p_request}, ...had]);
            memory.ordersWaiting.push({orderId: String(++next), userId: USER, animalId: c.id, island: c.area ? "town" : "wild", decision: a.p_decision, layer: "scene", plan: a.p_plan, reportUnshown: true, askedMs: Date.now(), ...(c.area ? {kept: true} : {})} as never);
            return {ok: true, replay: false, layer: "scene", engine_on: true, effective_ark_day: 1};
        }
    };
    return {
        rpc: async (fn: string, args: unknown) => (answers[fn] ? {data: answers[fn](args), error: null} : {data: null, error: {message: `none ${fn}`}}),
        from: () => ({select: () => ({in: async () => ({data: [], error: null}), eq: () => ({maybeSingle: async () => ({data: {model_slug: c.slug}})})})})
    };
}
const TYPES: Record<string, string> = {".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".glb": "model/gltf-binary", ".webp": "image/webp", ".wasm": "application/wasm", ".ktx2": "image/ktx2", ".png": "image/png"};
const pages = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/api/ark/voyage") return void res.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify(snapshot));
    if (url.pathname === "/api/feature-flags") return void res.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify({flags: {ark_arrival_scene: true}}));
    if (url.pathname === "/api/ark/live-config") return void res.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify({reachable: true, on: true, allowed: true}));
    // (Measurement: any snapshot animal does the act asked, the judge passed by; wild only.)
    if (url.pathname === "/force") {
        const row = snapshot.animals.find((a) => a.model_slug === url.searchParams.get("animal") && a.island === "wild")!;
        const act = url.searchParams.get("act")!;
        if (!memory.animals.has(row.id)) memory.addAnimal({id: row.id, slug: row.model_slug, zone: row.zone as never, area: null as never, island: "wild", enclosure: null, owners: [USER], slot: row.slot ?? null, slot_rank: row.slot_rank ?? null, species_profile_id: row.species_profile_id} as never);
        const orderId = String(++next);
        memory.ordersWaiting.push({orderId, userId: USER, animalId: row.id, island: "wild", decision: "accept", layer: "scene", plan: {kind: act === "jump" ? "routine" : "stay", act, asked: 1, count: 1, give_up_at: null, engine: false}} as never);
        return void res.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify({orderId, id: row.id}));
    }
    // (The apps' first choice: the real ark-order-hints handler over this memory store. The card's id says which animal: its last digit.)
    if (url.pathname === "/functions/v1/ark-order-hints") {
        let body = "";
        req.on("data", (d) => (body += d));
        req.on("end", async () => {
            const asked = JSON.parse(body || "{}");
            const c = [CAST.wild, CAST.house, CAST.farm, CAST.zoo][Number(String(asked.capture_id ?? "").slice(-1)) || 0];
            resetArkOrderHintsCache();
            const answer = await handleArkOrderHints(new Request("http://x/", {method: "POST", headers: {Authorization: "Bearer local"}, body: JSON.stringify({...asked, species_profile_id: undefined})}), {admin: localAdmin(c) as never, userIdForToken: async () => USER});
            const text = await answer.text();
            log(`hints ${c.slug} ${body.slice(0, 160)} -> ${text.slice(0, 400)}`);
            res.writeHead(answer.status, {"content-type": "application/json"}).end(text);
        });
        return;
    }
    if (url.pathname === "/again") { given.clear(); return void res.writeHead(200).end("ok"); }
    if (url.pathname === "/order") {
        const c = CAST[url.searchParams.get("who") as keyof typeof CAST];
        const chip = url.searchParams.get("chip") ?? "act.spin";
        const vocabulary = vocabularyOf(c.slug);
        const raw = chipOrderOf(chip, vocabulary, chip.replace(/^act\./, ""));
        if (!raw || !vocabulary) return void res.writeHead(400).end(JSON.stringify({error: "no such chip", ids: vocabulary?.ids}));
        const zone = vocabulary.species.zone;
        const state = {energy: 1, hunger: 0.1, stage: "adult", steered: false, dormant: false, asleep: false, zone, hunters_here: false, predators_near: [], kin_near: 0};
        const d = judgeOrder(buildOrder(raw, zone), {...vocabulary.profile, animal_id: c.id, temperament: temperamentOf(c.id)} as never, state as never, {trust: 0.6, false_alarms: 0, true_alarms: 0, harmful: 0, false_streak: 0, gained_today: 0} as never, {orders_today: 0, refusals_today: 0}, 1);
        const orderId = String(++next);
        log(`judge ${c.slug} ${chip}: ${d.decision} ${JSON.stringify(d.plan)} ${d.reasons.join(",")}`);
        if (url.searchParams.get("dry") !== "1") {
            memory.ordersWaiting.push({orderId, userId: USER, animalId: c.id, island: c.area ? "town" : "wild", decision: d.decision, layer: "scene", plan: d.plan, reportUnshown: true, askedMs: Date.now(), ...(c.area ? {kept: true} : {})} as never);
        }
        return void res.writeHead(200, {"content-type": "application/json"}).end(JSON.stringify({orderId, decision: d.decision, plan: d.plan, reasons: d.reasons, unshown: memory.ordersUnshown}));
    }
    const path = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/\.\./g, "");
    const file = path.startsWith("/ark/") ? join(process.cwd(), "public", path) : join(siteDir, path);
    if (!existsSync(file) || statSync(file).isDirectory()) return void res.writeHead(404).end();
    res.writeHead(200, {"content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store"});
    createReadStream(file).pipe(res);
});
// (The embed connects to the page's own host, as production behind nginx: passed on to the room.)
pages.on("upgrade", (req, socket, head) => {
    const room = connect(port + 1, "127.0.0.1", () => {
        const headers = req.rawHeaders.reduce((out, v, i) => (i % 2 ? `${out}${v}\r\n` : `${out}${v}: `), "");
        room.write(`GET /v1/live${(req.url ?? "").replace(/^[^?]*/, "")} HTTP/1.1\r\n${headers}\r\n`);
        room.write(head);
        socket.pipe(room).pipe(socket);
    });
    room.on("error", () => socket.destroy());
    socket.on("error", () => room.destroy());
});
pages.listen(port, "127.0.0.1", () => log(`recording server: page http://127.0.0.1:${port}/ room ws://127.0.0.1:${port + 1}/v1/live`));

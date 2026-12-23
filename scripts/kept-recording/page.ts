// Local recording only (not shipped): the real Ark scene, watching the local room; one button gives the order.
import {mountArchipelago} from "@/ark-scene/islands/archipelago";
import {GOLDEN_TIMES} from "@/ark-scene/golden-shots";
import {orderDrawn, remoteAt, withOrderLean} from "@/ark-scene/control/scene-watch";
import {abilitiesOf} from "@/ark-control/species";
import {CAST, fixture} from "./fixture";

const MODELS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const ICONS = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/animals/";
const params = new URLSearchParams(location.search);
const who = (params.get("who") ?? "house") as keyof typeof CAST;
const snapshot = fixture();
const cast = CAST[who];
const island = cast.area ? "town" : "wild";
const $ = (id: string) => document.getElementById(id)!;
$("who").textContent = `${{wild: "Wild", house: "House", farm: "Farm", zoo: "Zoo"}[who]} ${cast.name.toLowerCase()}`;

const handle = mountArchipelago($("ark"), {snapshot, modelBase: MODELS, iconUrl: (s: string) => ICONS + encodeURIComponent(s) + ".webp", live: {url: `ws://127.0.0.1:${Number(location.port) + 1}/v1/live`}, openOn: island, hours: params.get("night") ? GOLDEN_TIMES.night : GOLDEN_TIMES.day} as never);

const api = {
    ready: false,
    result: null as null | {startedMs: number | null; decision: string},
    trace: [] as number[][],
    async setup() {
        await handle.mounted();
        const t0 = performance.now();
        while (!handle.attached() && performance.now() - t0 < 240_000) await new Promise((r) => setTimeout(r, 250));
        await handle.crossTo(island as never, {select: cast.id, closeUp: true});
        while (!handle.locate(cast.id) && performance.now() - t0 < 300_000) await new Promise((r) => setTimeout(r, 250));
        handle.follow(cast.id);
        if (!params.get("m")) handle.watchLive?.(true);
        api.ready = true;
        ($("go") as HTMLButtonElement).disabled = false;
    },
    async order() {
        const button = $("go") as HTMLButtonElement;
        button.disabled = true;
        button.classList.add("tapped");
        const t0 = performance.now();
        let last = handle.locate(cast.id)!.yaw!;
        let turned = 0;
        let moved: number | null = null;
        let total = 0;
        let prev = last;
        const sample = () => {
            const at = handle.locate(cast.id) as unknown as {x: number; y: number; z: number; yaw: number} | null;
            if (at) {
                total += Math.atan2(Math.sin(at.yaw - prev), Math.cos(at.yaw - prev));
                prev = at.yaw;
                api.trace.push([Math.round(performance.now() - t0), +total.toFixed(2), +at.x.toFixed(2), +at.y.toFixed(2), +at.z.toFixed(2)]);
            }
            if (performance.now() - t0 < 9000) requestAnimationFrame(sample);
        };
        sample();
        const tick = () => {
            const yaw = handle.locate(cast.id)?.yaw ?? last;
            turned += Math.atan2(Math.sin(yaw - last), Math.cos(yaw - last));
            last = yaw;
            if (moved === null && Math.abs(turned) > 0.6) moved = performance.now() - t0;
            $("clock").textContent = `${(((moved ?? performance.now() - t0)) / 1000).toFixed(1)} s`;
            $("state").textContent = moved === null ? "waiting for first movement" : "tap to first movement";
            if (moved === null && performance.now() - t0 < 30_000) requestAnimationFrame(tick);
            else api.result!.startedMs = moved;
        };
        const answer = await (await fetch(`/order?who=${who}&chip=${params.get("chip") ?? "act.spin"}`)).json();
        api.result = {startedMs: null, decision: answer.decision};
        $("decision").textContent = `judge: ${answer.decision}`;
        tick();
    }
};
(window as unknown as {__rec: typeof api; __handle: unknown}).__rec = api;
(window as unknown as {__handle: unknown}).__handle = handle;
// Measurement only: an animal held on one open spot and drawn as the watcher draws a held order (act null: just held).
let spot: {x: number; z: number} | null = null;
(window as unknown as {__puppet: unknown}).__puppet = (id: string, slug: string, act: string | null) => {
    const h = handle as unknown as {setRemotePuppet(id: string, p: unknown): void; groundAt(x: number, z: number): number; locate(id: string): {x: number; z: number} | null};
    spot ??= {x: h.locate(cast.id)!.x, z: h.locate(cast.id)!.z};
    const at = remoteAt({x: spot.x, z: spot.z, y: h.groundAt(spot.x, spot.z), yaw: 0.9, speed: 0, mode: "ground", clip: "idle", roll: 0} as never, {x: 0, z: 0});
    const order = act ? ({id: "1", kind: "stay", act, beat: "acts", at: Date.now(), n: 1} as never) : null;
    const length = Math.max(abilitiesOf(slug).D, 0.03);
    h.setRemotePuppet(id, {id, live: true, at: () => (order ? withOrderLean(at, orderDrawn(order, slug, Date.now()).lean, length) : at), clips: () => (order ? orderDrawn(order, slug, Date.now()).clips : null)});
};
$("go").addEventListener("click", () => void api.order());
void api.setup();

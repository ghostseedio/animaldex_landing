/**
 * One recorded event played in the 3D Ark for the person (`/ark/moment/<event>`): the Ark's own replay shot
 * (`ark-scene/replay/shot.ts`, the clips' cinematic camera) in real time, from the event's own record, with no
 * controls and no blood. It stops on its last frame, the world held still (the scene's photo mode).
 */

import type {ArkEventReplay} from "@/ark-scene/replay/event-replay";
import type {ArkSceneHandle, ArkSnapshot} from "@/ark-scene/types";
import {arkIslandSnapshot, arkTwoIslands} from "@/lib/ark-islands";
import {arkChooseWorlds, arkWildIslandFor} from "@/ark-scene/islands/wild-default";
import {survivalMomentModelled, survivalMomentOver, survivalMomentSeen} from "@/lib/survival-moment";

/** The longest the person waits for the first picture before the words-and-icons card takes over (ms). */
const MOST_WAIT_MS = 45_000;
/** Neighbours of the act drawn with it: enough for a living place, few enough for a phone to load. */
const NEIGHBOURS = 12;
/** A phone too slow to draw the shot: past this much real time (ms) the card takes over. */
const MOST_PLAY_MS = 30_000;
/** Frames drawn before the shot starts. */
const WARM_FRAMES = 30;

export type ArkMomentPlayer = {dispose: () => void};

export async function playArkMoment(options: {
    host: HTMLElement;
    replay: ArkEventReplay;
    snapshot: ArkSnapshot;
    modelBase: string;
    iconUrl: (slug: string) => string;
    onStart: () => void;
    onEnd: () => void;
    /** It can't be shown in 3D (no model, too slow, the Ark's layers did not act it): the card instead. */
    onFail: (why: string) => void;
}): Promise<ArkMomentPlayer> {
    const {host, replay, snapshot} = options;
    const began = Date.now();
    let disposed = false;
    let handle: ArkSceneHandle | null = null;
    let end: (() => void) | null = null;
    const globals = globalThis as {__arkBlood?: boolean};
    const blood = globals.__arkBlood;
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        end?.();
        handle?.dispose();
        host.replaceChildren();
        globals.__arkBlood = blood;
    };

    const manifest = await fetch(`${options.modelBase}/manifest.json`).then((response) => (response.ok ? response.json() : null)).catch(() => null);
    const slugs = replay.cast.map((member) => member.record.model_slug);
    if (!survivalMomentModelled(manifest, slugs)) {
        options.onFail("no_model");
        return {dispose};
    }

    const two = arkTwoIslands(snapshot);
    const town = two && replay.cast.some((member) => member.record.island === "town");
    const wildIsland = two ? arkChooseWorlds(snapshot.world_layout) : arkWildIslandFor(snapshot.world_layout);
    if (two && wildIsland !== "v1") (await import("@/ark-scene/world")).setArkWorld(wildIsland);
    await (await import("@/ark-scene/gpu/load-ports")).arkGpuReady();
    const [{mountArk}, {createArkReplayShot}] = await Promise.all([import("@/ark-scene"), import("@/ark-scene/replay/shot")]);
    const townScene = town ? await (await import("@/ark-scene/islands/scene")).loadTownScene({tier: "low", animals: arkIslandSnapshot(snapshot, "town").animals}) : null;
    if (disposed) return {dispose};

    const zones = new Set(replay.cast.map((member) => member.record.zone));
    const cast = new Set(replay.cast.map((member) => member.record.id));
    const near = (two ? arkIslandSnapshot(snapshot, "wild").animals : snapshot.animals).filter((animal) => !cast.has(animal.id) && zones.has(animal.zone)).slice(0, NEIGHBOURS);
    const animals = [...snapshot.animals.filter((animal) => cast.has(animal.id)), ...near];

    globals.__arkBlood = false;
    handle = mountArk(host, {
        snapshot: {...snapshot, animals},
        modelBase: options.modelBase,
        iconUrl: options.iconUrl,
        soundBase: null,
        ...(townScene ? {island: townScene, wildAnimals: animals} : {})
    });
    const scene = handle;
    // The act's own models first (that is the wait); everyone else gets a moment more, then arrives as they arrive.
    const inTime = await Promise.race([
        scene.preload(slugs.filter((slug): slug is string => Boolean(slug))).then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), MOST_WAIT_MS - (Date.now() - began)))
    ]);
    const settled = Date.now() + 1500;
    while (!disposed && scene.loading() && Date.now() < settled) await new Promise((resolve) => setTimeout(resolve, 60));
    if (disposed) return {dispose};
    console.info(`[survival] the moment's cast was in after ${Date.now() - began} ms`);
    if (!inTime) {
        options.onFail("slow");
        dispose();
        return {dispose};
    }

    const make = () => createArkReplayShot({handle: scene, replay, aspect: () => (host.clientHeight ? host.clientWidth / host.clientHeight : 9 / 16), lead: 1.5, look: "cinematic"});
    const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
    const draw = async (run: ReturnType<typeof make>, frames: number) => {
        for (let i = 0; i < frames && !disposed; i++) {
            const view = run.step(0, 0);
            if (view) scene.setView(view);
            await frame();
        }
    };
    // A rehearsal nobody sees: the act's shaders compile, which can take seconds on a phone, and the pinned clock runs
    // on through them. It is thrown away, and the shot that is watched starts at its own moment.
    const rehearsal = make();
    end = () => rehearsal.end();
    rehearsal.begin();
    await draw(rehearsal, WARM_FRAMES);
    if (disposed) return {dispose};
    rehearsal.end();
    const shot = make();
    end = () => shot.end();
    shot.begin();
    await draw(shot, 3);
    if (disposed) return {dispose};
    shot.settle();
    // Clip time is counted in frames drawn (none longer than a quarter of a second), so a stall never skips the act.
    let t = 0;
    let last = performance.now();
    let first = true;
    const start = last;
    const step = () => {
        if (disposed) return;
        const at = performance.now();
        if (at - start > MOST_PLAY_MS) {
            options.onFail("too_slow_to_play");
            dispose();
            return;
        }
        const dt = Math.min((at - last) / 1000, 0.25);
        last = at;
        t += dt;
        const view = shot.step(t, dt);
        if (view) scene.setView(view);
        if (first) {
            first = false;
            options.onStart();
        }
        if (survivalMomentOver(t, shot.report().keyAt, shot.doneAt())) {
            const report = shot.report();
            console.info(`[survival] the moment: ${Math.round(t * 10) / 10} s, acted ${report.acted}, told at ${report.keyAt}, ${report.reason ?? ""} ${report.notes.join("; ")}`);
            // (`acted` is only said once the whole act is over, minutes of feeding later: its telling moment is enough.)
            if (report.reason !== null || (!report.acted && report.keyAt === null) || !survivalMomentSeen(report.seen)) {
                options.onFail(report.reason ?? (report.keyAt === null ? "not_acted" : "not_seen"));
                dispose();
                return;
            }
            scene.photo?.()?.enter();
            options.onEnd();
            return;
        }
        requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    return {dispose};
}

import assert from "node:assert/strict";
import test from "node:test";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {intelProfile} from "@/ark-scene/intelligence-profile";
import {ReactiveLayer, type ReactiveInput, type ReactiveWorld, type SharedPose} from "@/ark-scene/reactive";
import type {ArkContextCall} from "@/lib/ark-call-context";

// Lane CALLS: the context calls the reactive layer starts (wild animals and the steered one).

function animal(id: string, slug: string, x: number, z: number, extra: Omit<Partial<ReactiveInput>, "shared"> & {shared?: Partial<SharedPose>} = {}): ReactiveInput {
    const b = behaviourProfile(slug);
    const length = extra.length ?? Math.min(Math.max(0.35 * Math.cbrt(Math.max(b.size ?? 20, 1)) ** 1.4, 0.2), 3);
    const {shared, ...rest} = extra;
    return {
        id,
        slug,
        plan: intelProfile(slug).plan,
        length,
        size: b.size,
        speed: b.speed,
        dominance: b.dominance,
        social: b.social,
        diet: b.diet,
        intel: intelProfile(slug),
        asleep: false,
        acting: false,
        adult: true,
        ...rest,
        shared: {x, y: 0, z, yaw: 0, moving: false, aloft: false, doing: "forage", ...(shared ?? {})}
    };
}

function world(now: number, extra: Partial<ReactiveWorld> = {}): ReactiveWorld {
    return {now, dt: 1 / 30, hours: 10, night: 0, weather: {rain: 0, wind: 0.2, windDirection: 0, fog: 0, storm: 0}, camera: {x: 0, y: 2, z: -20}, ...extra};
}

type Heard = {t: number; id: string} & ArkContextCall;
/** `seconds` at 30 fps; every call started, with its time. */
function calls(inputs: ReactiveInput[], seconds: number, opts: {world?: Partial<ReactiveWorld>; move?: (inputs: ReactiveInput[], t: number) => void} = {}): Heard[] {
    const layer = new ReactiveLayer({tier: "high"});
    const heard: Heard[] = [];
    for (let k = 0; k < seconds * 30; k++) {
        const t = 1000 + k / 30;
        opts.move?.(inputs, t);
        const out = layer.step(inputs, world(t, opts.world));
        for (const v of layer.callsNow()) heard.push({t, ...v});
        // The output carries the wild ones' calls too.
        for (const v of layer.callsNow()) if (!inputs.find((i) => i.id === v.id)?.steered) assert.deepEqual(out.get(v.id)?.voice?.type, v.type);
    }
    return heard;
}
const of = (heard: Heard[], id: string, type?: string) => heard.filter((h) => h.id === id && (!type || h.type === type));

test("calls: a predator perceived: the alarm (a meerkat, a roe deer's bark), more pressing the closer, the aerial one for a raptor in the air", () => {
    const ground = calls([animal("m1", "meerkat", 0, 0), animal("m2", "meerkat", 1.5, 0), animal("lynx", "eurasian-lynx", 0, 9, {shared: {moving: true, doing: "walk"}})], 6);
    const alarm = of(ground, "m1", "alarm")[0] ?? of(ground, "m2", "alarm")[0];
    assert.ok(alarm, "a meerkat calls the alarm at a lynx");
    assert.ok(!alarm.aerial);
    const raptor = calls([animal("m1", "meerkat", 0, 0), animal("eagle", "martial-eagle", 2, 6, {shared: {aloft: true, y: 12, doing: "fly", moving: true}})], 6);
    const aerial = of(raptor, "m1", "alarm")[0];
    assert.ok(aerial?.aerial, "the call for a raptor in the air is the aerial one");
    // The roe deer's text names its bark at a disturbance: it barks (the stored intelligence alone did not say so).
    const deer = calls([animal("d1", "roe-deer", 0, 0), animal("wolf", "eurasian-wolf", 0, 12, {shared: {moving: true, doing: "walk"}})], 8);
    assert.ok(of(deer, "d1", "alarm").length >= 1, "a roe deer barks at a wolf");
    const near = calls([animal("d1", "roe-deer", 0, 0), animal("wolf", "eurasian-wolf", 0, 5, {shared: {moving: true, doing: "walk"}})], 4);
    assert.ok(of(near, "d1", "alarm")[0].urgency > of(deer, "d1", "alarm")[0].urgency, "closer: more pressing");
    // At most one alarm every 8 s per animal, alarms listed first.
    const long = calls([animal("m1", "meerkat", 0, 0), animal("lynx", "eurasian-lynx", 0, 10, {shared: {moving: true, doing: "walk"}})], 20);
    const times = of(long, "m1", "alarm").map((h) => h.t);
    for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] > 8);
});

test("calls: a rival of its kind in earshot hears the place is held, at the kind's rate (a robin's song, a lion's roar)", () => {
    const robins = calls([animal("r1", "european-robin", 0, 0, {sex: "male"}), animal("r2", "european-robin", 9, 0, {sex: "male"})], 60);
    const songs = of(robins, "r1", "territorial").length;
    assert.ok(songs >= 4 && songs <= 9, `a robin countersings its rival 6–10 times a minute (got ${songs})`);
    assert.equal(of(calls([animal("r1", "european-robin", 0, 0, {sex: "male"}), animal("r2", "european-robin", 9, 0, {sex: "female"})], 20), "r1", "territorial").length, 0, "no rival in a mate (in season it courts her instead)");
    const lions = calls([animal("l1", "african-lion", 0, 0, {sex: "male", inSeason: true}), animal("l2", "african-lion", 18, 0, {sex: "male", inSeason: true})], 60);
    assert.equal(of(lions, "l1", "territorial").length, 1, "a lion roars at a rival male once in the minute");
    // Not a young one, not out of earshot.
    assert.equal(of(calls([animal("r1", "european-robin", 0, 0, {sex: "male", adult: false}), animal("r2", "european-robin", 9, 0, {sex: "male"})], 20), "r1").length, 0);
    assert.equal(of(calls([animal("r1", "european-robin", 0, 0, {sex: "male"}), animal("r2", "european-robin", 60, 0, {sex: "male"})], 20), "r1").length, 0);
});

test("calls: a stag in the rut calls to a hind near; a lost young one calls and its mother answers", () => {
    const rut = calls([animal("stag", "red-deer", 0, 0, {sex: "male", inSeason: true}), animal("hind", "red-deer", 8, 0, {sex: "female", inSeason: true})], 30);
    assert.ok(of(rut, "stag", "courtship").length >= 1, "the stag calls");
    assert.equal(of(rut, "hind", "courtship").length, 0, "the calling sex is the male");
    assert.equal(of(calls([animal("stag", "red-deer", 0, 0, {sex: "male", inSeason: false}), animal("hind", "red-deer", 8, 0, {sex: "female"})], 30), "stag", "courtship").length, 0, "out of season: no courtship calls");
    const family = calls([animal("mum", "meerkat", 0, 0, {sex: "female"}), animal("pup", "meerkat", 12, 0, {parentId: "mum", adult: false, length: 0.15})], 30);
    assert.ok(of(family, "pup", "contact").length >= 3, "the lost pup keeps calling");
    assert.ok(of(family, "mum", "contact").length >= 1, "its mother answers");
    const together = calls([animal("mum", "meerkat", 0, 0, {sex: "female"}), animal("pup", "meerkat", 0.8, 0, {parentId: "mum", adult: false, length: 0.15})], 30);
    assert.equal(of(together, "pup", "contact").length, 0, "beside its mother: quiet");
});

test("calls: silent while it freezes, runs or stalks, and in a storm", () => {
    // A stalking hunter never calls.
    const hunt = calls([animal("lynx", "eurasian-lynx", 0, 0, {sex: "male"}), animal("d1", "roe-deer", 0, 14)], 20);
    assert.equal(of(hunt, "lynx").length, 0);
    // A downpour: no songs.
    const wet = calls([animal("r1", "european-robin", 0, 0, {sex: "male"}), animal("r2", "european-robin", 9, 0, {sex: "male"})], 30, {world: {weather: {rain: 0.95, wind: 0.5, windDirection: 0, fog: 0, storm: 0.6}}});
    assert.equal(of(wet, "r1").length, 0);
    // Asleep: nothing.
    assert.equal(of(calls([animal("r1", "european-robin", 0, 0, {sex: "male", asleep: true}), animal("r2", "european-robin", 9, 0, {sex: "male"})], 20), "r1").length, 0);
});

test("calls: the steered animal calls when it meets others, and its alarm is heard by its kind", () => {
    // A steered robin at a rival: it sings.
    const song = calls([animal("me", "european-robin", 0, 0, {sex: "male", steered: true, acting: true}), animal("r2", "european-robin", 9, 0, {sex: "male"})], 30);
    assert.ok(of(song, "me", "territorial").length >= 2, "the steered robin sings at its rival");
    assert.ok(of(song, "r2", "territorial").length >= 2, "and the rival sings back");
    // A steered meerkat with a lynx coming: it calls the alarm, and the meerkat beside it hears it and reacts.
    const layer = new ReactiveLayer({tier: "high"});
    const inputs = [animal("me", "meerkat", 0, 0, {steered: true, acting: true}), animal("m2", "meerkat", 6, 0), animal("lynx", "eurasian-lynx", -14, 0, {shared: {moving: true, doing: "walk"}})];
    let mine: ArkContextCall | null = null;
    let reacted = false;
    for (let k = 0; k < 120; k++) {
        const t = 1000 + k / 30;
        inputs[2].shared.x = -14 + k * 0.08;
        const out = layer.step(inputs, world(t));
        mine ??= layer.callsNow().find((v) => v.id === "me") ?? null;
        if (mine && out.get("m2")?.action && out.get("m2")!.action !== "scan" && out.get("m2")!.alarmed > 0) reacted = true;
    }
    assert.equal(mine?.type, "alarm", "the steered meerkat calls the alarm");
    assert.ok(layer.recentAlarms().some((a) => a.caller === "me"));
    assert.ok(reacted, "its group mate reacts");
    // A kind with no calls at all stays silent, steered or not.
    assert.equal(calls([animal("me", "acorn-barnacle", 0, 0, {steered: true, acting: true}), animal("b2", "acorn-barnacle", 1, 0)], 10).length, 0);
});

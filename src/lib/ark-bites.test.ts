import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {biteActs, biteItems, biteText, swatActs, swatByHand} from "@/ark-scene/live/bite-lines";
import {BITE_FEED, BITE_FROM, BITE_LAND, BITE_PROBE, biteEngorged, bitePhase, bitePlan, bitePoseAt, hostReaction, LiveBites, SWAT_FALL, SWAT_LIE, swatMove, swatPlan, swatRest, type BiteBody} from "@/ark-scene/live-bites";
import type {ActPose} from "@/ark-scene/acts";
import {lookStateOf, lookStateSpecies, regionMask, stateTarget, stepStrength} from "@/ark-scene/look-state";
import {planArkEventReplay} from "@/ark-scene/replay/event-replay";
import {arkReplayText} from "@/ark-scene/replay/text";
import {arkActStart} from "@/lib/ark-act-hold";
import {arkLiveTextOf} from "@/ark-scene/live/controller";
import {radialSpeed, whineDoppler, whineHz, whineLevel, WHINE_HEARD} from "@/lib/ark-whine";

/**
 * BLOOD MEALS, the scene side (coordinator 70, mosquito brief items 4 and 6): the record's `blood_meal` row said in every
 * language, acted at its own second (she flies in, probes, feeds and swells red, flies off heavier; her host reacts
 * once), her whine at her wingbeat near the camera, and a past line replayed.
 */

const MOSQ = "ae0dee7b-b4cf-439e-ba20-b274c52c5280";
const id = (n: number) => `0000b17e-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const animal = (n: number, name: string, slug: string, species: string) => ({id: id(n), name, model_slug: slug, species_profile_id: species, zone: "town", island: "town", status: "present", arrived_at: "2026-12-01T00:00:00Z", origin: "arrived", generation: 0, slot: n, slot_rank: 0, activity: "diurnal"});
const AT = "2026-12-05T10:00:00Z";
const T = Date.parse(AT) / 1000 - 40;
const row = (n: number, more: Record<string, unknown> = {}) => ({id: n, kind: "blood_meal", at: AT, ark_day: 300, animal: animal(1, "Yellow Fever Mosquito", "mosquito", MOSQ), other: animal(2, "Grey Wagtail", "grey-wagtail", "556cf04e-41c0-455b-ad59-679f22536999"), t: T, hostSpecies: "556cf04e-41c0-455b-ad59-679f22536999", species: "Yellow Fever Mosquito", species_profile_id: MOSQ, ...more});

test("a blood meal's row: acted at its own second, said as its own line, in every language", () => {
    const acts = biteActs({events: [row(7)]}, 0);
    assert.equal(acts.length, 1);
    assert.deepEqual({...acts[0], t0: 0}, {key: "blood_meal:7", mosquito: id(1), host: id(2), mosquitoSlug: "mosquito", hostSlug: "grey-wagtail", t0: 0, moment: T});
    assert.equal(acts[0].t0, arkActStart(Date.parse(AT) / 1000, T, "blood_meal:7"));
    // (An older read's payload moment; a row naming one animal twice, or none: nothing acted.)
    assert.equal(biteActs([row(8, {t: undefined, payload: {t: T}})], 0)[0].t0, arkActStart(Date.parse(AT) / 1000, T, "blood_meal:8"));
    assert.equal(biteActs([row(9, {other: animal(1, "x", "mosquito", MOSQ)})], 0).length, 0);
    assert.equal(biteActs([row(9)], Date.parse(AT) + 1).length, 0, "none older than from");
    const items = biteItems([row(7)], 0, () => false);
    assert.equal(items[0].say, "bloodMeal");
    assert.equal(items[0].id, "event:7");
    assert.equal(biteItems([row(7)], 0, (k) => k === "event:7").length, 0);
    assert.equal(biteText({say: "bloodMeal", animal: "Yellow Fever Mosquito", other: "Human"}, arkLiveTextOf(null)), "A Yellow Fever Mosquito bit a Human");
    assert.equal(biteText({say: "courting", animal: "x"}, arkLiveTextOf(null)), null);
    // Every language's line names both, nothing else to fill.
    const dirs = [path.join(process.cwd(), "src/data/locales"), path.join(process.cwd(), "src/data/locales/ark")];
    let n = 0;
    for (const dir of dirs) for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
        const json = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
        const live = json?.ark?.live ?? json?.live;
        if (!live || typeof live.courting !== "string") continue;
        assert.equal(typeof live.bloodMeal, "string", `${file}: bloodMeal`);
        assert.ok(live.bloodMeal.includes("{aAnimal}") && live.bloodMeal.includes("{aOther}"), `${file}: ${live.bloodMeal}`);
        assert.deepEqual(live.bloodMeal.match(/\{[a-zA-Z]+\}/g)!.sort(), ["{aAnimal}", "{aOther}"], file);
        n++;
    }
    assert.ok(n >= 45, `${n} languages`);
});

const mosquito: BiteBody = {x: 3, y: 0.4, z: 2, yaw: 0, length: 0.006, height: 0.004};
const wagtail: BiteBody = {x: 0, y: 0, z: 0, yaw: 1, length: 0.19, height: 0.1};

test("her bite: in, probing for the cited time, feeding (an estimate) as she fills, off heavier", () => {
    const plan = bitePlan({seed: "blood_meal:7", mosquito, host: wagtail, hostSlug: "grey-wagtail", hostBody: "b"});
    assert.deepEqual(plan, bitePlan({seed: "blood_meal:7", mosquito, host: wagtail, hostSlug: "grey-wagtail", hostBody: "b"}), "pure");
    const probe = plan.probed - plan.landed;
    const feed = plan.fed - plan.probed;
    assert.ok(probe >= BITE_PROBE[0] && probe <= BITE_PROBE[1] && probe >= 15 && probe <= 56, `probing ${probe} s: Chagas 2014's 15-56 s`);
    assert.ok(feed >= BITE_FEED[0] && feed <= BITE_FEED[1] && feed >= 60 && feed <= 180, `feeding ${feed} s: 1-3 min on the screen`);
    assert.ok(plan.landed > 3 && plan.landed < 20);
    // A low spot: the lower flank or a leg, never the back.
    assert.ok(Math.abs(plan.spot.phi) > 1.6 && Math.abs(plan.spot.phi) < 2.3, `phi ${plan.spot.phi}`);
    assert.equal(bitePhase(plan, 1), "approach");
    assert.equal(bitePhase(plan, plan.landed - 0.5), "land");
    assert.equal(bitePhase(plan, plan.landed + 1), "probe");
    assert.equal(bitePhase(plan, plan.fed - 1), "feed");
    assert.equal(bitePhase(plan, plan.fed + 0.5), "lift");
    assert.equal(bitePhase(plan, plan.fed + 3), "leave");
    assert.equal(bitePhase(plan, plan.seconds + 1), null);
    // Full only as she feeds.
    assert.equal(biteEngorged(plan, plan.probed - 1), 0);
    assert.ok(Math.abs(biteEngorged(plan, (plan.probed + plan.fed) / 2) - 0.5) < 1e-9);
    assert.equal(biteEngorged(plan, plan.fed + 2), 1);
    // On the coat (k 1) while probing and feeding; landing and lifting between; flying her own point else.
    const at = (t: number) => bitePoseAt(plan, t, wagtail, id(2))!;
    assert.equal(at(1).bite!.k, 0);
    assert.equal(at(1).state, "fly");
    const landing = at(plan.landed - 0.7).bite!.k;
    assert.ok(landing > 0 && landing < 1);
    assert.equal(at(plan.landed + 2).bite!.k, 1);
    assert.equal(at(plan.landed + 2).state, "eat");
    assert.equal(at(plan.fed - 5).bite!.host, id(2));
    const lifting = at(plan.fed + 0.6).bite!;
    assert.ok(lifting.k > 0 && lifting.k < 1 && lifting.engorged === 1);
    // Heavier: she dips under the weight as she leaves (biostor 9144), then goes home.
    const top = wagtail.y + wagtail.height * 0.6;
    assert.ok(at(plan.fed + 1.1).base < top - 0.08, "a dip first");
    const end = at(plan.seconds);
    assert.ok(Math.hypot(end.x - mosquito.x, end.z - mosquito.z) < 0.05 && Math.abs(end.base - mosquito.y) < 0.05, "back where her day had her");
    // From far: she comes in from BITE_FROM m along the same line.
    const far = bitePlan({seed: "s", mosquito: {...mosquito, x: 40, z: 0}, host: wagtail, hostSlug: "grey-wagtail", hostBody: "b"});
    assert.ok(Math.abs(Math.hypot(far.from.x, far.from.z) - BITE_FROM) < 1e-9);
});

test("her host reacts once by its kind: a person swats, a cow flicks its tail, a dog snaps round, a horse's skin twitches, a bird preens", () => {
    assert.equal(hostReaction("human", null).state, "swipe");
    assert.equal(hostReaction("holstein-friesian-cattle", "m").state, "tail_wave");
    assert.equal(hostReaction("shetland-pony", "m").state, "shake");
    assert.equal(hostReaction("labrador-retriever", "m").state, "groom");
    assert.equal(hostReaction("grey-wagtail", "b").state, "groom");
    const plan = bitePlan({seed: "k", mosquito, host: wagtail, hostSlug: "grey-wagtail", hostBody: "b"});
    assert.ok(plan.react && plan.react.at > plan.landed && plan.react.at + plan.react.seconds < plan.fed, "while she feeds");
});

test("the layer: acts her and her host's one reaction from the record's step, hands both back at the end", () => {
    type E = {id: string; act: ActPose | null};
    const ents = new Map<string, E>([[id(1), {id: id(1), act: null}], [id(2), {id: id(2), act: null}]]);
    const layer = new LiveBites<E>({
        find: (i) => ents.get(i) ?? null,
        at: (e) => (e.id === id(1) ? mosquito : wagtail),
        slug: (e) => (e.id === id(1) ? "mosquito" : "grey-wagtail"),
        body: (slug) => (slug === "grey-wagtail" ? "b" : "i"),
        canReact: () => true,
        setAct: (e, pose) => {
            e.act = pose;
        },
        busy: () => false
    });
    const [rec] = biteActs([row(7)], 0);
    layer.addBites([rec, rec]);
    assert.equal(layer.size, 1);
    layer.step(rec.t0 - 1);
    assert.equal(ents.get(id(1))!.act, null, "nothing before its step");
    layer.step(rec.t0 + 1);
    assert.equal(ents.get(id(1))!.act?.state, "fly");
    const d = layer.debug()[0];
    layer.step(rec.t0 + d.react!.at + 0.1);
    assert.equal(ents.get(id(2))!.act?.state, "groom");
    assert.deepEqual(layer.pins().sort(), [id(1), id(2)].sort());
    layer.step(rec.t0 + d.react!.at + d.react!.seconds + 0.2);
    assert.equal(ents.get(id(2))!.act, null, "the host back to its day");
    assert.equal(ents.get(id(1))!.act?.bite?.k, 1);
    layer.step(rec.t0 + d.seconds! + 1);
    assert.equal(ents.get(id(1))!.act, null);
    assert.equal(layer.size, 0);
});

test("her abdomen fills red: the mosquito's act look, never said, slow to fade", () => {
    const spec = lookStateOf("mosquito")!.state!;
    assert.equal(spec.trigger.kind, "act");
    assert.ok(!lookStateSpecies().some(([slug]) => slug === "mosquito"), "not a catalogue row (look-states.json is built)");
    assert.equal(stateTarget(spec.trigger, {month: 1, sex: "female", block: null, alarmed: 0, beat: null, act: 0.7}), 0.7);
    assert.equal(stateTarget(spec.trigger, {month: 1, sex: "female", block: null, alarmed: 0, beat: null}), 0);
    assert.ok(stepStrength("act", 0, 1, 0.5) >= 1 - 1e-9, "follows her meal at once");
    assert.ok(stepStrength("act", 1, 0, 30) > 0.5, "still red half a minute after");
    // Red over her abdomen (the back half), not her head (+z).
    const tone = spec.tone!;
    assert.ok(tone.colour![0] > 0.5 && tone.colour![1] < 0.15);
    assert.equal(regionMask([0, 0.07, -0.23], tone.region), 1);
    assert.equal(regionMask([0, 0.15, 0.05], tone.region), 0, "not the thorax");
    assert.equal(regionMask([0.12, 0, -0.2], tone.region), 0, "not a leg");
    assert.equal(regionMask([0, 0.02, 0.2], tone.region), 0);
    assert.ok(spec.swell && spec.swell.push > 0);
});

test("her whine: her wingbeat (Ae. aegypti about 400 Hz, Cator 2009), louder near, higher coming, lower going", () => {
    assert.ok(Math.abs(whineHz(MOSQ) - 400) < 1e-9);
    for (const seed of [0, 0.3, 1]) {
        const hz = whineHz("other", seed);
        assert.ok(hz >= 400 && hz <= 600, `${hz}`);
    }
    assert.ok(whineDoppler(400, -0.5) > 400 && whineDoppler(400, 0.5) < 400);
    assert.ok(whineDoppler(400, 0.5) > 380, "a semitone or so, not a siren");
    assert.equal(whineLevel(0.1), 1);
    assert.ok(whineLevel(1) < whineLevel(0.5));
    assert.equal(whineLevel(WHINE_HEARD + 0.1), 0);
    assert.equal(radialSpeed(1, 1.5, 1), 0.5);
    assert.equal(radialSpeed(1, 2, 0), 0);
});

test("a past bite replays: the mosquito and her host, the live row's own act and line", () => {
    const now = Date.parse("2026-12-06T00:00:00Z");
    const replay = planArkEventReplay(7, {events: [row(7)]}, null, {now});
    assert.equal(replay.kind, "bite");
    assert.deepEqual(replay.cast.map((m) => [m.role, m.record.id]), [["subject", id(1)], ["host", id(2)]]);
    assert.equal(replay.feed.bites?.[0].key, "blood_meal:7");
    assert.equal(replay.t0, replay.feed.bites?.[0].t0);
    const text = arkReplayText(replay, null, "en");
    assert.ok(JSON.stringify(text).includes("A Yellow Fever Mosquito bit a Grey Wagtail"), JSON.stringify(text));
});

const swatRow = (n: number, phase: "approach" | "feeding", t: number, more: Record<string, unknown> = {}) => ({...row(n), kind: "swatted", t, hostSpecies: undefined, payload: {phase, t, hostSpecies: "h"}, other: animal(3, "Human", "human", "hum"), ...more});

test("SWATTED: the record's swat, its phase and moment; the host's blow by its kind", () => {
    const [sw] = swatActs({events: [swatRow(11, "feeding", T + 30), row(7)]}, 0);
    assert.equal(sw.key, "swatted:11");
    assert.equal(sw.phase, "feeding");
    assert.equal(sw.moment, T + 30);
    assert.equal(sw.host, id(3));
    assert.equal(sw.animal?.id, id(1), "her record, for her body");
    assert.equal(sw.t0, arkActStart(Date.parse(AT) / 1000, T + 30, "swatted:11"));
    assert.equal(swatActs([swatRow(12, "approach", T, {payload: undefined, phase: "approach"})], 0)[0].phase, "approach", "on the row as the read sends it");
    assert.equal(swatActs([row(7)], 0).length, 0, "a bite is not a swat");
    assert.ok(swatByHand("human") && !swatByHand("grey-wagtail"));
    assert.equal(swatMove("human", "m").state, "swipe");
    assert.equal(swatMove("domestic-cattle", "m").state, "tail_wave");
    assert.equal(swatMove("grey-wagtail", "b").state, "strike", "a bird's snap");
    assert.equal(swatMove("horse", "m").state, "shake", "a skin twitch");
    assert.equal(swatMove("samoyed", "m").state, "strike", "a dog by its breed's name");
});

test("SWATTED: a feeding swat ends her meal in the blow, she falls and lies on her back; an approach is cut short before she lands", () => {
    const human: BiteBody = {x: 0, y: 0, z: 0, yaw: 0.4, length: 0.5, height: 1.7};
    const plan = bitePlan({seed: "blood_meal:7", mosquito, host: human, hostSlug: "human", hostBody: "m"});
    const fed = swatPlan(plan, {key: "swatted:11", phase: "feeding", after: 30}, "human", "m");
    const sw = fed.swat!;
    assert.equal(sw.at, plan.landed + 30);
    assert.ok(sw.at < plan.fed, "inside her meal");
    assert.equal(fed.seconds, sw.at + SWAT_FALL + SWAT_LIE);
    assert.equal(sw.move.state, "swipe");
    assert.ok(sw.move.at < sw.at && sw.move.at + sw.move.seconds > sw.at, "the blow lands within the move");
    assert.equal(bitePoseAt(fed, sw.at - 0.1, human, id(3))?.state, "eat");
    const hit = bitePoseAt(fed, sw.at + 0.01, human, id(3))!;
    assert.equal(hit.dead, true);
    assert.ok(hit.bite!.k > 0.9, "still at her spot as the blow lands");
    assert.equal(bitePoseAt(fed, sw.at + 0.3, human, id(3))!.bite!.k, 0, "off the coat");
    assert.equal(bitePhase(fed, sw.at + 0.5), "fall");
    const lying = bitePoseAt(fed, sw.at + SWAT_FALL + 5, human, id(3))!;
    const rest = swatRest(fed, sw, human);
    assert.equal(bitePhase(fed, sw.at + SWAT_FALL + 5), "dead");
    assert.deepEqual([lying.x, lying.z, lying.base, lying.roll], [rest.x, rest.z, human.y, Math.PI], "on her back on the ground under her host");
    assert.ok(Math.hypot(rest.x - human.x, rest.z - human.z) < 0.6, "at her host's feet");
    assert.equal(biteEngorged(fed, sw.at + 10), biteEngorged(plan, sw.at), "as full as she was");
    assert.ok(biteEngorged(fed, sw.at) > 0 && biteEngorged(fed, sw.at) < 1);
    // A bite's own reaction after the blow: none.
    assert.ok(!fed.react || fed.react.at + fed.react.seconds < sw.move.at);
    // Approach: never landed, never fed.
    const app = swatPlan(plan, {key: "swatted:12", phase: "approach"}, "grey-wagtail", "b");
    assert.ok(app.swat!.at < plan.landed && app.swat!.at > plan.landed - BITE_LAND);
    assert.equal(biteEngorged(app, app.swat!.at + 1), 0);
    assert.equal(app.swat!.move.state, "strike");
    for (let t = 0; t < app.seconds; t += 0.5) assert.notEqual(bitePhase(app, t), "probe");
});

test("SWATTED, the layer: a feeding swat joins its bite (the host's blow, her fall); an approach swat is its own act; her body's place for her death", () => {
    type E = {id: string; act: ActPose | null};
    const human: BiteBody = {x: 0, y: 0, z: 0, yaw: 0.4, length: 0.5, height: 1.7};
    const ents = new Map<string, E>([[id(1), {id: id(1), act: null}], [id(3), {id: id(3), act: null}], [id(4), {id: id(4), act: null}]]);
    const layer = new LiveBites<E>({
        find: (i) => ents.get(i) ?? null,
        at: (e) => (e.id === id(3) ? human : mosquito),
        slug: (e) => (e.id === id(3) ? "human" : "mosquito"),
        body: () => "m",
        canReact: () => true,
        setAct: (e, pose) => {
            e.act = pose;
        },
        busy: () => false
    });
    const [bite] = biteActs([row(7, {other: animal(3, "Human", "human", "hum")})], 0);
    const [sw] = swatActs([swatRow(11, "feeding", T + 30)], 0);
    layer.addBites([bite]);
    layer.addSwats([sw, sw]);
    assert.equal(layer.size, 1, "one act: her bite, ended by the swat");
    layer.step(bite.t0 + 1);
    const d = layer.debug()[0];
    assert.equal(d.swatKey, "swatted:11");
    assert.equal(d.swatAt, d.landed! + 30);
    layer.step(bite.t0 + d.swatMove!.at + 0.05);
    assert.equal(ents.get(id(3))!.act?.state, "swipe", "the hand comes down");
    layer.step(bite.t0 + d.swatAt! + 0.6);
    assert.equal(ents.get(id(1))!.act?.dead, true);
    const rest = layer.swatRestOf(id(1))!;
    assert.equal(rest.at, bite.t0 + d.swatAt! + SWAT_FALL);
    assert.equal(rest.base, human.y);
    layer.step(bite.t0 + d.seconds! + 1);
    assert.equal(ents.get(id(1))!.act, null);
    assert.equal(layer.size, 0);
    // An approach swat, no bite row: her own act, cut short.
    const [ap] = swatActs([swatRow(12, "approach", T)], 0);
    layer.addSwats([ap]);
    layer.step(ap.t0 + 0.5);
    const a = layer.debug()[0];
    assert.equal(a.key, "swatted:12");
    assert.ok(a.swatAt! < a.landed!);
    // A swat read before its bite: the bite takes it on when it comes.
    const later = new LiveBites<E>({find: (i) => ents.get(i) ?? null, at: (e) => (e.id === id(3) ? human : mosquito), slug: (e) => (e.id === id(3) ? "human" : "mosquito"), body: () => "m", canReact: () => true, setAct: () => {}, busy: () => false});
    later.addSwats([sw]);
    later.addBites([bite]);
    later.step(bite.t0 + 1);
    assert.deepEqual(later.debug().filter((x) => !x.over).map((x) => [x.key, x.swatKey, Math.round((x.swatAt! - x.landed!) * 1000) / 1000]), [["blood_meal:7", "swatted:11", 30]]);
});

test("SWATTED, heard: the blow's slap once as it lands, at its own moment; none when the act is first seen long after", () => {
    type E = {id: string; act: ActPose | null};
    const human: BiteBody = {x: 0, y: 0, z: 0, yaw: 0.4, length: 0.5, height: 1.7};
    const heard: Array<{at: number; swat: string; y: number}> = [];
    const make = () => {
        const ents = new Map<string, E>([[id(1), {id: id(1), act: null}], [id(3), {id: id(3), act: null}]]);
        return new LiveBites<E>({find: (i) => ents.get(i) ?? null, at: (e) => (e.id === id(3) ? human : mosquito), slug: (e) => (e.id === id(3) ? "human" : "mosquito"), body: () => "m", canReact: () => true, setAct: (e, p) => { e.act = p; }, busy: () => false, sound: (b) => heard.push(b)});
    };
    const [bite] = biteActs([row(7, {other: animal(3, "Human", "human", "hum")})], 0);
    const [sw] = swatActs([swatRow(11, "feeding", T + 30)], 0);
    const layer = make();
    layer.addBites([bite]);
    layer.addSwats([sw]);
    layer.step(bite.t0 + 1);
    const at = layer.debug()[0].swatAt!;
    layer.step(bite.t0 + at - 0.05);
    assert.equal(heard.length, 0);
    layer.step(bite.t0 + at + 0.02);
    layer.step(bite.t0 + at + 0.2);
    assert.equal(heard.length, 1);
    assert.equal(heard[0].swat, "slap");
    assert.equal(heard[0].at, (bite.t0 + at) * 1000);
    assert.equal(heard[0].y, human.y + human.height * 0.5);
    // (Seen first a while after the blow: no slap out of time.)
    const late = make();
    late.addBites([bite]);
    late.addSwats([sw]);
    late.step(bite.t0 + at + 3);
    assert.equal(heard.length, 1);
});

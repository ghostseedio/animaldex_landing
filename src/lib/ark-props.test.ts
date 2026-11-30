import assert from "node:assert/strict";
import test from "node:test";
import fixture from "@/ark-scene/fixtures/snapshot-v2.json";
import {decodeArkSnapshot} from "@/ark-scene/snapshot";
import {placeAnimals} from "@/ark-scene/placement";
import {forestFill, worldDecor} from "@/ark-scene/decor";
import {sampleGround} from "@/ark-scene/world";
import {breedingSeason, headNoun, presenceKey, propsPresence, speciesGroups} from "@/ark-scene/props/presence";
import {nestProfile} from "@/ark-scene/props/nest-kinds";
import {conditionsFromArkWeather, dawnBell, dewOf, stubConditions, withOverride} from "@/ark-scene/props/conditions";
import {caveSite, propsPoints} from "@/ark-scene/props/sampler";
import {buildAreas} from "@/ark-scene/props/areas";
import {buildHomes, buildWebs} from "@/ark-scene/props/homes";
import {LodBatch, PROPS_TIERS} from "@/ark-scene/props/kit";
import {propsFixture} from "@/ark-scene/props/golden-props";
import {BoxGeometry, MeshBasicMaterial} from "three";
import type {ArkAnimal} from "@/ark-scene/types";

const animal = (slug: string, zone: ArkAnimal["zone"], name = slug): ArkAnimal => ({id: `${slug}-1`, species_profile_id: slug, name, scientific_name: null, model_slug: slug, zone, arrived_at: "2026-11-01T00:00:00Z", brought_by: {label: "Voyager 1", named: false}, mine: false});

test("props presence: a home only for a species of its kind, read from the head noun", () => {
    assert.equal(headNoun("asian-honey-bee"), "bee");
    assert.equal(headNoun("honey-badger"), "badger");
    assert.equal(headNoun("golden-silk-orb-weaver"), "orb-weaver");
    assert.deepEqual(speciesGroups(animal("asian-honey-bee", "farm_garden")), ["bees"]);
    assert.deepEqual(speciesGroups(animal("honey-badger", "grassland")), ["den"]);
    assert.deepEqual(speciesGroups(animal("african-bush-elephant", "grassland")), []);
    assert.deepEqual(speciesGroups(animal("black-ant", "woodland")), ["ants"]);
    assert.deepEqual(speciesGroups(animal("golden-silk-orb-weaver", "rainforest")), ["spiders"]);
    assert.deepEqual(speciesGroups(animal("leaf-sheep-sea-slug", "coral_reef")), []);
    assert.deepEqual(speciesGroups(animal("mountain-beaver", "woodland")), []);
    assert.deepEqual(speciesGroups(animal("north-american-beaver", "river_lake")), ["beavers"]);
    assert.deepEqual(speciesGroups(animal("green-sea-turtle", "coral_reef")), ["sea_turtles"]);
    assert.deepEqual(speciesGroups(animal("eastern-slow-worm", "woodland")), []);
    assert.deepEqual(speciesGroups(animal("house-sparrow", "farm_garden")), ["birds"]);
    // A bird the noun list misses is a bird once its rig's plan is in.
    assert.deepEqual(speciesGroups(animal("common-tailorbird", "rainforest")), []);
    assert.deepEqual(speciesGroups(animal("common-tailorbird", "rainforest"), "bird"), ["birds"]);
    assert.equal(nestProfile(animal("house-sparrow", "farm_garden")).site, "eaves");
    assert.equal(nestProfile(animal("mallard", "river_lake")).site, "ground");
    assert.equal(nestProfile(animal("scarlet-macaw", "rainforest")).form, "hole");
    assert.equal(nestProfile(animal("golden-eagle", "mountains")).site, "cliff_ledge");
    assert.equal(nestProfile(animal("barn-owl", "farm_garden")).form, "barn");
    assert.equal(nestProfile(animal("emperor-penguin", "polar")).form, "none");
});

test("props presence: nests in the breeding season or with a clutch; eggs only from the server's clutch", () => {
    const snapshot = decodeArkSnapshot(fixture)!;
    // The fixture's Ark day 286 is autumn: only the rainforest's (it breeds most of the year), no turtle nest.
    const autumn = propsPresence(snapshot);
    assert.deepEqual(autumn.nests.map((nest) => nest.zone), ["rainforest"]);
    assert.equal(autumn.turtleNests.length, 0);
    assert.ok(autumn.groups.has("birds") && autumn.groups.has("rabbits") && autumn.groups.has("den") && autumn.groups.has("lair") && autumn.groups.has("sea_turtles"));
    assert.ok(!autumn.groups.has("bees") && !autumn.groups.has("beavers") && !autumn.groups.has("bats") && !autumn.groups.has("snails"));
    const spring = propsFixture(snapshot);
    const presence = propsPresence(spring);
    assert.ok(presence.nests.length >= 6, `${presence.nests.length} nests`);
    const mallard = presence.nests.find((nest) => nest.slug === "mallard")!;
    assert.equal(mallard.eggs, 6);
    assert.equal(mallard.profile.form, "down_bowl");
    assert.ok(mallard.sitter);
    assert.equal(presence.nests.find((nest) => nest.slug === "house-sparrow")?.eggs, 0);
    assert.ok(!presence.nests.some((nest) => nest.slug === "emperor-penguin"));
    assert.equal(presence.turtleNests[0]?.eggs, 9);
    for (const group of ["ants", "bees", "wasps", "termites", "spiders", "moths", "worms", "bats", "beavers", "snails"] as const) assert.ok(presence.groups.has(group), group);
    // The same Ark gives the same key; the decoder keeps only egg rows in known zones.
    assert.equal(presenceKey(propsPresence(spring)), presenceKey(presence));
    const decoded = decodeArkSnapshot({...fixture, nests: [{species_profile_id: "x", zone: "wetland", status: "egg", eggs: 3}, {species_profile_id: "y", zone: "moon", status: "egg"}, {species_profile_id: "z", zone: "wetland", status: "hatched"}]});
    assert.deepEqual(decoded?.nests?.map((row) => row.species_profile_id), ["x"]);
    assert.equal(breedingSeason("woodland", 120) > 0.8, true);
    assert.equal(breedingSeason("woodland", 300), 0);
    assert.ok(breedingSeason("rainforest", 10) > 0);
});

test("props conditions: dew at a still dawn, none at noon or in the wind; the clock's weather maps over", () => {
    assert.equal(dawnBell(12), 0);
    assert.ok(dawnBell(6.4) > 0.9);
    assert.ok(dewOf(6.4, 0.05, 0, 0) > 0.6);
    assert.equal(dewOf(6.4, 0.9, 0, 0), 0);
    assert.equal(stubConditions(13).dew, 0);
    const wet = conditionsFromArkWeather({rain: 0, wind: 0.1, windDirection: 1, fog: 0.4, wetness: 0.9, puddles: 0.7, cold: 0.3, mountainSnowCover: 0.2}, 6.5);
    assert.equal(wet.puddles, 0.7);
    assert.ok(wet.dew > 0.5);
    assert.equal(withOverride(wet, {wind: 1}).dew, 0);
});

test("props sampler: the cave (the sampler's place) is flat, open, on land; ledges come from the sampler, up is up, forward out of the cliff", () => {
    const site = caveSite();
    assert.ok(site.y > 1, `cave at ${site.y.toFixed(1)} m`);
    for (let a = 0; a < 8; a++) assert.ok(site.y - sampleGround(site.x + Math.cos(a) * 4.5, site.z + Math.sin(a) * 4.5).height < 0.6, "flat round the outcrop");
    const near = [...worldDecor(), ...forestFill()].filter((item) => item.kind !== "flower" && item.kind !== "leaf" && Math.hypot(item.x - site.x, item.z - site.z) < 6.5);
    assert.deepEqual(near.map((item) => item.kind), []);
    const ledges = propsPoints("ledge");
    assert.ok(ledges.filter((point) => point.zone === "mountains").length > 8);
    for (const ledge of ledges.filter((point) => point.host === "ground")) {
        assert.ok(ledge.normal.y > 0.99, "a ledge's up is up");
        assert.ok(ledge.forward && Math.abs(Math.atan2(ledge.forward.x, ledge.forward.z) - ledge.yaw) < 1e-6, "its yaw faces forward, out of the cliff");
    }
    // Deterministic.
    assert.deepEqual(propsPoints("ledge").slice(0, 3), propsPoints("ledge").slice(0, 3));
});

test("props build: the areas and every gated home build, the same for every viewer, capped per tier", () => {
    const areas = buildAreas(PROPS_TIERS.high);
    assert.ok(areas.batches.length > 8 && areas.pieces.length >= 3);
    const snapshot = propsFixture(decodeArkSnapshot(fixture)!);
    const places = placeAnimals(snapshot.animals);
    const presence = propsPresence(snapshot);
    const homes = buildHomes(presence, (id) => places.get(id) ?? null, PROPS_TIERS.high);
    for (const mark of ["ants", "beesHollow", "hiveBox", "turtleNest", "beaverLodge", "slimeWall", "warren", "web"]) assert.ok(homes.marks[mark], mark);
    assert.ok(homes.nests.length >= 5);
    // The mallard's nest: under the mallard when it stands on dry land; when the map has it swimming, on the nearest
    // dry bank (never in the water), a few strides from it.
    const mallard = homes.nests.find((nest) => nest.form === "down_bowl" && nest.sitter);
    assert.ok(mallard, "the mallard has its nest");
    const sitter = places.get(mallard.sitter!)!;
    const onLand = !sitter.water && !sitter.micro && !sitter.canopy && surfaceAt(sitter.x, sitter.z).waterDepth === 0;
    if (onLand) assert.ok(sitter.x === mallard.x && sitter.z === mallard.z, "a ground nest under its sitter");
    else assert.ok(Math.hypot(sitter.x - mallard.x, sitter.z - mallard.z) < 30, "a ground nest on the bank near its swimming sitter");
    assert.equal(surfaceAt(mallard.x, mallard.z).waterDepth, 0, "on dry ground");
    const again = buildHomes(presence, (id) => places.get(id) ?? null, PROPS_TIERS.high);
    assert.deepEqual(again.nests, homes.nests);
    const webs = buildWebs(homes.webs);
    assert.ok(webs.beads.length > 30);
    // Caps: the low tier draws a fraction of the high tier's, and fine detail not at all.
    const items = Array.from({length: 500}, (_, i) => ({x: i * 0.01, y: 0, z: 0, turn: 0, scale: 1}));
    const batch = new LodBatch("t", items, new BoxGeometry(), null, new MeshBasicMaterial(), {cap: 200});
    batch.setTier(PROPS_TIERS.high);
    batch.update(0, 0, 0);
    assert.equal(batch.drawn().near, 200);
    batch.setTier(PROPS_TIERS.low);
    batch.update(0, 0, 0);
    assert.equal(batch.drawn().near, Math.round(200 * PROPS_TIERS.low.density));
    const fine = new LodBatch("f", items, new BoxGeometry(), null, new MeshBasicMaterial(), {cap: 200, fine: true});
    fine.setTier(PROPS_TIERS.low);
    fine.update(0, 0, 0);
    assert.equal(fine.drawn().near, 0);
    batch.update(1000, 0, 0);
    assert.equal(batch.drawn().near, 0);
    areas.dispose();
    homes.dispose();
    again.dispose();
});

// MARK: - Nests by species, growing nests, sites, budget

import {eggLength, nestProfile as profileOf, nestRadius} from "@/ark-scene/props/nest-kinds";
import {nestSites, nestStage, registerNestSites, scheduledStage, seasonWindow, setNestStageSource, type NestSiteInfo} from "@/ark-scene/props/nest-growth";
import {eggGeometry, nestGeometry, STRAND_FORMS} from "@/ark-scene/props/nest-shapes";
import {buildCave} from "@/ark-scene/props/cave";
import {triangles} from "@/ark-scene/props/kit";
import {arkBody} from "@/ark-scene/stats";
import {allAttachPoints, place as namedPlace, surfaceAt} from "@/ark-scene/sampler";
import {COTTAGE} from "@/ark-scene/micro-decor";

test("props nests by species: the form, the site and the size follow the bird (a weaver's purse is not an eagle's eyrie)", () => {
    const weaver = profileOf(animal("village-weaver", "grassland"));
    const eagle = profileOf(animal("golden-eagle", "mountains"));
    assert.equal(weaver.form, "pendant");
    assert.equal(weaver.site, "branch_tip");
    assert.ok(weaver.colony > 1);
    assert.equal(eagle.form, "eyrie");
    assert.equal(eagle.site, "cliff_ledge");
    assert.ok(eagle.carriedOver > 0, "an eyrie is added to year after year");
    const size = (slug: string) => {
        const body = arkBody({model_slug: slug}, "bird");
        return nestRadius(profileOf(animal(slug, "grassland")), Math.max(body.metres * 1.35, body.display * 0.3));
    };
    assert.ok(size("golden-eagle") > 2.5 * size("village-weaver"), `eyrie ${size("golden-eagle").toFixed(2)} vs purse ${size("village-weaver").toFixed(2)}`);
    assert.ok(size("golden-eagle") > 0.7 && size("golden-eagle") < 1.6);
    const cases: Array<[string, ArkAnimal["zone"], string, string]> = [
        ["mallard", "river_lake", "down_bowl", "ground"],
        ["grey-heron", "wetland", "platform", "tree_top"],
        ["african-fish-eagle", "river_lake", "eyrie", "tree_top"],
        ["red-tailed-hawk", "woodland", "platform", "tree_top"],
        ["great-crested-grebe", "river_lake", "floating", "water_margin"],
        ["atlantic-puffin", "seashore", "burrow", "bank"],
        ["scarlet-macaw", "rainforest", "hole", "trunk_hole"],
        ["common-house-martin", "farm_garden", "mud_cup", "eaves"],
        ["barn-swallow", "farm_garden", "mud_cup", "eaves"],
        ["house-sparrow", "farm_garden", "ball", "eaves"],
        ["eurasian-wren", "woodland", "dome", "tree_fork"],
        ["american-flamingo", "wetland", "mound", "shore"],
        ["mute-swan", "river_lake", "mound", "water_margin"],
        ["herring-gull", "seashore", "scrape", "shore"],
        ["peregrine-falcon", "mountains", "scrape", "cliff_ledge"],
        ["common-guillemot", "seashore", "scrape", "cliff_ledge"],
        ["adelie-penguin", "polar", "pebbles", "ground"],
        ["ruby-throated-hummingbird", "woodland", "cup", "tree_fork"],
        ["australian-brush-turkey", "rainforest", "megapode", "ground"]
    ];
    for (const [slug, zone, form, site] of cases) {
        const profile = profileOf(animal(slug, zone));
        assert.equal(profile.form, form, slug);
        assert.equal(profile.site, site, slug);
    }
    assert.equal(profileOf(animal("common-cuckoo", "woodland")).form, "none");
    assert.equal(profileOf(animal("emperor-penguin", "polar")).form, "none");
    assert.equal(profileOf(animal("common-house-martin", "farm_garden")).closed, true);
    // An egg is about a tenth of its layer.
    assert.ok(eggLength(1) > 0.08 && eggLength(1) < 0.14);
});

test("props nest growth: nestStage(speciesId, siteId, t) is deterministic, grows through the season's start, is finished with eggs, and a recipe can drive it", () => {
    const site: NestSiteInfo = {speciesId: "heron", siteId: "leaf:decor1:0", slug: "grey-heron", zone: "wetland", form: "platform", position: {x: 0, y: 0, z: 0}, up: {x: 0, y: 1, z: 0}, radius: 0.6, sitter: null, eggs: 0, chicks: 0, buildDays: 5, carriedOver: 0};
    const [from, to] = seasonWindow("wetland");
    // Before the season: a finished nest if shown at all; in it before building starts: nothing yet.
    assert.equal(scheduledStage(site, from - 10), 1);
    assert.equal(scheduledStage(site, from + 0.001), 0);
    let previous = 0;
    let middle = false;
    for (let day = from; day <= from + 20; day += 0.25) {
        const stage = scheduledStage(site, day);
        assert.ok(stage >= previous - 1e-9, `never shrinks (day ${day})`);
        if (stage > 0.2 && stage < 0.8) middle = true;
        previous = stage;
    }
    assert.ok(middle, "it is seen half built");
    assert.equal(scheduledStage(site, from + 20), 1);
    assert.equal(scheduledStage(site, to - 1), 1);
    // A year later, the same day of the Ark's year: the same stage (the Ark year is 365 Ark days).
    assert.equal(scheduledStage(site, from + 3.3), scheduledStage(site, from + 3.3 + 365));
    // Eggs or chicks: finished. An eyrie starts from what is left of last year's.
    assert.equal(scheduledStage({...site, eggs: 3}, from + 0.5), 1);
    assert.ok(scheduledStage({...site, form: "eyrie", carriedOver: 0.65}, from + 0.001) >= 0.65);
    // Registered sites answer by ids; a recipe's source overrides, null falls back, eggs always win.
    registerNestSites([site, {...site, siteId: "leaf:decor2:0", eggs: 2}]);
    assert.equal(nestSites().length, 2);
    assert.equal(nestStage("heron", "leaf:decor1:0", from + 0.001), 0);
    try {
        setNestStageSource((speciesId, siteId, t) => (siteId === "leaf:decor1:0" ? Math.min((t - from) / 10, 1) : null));
        assert.equal(nestStage("heron", "leaf:decor1:0", from + 4), 0.4);
        assert.equal(nestStage("heron", "leaf:decor2:0", from + 4), 1);
        assert.equal(nestStage("unknown", "nowhere", from + 4), 1);
    } finally {
        setNestStageSource(null);
        registerNestSites([]);
    }
});

test("props nest shapes: every form carries its build order, grows base first, and stays within a phone's budget", () => {
    for (const form of STRAND_FORMS) {
        const geometry = nestGeometry(form, form === "down_bowl" ? "down" : "grass", {closed: form === "mud_cup"});
        const build = geometry.getAttribute("aBuild");
        assert.ok(build && build.count === geometry.getAttribute("position").count, form);
        let early = 0;
        let lowSum = 0;
        let lowCount = 0;
        let highSum = 0;
        let highCount = 0;
        for (let i = 0; i < build.count; i++) {
            const b = build.getX(i);
            assert.ok(b >= 0 && b <= 1, `${form} build ${b}`);
            if (b <= 0.5) early++;
            const y = geometry.getAttribute("position").getY(i);
            if (b < 0.3) {
                lowSum += y;
                lowCount++;
            } else if (b > 0.7) {
                highSum += y;
                highCount++;
            }
        }
        const share = early / build.count;
        assert.ok(share > 0.05 && share < 0.95, `${form}: ${(share * 100).toFixed(0)}% built by half way`);
        // Base first: what goes down early sits lower than what goes on last (a pendant hangs, so it is built from the top).
        if (lowCount && highCount && form !== "pendant" && form !== "ball" && form !== "dome" && form !== "floating" && form !== "scrape") assert.ok(lowSum / lowCount <= highSum / highCount + 0.05, `${form} grows from its base`);
        assert.ok(triangles(geometry) < 7000, `${form}: ${triangles(geometry)} triangles`);
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        assert.ok(Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) < 1.8, `${form} stays about its radius`);
    }
    // Eggs are smooth (not faceted pebbles): a triangle's corners have different normals.
    const egg = eggGeometry(0.06);
    const normal = egg.getAttribute("normal");
    assert.ok(Math.abs(normal.getY(0) - normal.getY(1)) + Math.abs(normal.getX(0) - normal.getX(1)) > 1e-4);
});

test("props nest sites: through the scenery sampler, on the right ground, the same for every viewer", () => {
    const snapshot = propsFixture(decodeArkSnapshot(fixture)!);
    const places = placeAnimals(snapshot.animals);
    const presence = propsPresence(snapshot);
    const homes = buildHomes(presence, (id) => places.get(id) ?? null, PROPS_TIERS.high);
    const forms = new Set(homes.nests.map((nest) => nest.form));
    for (const form of ["down_bowl", "eyrie", "platform", "pendant", "mud_cup", "ball", "floating", "hole", "burrow", "barn"]) assert.ok(forms.has(form as never), `a ${form} is drawn`);
    // Every bird of the fixture that builds gets its nest.
    for (const plan of presence.nests) assert.ok(homes.nests.some((nest) => nest.key === plan.key), plan.slug);
    for (const nest of homes.nests) {
        const surface = surfaceAt(nest.x, nest.z);
        switch (nest.site) {
            case "tree_top":
            case "tree_fork":
            case "branch_tip":
                // On the scenery's own tree points (the graphics lane's sampler), never an offset of ours.
                assert.match(nest.siteId, /^(leaf|branch|canopy):/, nest.siteId);
                assert.ok(nest.y > surface.height + 1, `${nest.form} up a tree`);
                break;
            case "trunk_hole":
                assert.match(nest.siteId, /^(bark|tree_hollow):/);
                // A drawn tree hollow near the bird is taken first.
                if (allAttachPoints().some((point) => point.tag === "tree_hollow" && Math.hypot(point.position.x - nest.x, point.position.z - nest.z) < 80)) assert.match(nest.siteId, /^tree_hollow:/);
                break;
            case "ground":
            case "shore":
                assert.equal(surface.waterDepth, 0, `${nest.form} on dry ground`);
                assert.ok(Math.abs(nest.y - surface.height) < nest.radius + 0.1, `${nest.form} on the ground`);
                break;
            case "water_margin":
                assert.ok(surface.waterDepth > 0, `${nest.form} in the water`);
                break;
            case "cliff_ledge":
                assert.ok(Math.abs(nest.y - surface.height) < nest.radius, "seated on the shelf");
                assert.ok(surface.normal.y > 0.8, "a level shelf");
                break;
            case "eaves":
                assert.ok(Math.hypot(nest.x - COTTAGE.x, nest.z - COTTAGE.z) < Math.hypot(COTTAGE.width, COTTAGE.depth), "at the cottage");
                // Under the sampler's eave point (the drawn roof's underside: the slope on the long walls, the verge's peak on the gables).
                assert.ok(nest.y < COTTAGE.floor + COTTAGE.wall + COTTAGE.ridge, "under the roof");
                // Wholly under the drawn roof: its top under the roof's underside at the nest's front edge.
                {
                    const eave = allAttachPoints().find((point) => point.tag === "house_eave" && nest.siteId.startsWith(`${point.id}:`))!;
                    assert.ok(eave, nest.siteId);
                    const slope = Math.hypot(eave.normal.x, eave.normal.z) / Math.abs(eave.normal.y);
                    const out = COTTAGE.overhang * 0.6;
                    const front = nest.radius * (nest.form === "ball" ? 1.4 : 1.02);
                    const top = nest.y + nest.radius * (nest.form === "ball" ? 1.9 : 1.32);
                    assert.ok(top < eave.position.y + (out - front) * slope, `${nest.siteId}: top ${top.toFixed(3)} under the roof`);
                }
                break;
            case "bank":
                assert.match(nest.siteId, /^burrow:/);
                break;
        }
    }
    const again = buildHomes(presence, (id) => places.get(id) ?? null, PROPS_TIERS.high);
    assert.deepEqual(again.nests, homes.nests);
    // The turtles' nest is on dry sand above the water, not by the garden.
    const turtle = homes.marks.turtleNest;
    assert.ok(turtle && surfaceAt(turtle.x, turtle.z).waterDepth === 0 && surfaceAt(turtle.x, turtle.z).height > 0.8);
    assert.ok(Math.hypot(turtle.x - COTTAGE.x, turtle.z - COTTAGE.z) > 15);
    homes.dispose();
    again.dispose();
});

test("props budget: draw calls and triangles at each tier, at the busiest places (reported)", () => {
    const snapshot = propsFixture(decodeArkSnapshot(fixture)!);
    const places = placeAnimals(snapshot.animals);
    const presence = propsPresence(snapshot);
    const report: string[] = [];
    const worst: Record<string, {calls: number; tris: number}> = {};
    for (const tierName of ["high", "medium", "low"] as const) {
        const tier = PROPS_TIERS[tierName];
        const areas = buildAreas(tier);
        const cave = buildCave(tier);
        const homes = buildHomes(presence, (id) => places.get(id) ?? null, tier);
        homes.setNestStages(null);
        worst[tierName] = {calls: 0, tris: 0};
        for (const name of ["house", "fields", "mountain", "beach", "lake", "grassland", "woodland", "wetland", "island_middle"] as const) {
            const at = namedPlace(name);
            const eye = {x: at.x + 6, y: at.y + 4, z: at.z + 6};
            let calls = 0;
            let tris = 0;
            for (const batch of [...areas.batches, ...homes.batches]) {
                batch.setTier(tier);
                batch.update(eye.x, eye.y, eye.z);
                const drawn = batch.drawn();
                if (drawn.near) {
                    calls++;
                    tris += drawn.near * triangles(batch.near.geometry);
                }
                if (drawn.far && batch.far) {
                    calls++;
                    tris += drawn.far * triangles(batch.far.geometry);
                }
            }
            for (const piece of [...areas.pieces, ...cave.pieces]) {
                piece.setTier(tier);
                piece.update(eye.x, eye.y, eye.z);
                if (piece.near.visible) {
                    calls++;
                    tris += triangles(piece.near.geometry);
                } else if (piece.far?.visible) {
                    calls++;
                    tris += triangles(piece.far.geometry);
                }
            }
            if (calls > worst[tierName].calls) worst[tierName].calls = calls;
            if (tris > worst[tierName].tris) worst[tierName].tris = tris;
            report.push(`${tierName} ${name}: ${calls} calls, ${tris} tris`);
        }
        areas.dispose();
        cave.dispose();
        homes.dispose();
    }
    console.log(`props budget (worst per tier): ${JSON.stringify(worst)}\n${report.join("\n")}`);
    // The phone tiers (medium on a mid-range phone, low on battery saver): a small share of the scene's ~100–170 calls and 1–2 M triangles.
    assert.ok(worst.medium.calls <= 45 && worst.medium.tris <= 400_000, JSON.stringify(worst.medium));
    assert.ok(worst.low.calls <= 30 && worst.low.tris <= 200_000, JSON.stringify(worst.low));
});

// MARK: - Home plots and fence posts

import {readFileSync} from "node:fs";
import {defaultHomePlots, fencePostTops, PADDOCK_POST_TOP, paddockRect, paddockSegments, PICKET_POST_TOP, picketPosts, picketPostsFor, plotFrame, type HomePlot} from "@/ark-scene/props/home-layout";

test("props home layout: fence post tops for the sampler, from a pure module, the same posts the areas draw", () => {
    // Pure: no sampler (the sampler imports it), no three.js.
    const source = readFileSync("src/ark-scene/props/home-layout.ts", "utf8");
    assert.ok(!/from "@\/ark-scene\/sampler"/.test(source) && !/from "three"/.test(source));
    const plots = defaultHomePlots();
    assert.deepEqual(plots.map((plot) => plot.kind), ["house", "smallholding"]);
    const posts = fencePostTops(plots);
    const paddock = posts.filter((post) => post.fence === "paddock");
    const picket = posts.filter((post) => post.fence === "picket");
    assert.equal(paddock.length, paddockSegments(paddockRect(plots[1])).filter((segment) => !segment.gate).length);
    assert.equal(picket.length, picketPostsFor(plots[0]).length);
    assert.ok(picketPostsFor(plots[0]).length >= picketPosts().length - 2);
    assert.deepEqual(paddock.map((post) => post.n), paddock.map((_, i) => i));
    for (const post of posts) {
        const top = post.fence === "paddock" ? PADDOCK_POST_TOP : PICKET_POST_TOP;
        assert.ok(Math.abs(post.position.y - (sampleGround(post.position.x, post.position.z).height + top)) < 1e-6, "a post's top over its ground");
        assert.ok(Math.abs(Math.hypot(post.forward.x, post.forward.z) - 1) < 1e-6 && post.forward.y === 0, "forward along the fence, level");
    }
    assert.deepEqual(fencePostTops(plots), posts);
});

test("props home plots: every plot gets its own garden or yard, paddock, coop and fences, seeded by its id", () => {
    const base = defaultHomePlots();
    const house = base[0];
    const yard = base[1];
    // Two more plots of the hamlet, as the map lane would lay them (along the farm's side, turned).
    const extra: HomePlot[] = [
        {id: "house-1", kind: "house", x: house.x - 14, z: house.z + 4, rotation: 0.6},
        {id: "smallholding-1", kind: "smallholding", x: yard.x + 22, z: yard.z - 6, rotation: -0.4}
    ];
    const plots = [...base, ...extra];
    const areas = buildAreas(PROPS_TIERS.high, plots);
    const names = areas.pieces.map((piece) => piece.name);
    for (const id of ["house-0", "house-1"]) assert.ok(names.includes(`garden:${id}`), id);
    for (const id of ["smallholding-0", "smallholding-1"]) assert.ok(names.includes(`farm:${id}`) && names.includes(`trough-water:${id}`), id);
    assert.equal(areas.batches.find((batch) => batch.name === "coops")?.count, 2);
    assert.equal(areas.batches.find((batch) => batch.name === "troughs")?.count, 4);
    // Fences for every plot, numbered over the plots in order.
    const posts = fencePostTops(plots);
    assert.equal(new Set(posts.map((post) => post.plot)).size, 4);
    // A plot's frame: local +z of a turned plot points along its rotation.
    const frame = plotFrame(extra[0]);
    const ahead = frame.toWorld(0, 1);
    assert.ok(Math.abs(ahead.x - (extra[0].x + Math.sin(0.6))) < 1e-9 && Math.abs(ahead.z - (extra[0].z + Math.cos(0.6))) < 1e-9);
    // Deterministic per plot id: the same plots, the same layout; the cottage's own plot as before.
    const again = buildAreas(PROPS_TIERS.high, plots);
    assert.deepEqual(again.pieces.map((piece) => piece.near.geometry.getAttribute("position").count), areas.pieces.map((piece) => piece.near.geometry.getAttribute("position").count));
    const only = buildAreas(PROPS_TIERS.high, base);
    assert.equal(only.pieces.find((piece) => piece.name === "garden:house-0")!.near.geometry.getAttribute("position").count, areas.pieces.find((piece) => piece.name === "garden:house-0")!.near.geometry.getAttribute("position").count);
    areas.dispose();
    again.dispose();
    only.dispose();
});

// MARK: - The hamlet's buildings

import {createHash} from "node:crypto";
import type {BufferGeometry as Geometry} from "three";
import {COTTAGE_STYLE, cottageGeometry} from "@/ark-scene/micro-scene";
import {BARN_STYLE, barnGeometry} from "@/ark-scene/vegetation";
import {barnStyle, cottageStyle} from "@/ark-scene/props/home-layout";
import {hamletGeometry} from "@/ark-scene/props/hamlet-buildings";
import {homePlots} from "@/ark-scene/map/hamlet";

const geometryHash = (geometry: Geometry) => {
    const h = createHash("sha256");
    for (const name of Object.keys(geometry.attributes).sort()) {
        const array = geometry.getAttribute(name).array as Float32Array;
        h.update(name);
        h.update(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    }
    return h.digest("hex").slice(0, 16);
};

test("props hamlet: today's cottage and barn byte-identical from the shared builders; every other plot its own look; lit glass", () => {
    // The hashes of today's meshes, taken before the builders were factored out (micro-scene.ts, vegetation.ts); the
    // cottage's re-taken at its real size (decision 34, scenery lane: 6.5 × 5 m, the front windows out with its walls).
    const cottage = cottageGeometry(COTTAGE_STYLE);
    assert.equal(geometryHash(cottage.house), "d5ef51c40e1ee3ca");
    assert.equal(geometryHash(cottage.glass), "4298eae55dbdab1a");
    assert.equal(geometryHash(barnGeometry(BARN_STYLE)), "1c5c96232f09e8b1");
    assert.equal(geometryHash(barnGeometry()), "1c5c96232f09e8b1");
    // The first plots keep today's look; the hamlet at 1× (7 houses, 3 smallholdings) is not one building cloned.
    const plots = homePlots(7 * 130, 3 * 50);
    assert.equal(plots.filter((plot) => plot.kind === "house").length, 7);
    assert.equal(plots.filter((plot) => plot.kind === "smallholding").length, 3);
    assert.deepEqual({...cottageStyle(plots[0]), scale: 1}, {...COTTAGE_STYLE, scale: 1});
    const houses = plots.filter((plot) => plot.kind === "house" && plot.id !== "house-0").map((plot) => JSON.stringify(cottageStyle(plot)));
    assert.equal(new Set(houses).size, houses.length, "every new cottage its own look");
    for (const plot of plots.filter((p) => p.kind === "house")) assert.ok(cottageStyle(plot).scale >= 0.9 && cottageStyle(plot).scale <= 1);
    const farms = plots.filter((plot) => plot.kind === "smallholding" && plot.id !== "smallholding-0").map((plot) => JSON.stringify(barnStyle(plot)));
    assert.equal(new Set(farms).size, farms.length);
    // Two draw calls' worth: the buildings (6 cottages, 2 barns or sheds) and the windows' glass.
    const built = hamletGeometry(plots);
    assert.ok(built.buildings && built.glass);
    const tris = (geometry: Geometry) => geometry.getAttribute("position").count / 3;
    const one = tris(cottage.house);
    assert.ok(tris(built.buildings!) > one * 4 && tris(built.buildings!) < one * 6 + 3000, `${tris(built.buildings!)} triangles (one cottage ${one})`);
    assert.equal(tris(built.glass!), tris(cottage.glass) * 6);
    // Deterministic.
    assert.equal(geometryHash(hamletGeometry(plots).buildings!), geometryHash(built.buildings!));
});

// MARK: - The decor thinned on the hamlet's reserved plots

import {hamletLandAt, hamletLotAt, hamletLotsGlsl} from "@/ark-scene/props/hamlet-land";
import footprintTable from "@/ark-scene/props/hamlet-footprints.json";
import {plotFootprint, reservedPlots} from "@/ark-scene/map/hamlet";
import {cropAt, fieldsGlsl} from "@/ark-scene/fields";
import {grassTufts} from "@/ark-scene/decor";

test("props hamlet land: the baked footprints are still the map's; no crops on a reserved plot, no grass under its buildings, the decor's ids untouched", () => {
    const baked = (footprintTable as unknown as {footprints: Record<string, Array<[number, number]>>}).footprints;
    const slots = reservedPlots().slice(2);
    assert.equal(Object.keys(baked).length, slots.length);
    for (const plot of slots) {
        const live = plotFootprint(plot);
        baked[plot.id].forEach(([x, z], i) => assert.ok(Math.abs(x - live[i].x) < 0.002 && Math.abs(z - live[i].z) < 0.002, `${plot.id} corner ${i}`));
        assert.equal(hamletLandAt(plot.x, plot.z), "core", plot.id);
        assert.ok(hamletLotAt(plot.x, plot.z));
    }
    let lots = 0;
    for (let x = -100; x <= 100; x += 1.5) {
        for (let z = -100; z <= 100; z += 1.5) {
            if (!hamletLotAt(x, z)) continue;
            lots++;
            assert.equal(cropAt(x, z), null, `no crop at ${x}, ${z}`);
        }
    }
    assert.ok(lots > 300, `${lots} samples on the lots`);
    // The shader's twin is there (a test per footprint), and the field shader calls it.
    assert.equal((hamletLotsGlsl().match(/return true/g) ?? []).length, slots.length);
    assert.ok(fieldsGlsl().includes("arkHamletLot(p)"));
    const tufts = grassTufts(30000);
    assert.equal(tufts.filter((tuft) => hamletLandAt(tuft.x, tuft.z) === "core").length, 0);
    // The decor's own items are not moved or removed (their ids, `decor<n>`, stay).
    assert.equal(worldDecor().filter((item) => item.kind === "flower" && hamletLandAt(item.x, item.z)).length, 0);
});

// MARK: - Built in slices, the same as all at once

import {buildAreasSteps} from "@/ark-scene/props/areas";
import {buildHomesSteps} from "@/ark-scene/props/homes";
import {runSliced} from "@/ark-scene/props/kit";

test("props slices: the homes and the areas built a slice at a time are the same as built at once (and they do pause)", async () => {
    const snapshot = propsFixture(decodeArkSnapshot(fixture)!);
    const places = placeAnimals(snapshot.animals);
    const presence = propsPresence(snapshot);
    const placeOf = (id: string) => places.get(id) ?? null;
    let steps = 0;
    const counted = function* <T>(inner: Generator<void, T, void>): Generator<void, T, void> {
        let next = inner.next();
        while (!next.done) {
            steps++;
            yield;
            next = inner.next();
        }
        return next.value;
    };
    // The smallest slices there are: every step its own frame.
    const sliced = (await runSliced(counted(buildHomesSteps(presence, placeOf, PROPS_TIERS.medium)), 0))!;
    assert.ok(steps > 20, `${steps} steps`);
    const whole = buildHomes(presence, placeOf, PROPS_TIERS.medium);
    const view = (homes: typeof whole) => ({
        nests: homes.nests,
        marks: homes.marks,
        webs: homes.webs,
        sites: homes.nestSites,
        batches: homes.batches.map((batch) => [batch.name, batch.count, geometryHash(batch.near.geometry), batch.far ? geometryHash(batch.far.geometry) : null])
    });
    assert.deepEqual(view(sliced), view(whole));
    const plots = homePlots(7 * 130, 3 * 50);
    steps = 0;
    const areasSliced = (await runSliced(counted(buildAreasSteps(PROPS_TIERS.medium, plots)), 0))!;
    assert.ok(steps > 20, `${steps} area steps`);
    const areasWhole = buildAreas(PROPS_TIERS.medium, plots);
    const areaView = (areas: typeof areasWhole) => ({
        marks: areas.marks,
        pieces: areas.pieces.map((piece) => [piece.name, geometryHash(piece.near.geometry), piece.far ? geometryHash(piece.far.geometry) : null]),
        batches: areas.batches.map((batch) => [batch.name, batch.count, geometryHash(batch.near.geometry)]),
        buildings: areas.buildings.triangles
    });
    assert.deepEqual(areaView(areasSliced), areaView(areasWhole));
    for (const built of [sliced, whole]) built.dispose();
    for (const built of [areasSliced, areasWhole]) built.dispose();
});

// MARK: - Where no animal stands

import {bedsOrigin, COMPOST, GARDEN_BEDS, onHomeKeepOut, plotKeepOuts, troughSpots, coopSpot as coopAt} from "@/ark-scene/props/home-layout";
import {plotSpots} from "@/ark-scene/map/hamlet";

test("props keep-outs: the beds, compost, butt, hay, troughs and coop the props draw are listed for the map's spots to avoid", () => {
    const plots = homePlots(7 * 130, 3 * 50);
    for (const plot of plots) {
        const frame = plotFrame(plot);
        const at = (lx: number, lz: number) => frame.toWorld(lx, lz);
        if (plot.kind === "house") {
            // Every cabbage row and the wigwam, the compost bin: on a keep-out of this plot.
            const beds = bedsOrigin(plot);
            const shift = beds.z0 - GARDEN_BEDS.z0;
            for (let row = 0; row < GARDEN_BEDS.rows; row++) for (const lz of [GARDEN_BEDS.z0 + 0.35, 0.4, GARDEN_BEDS.z1 - 0.35]) {
                const w = at(beds.x0 + row * GARDEN_BEDS.pitch, lz + shift);
                assert.equal(onHomeKeepOut(w.x, w.z, [plot], 0)?.what, "beds", `${plot.id} bed ${row}`);
            }
            const bin = at(COMPOST.x, COMPOST.z);
            assert.equal(onHomeKeepOut(bin.x, bin.z, [plot], 0)?.what, "compost");
        } else {
            for (const trough of troughSpots(plot)) {
                const w = at(trough.x, trough.z);
                assert.equal(onHomeKeepOut(w.x, w.z, [plot], 0)?.what, "trough");
            }
            const coop = coopAt(plot);
            const w = at(coop.x, coop.z);
            assert.equal(onHomeKeepOut(w.x, w.z, [plot], 0)?.what, "coop");
        }
        assert.ok(plotKeepOuts(plot).length >= 3);
    }
    // The map's spots today (a report for the map lane, which places on them): how many fall on a keep-out.
    const clashes = plots.flatMap((plot) => plotSpots(plot).spots.filter((spot) => onHomeKeepOut(spot.x, spot.z, plots)).map((spot) => `${plot.id} ${spot.where} → ${onHomeKeepOut(spot.x, spot.z, plots)!.what}`));
    console.log(`map spots on a props keep-out: ${clashes.length}${clashes.length ? `: ${clashes.join("; ")}` : ""}`);
});

// MARK: - Clear of the rocks as drawn

import {inRock} from "@/ark-scene/map/rocks";

test("props rocks: no fence post, coop, trough, hay shelter, bed or compost of any plot stands in a rock as drawn (map/rocks.ts)", () => {
    const plots = homePlots(7 * 130, 3 * 50);
    const hits: string[] = [];
    for (const post of fencePostTops(plots)) if (inRock(post.position.x, post.position.z, 0.06)) hits.push(`${post.plot} ${post.fence} post ${post.n}`);
    for (const plot of plots) {
        const frame = plotFrame(plot);
        for (const out of plotKeepOuts(plot)) {
            // The keep-out's middle and corners.
            for (const [lx, lz] of [[(out.x0 + out.x1) / 2, (out.z0 + out.z1) / 2], [out.x0, out.z0], [out.x1, out.z0], [out.x1, out.z1], [out.x0, out.z1]]) {
                const w = frame.toWorld(lx, lz);
                if (inRock(w.x, w.z, 0)) hits.push(`${plot.id} ${out.what}`);
            }
        }
    }
    assert.deepEqual(Array.from(new Set(hits)), []);
});

// MARK: - The mountain's rocks: `src/lib/ark-scenery.test.ts` (scenery lane: the crags, scree and boulders replaced the strata).

// MARK: - Burrows and dens

import {burrowMouth, burrowMouthFar, entranceInstances, entranceOf, entranceStyle, MOUTH_FORMS, rockDen, rockFissure, seatOnGround, spoilHeap, spoilHeapFar, type DenEntrance} from "@/ark-scene/props/burrows";
import {BURROW_KINDS, burrowKindOf, burrowSpecOf, rockGap} from "@/ark-scene/props/burrow-kinds";
import {drawnGroundHeight} from "@/ark-scene/grounding/drawn-ground";
import {goesIntoRoost} from "@/ark-scene/sleep";
import {bareKeep, bareRoundsIn, setBareGround} from "@/ark-scene/grass-clear";
import {withoutBare, type BugItem} from "@/ark-scene/bug-ground";

test("props den entrances: a burrow mouth or a rock den at the sleep lane's ways in, sized to the animal's kind, seated on the ground, one per roost", () => {
    assert.equal(entranceStyle("burrow_entrance:burrow12,-40:0", "burrow"), "burrow");
    assert.equal(entranceStyle("burrow:ground:42", "den"), "burrow");
    assert.equal(entranceStyle("cave_mouth:decor12:0", "den"), "rock");
    assert.equal(entranceStyle("rock_face:decor3:1", "crevice"), "rock");
    assert.equal(entranceStyle("rock_face:decor3:1", "den"), null);
    assert.equal(entranceStyle("branch:decor1:0", "burrow"), null);
    assert.equal(entranceStyle(null, "burrow"), null);
    // The map lane's roosts (`map/place.ts` scheduleRoost): `map:` before the point's id, or its own spots.
    assert.equal(entranceStyle("map:burrow_entrance:burrow12,-40:0", "burrow"), "burrow");
    assert.equal(entranceStyle("map:burrow", "den"), "burrow");
    assert.equal(entranceStyle("map:rock_face:decor3:1", "crevice"), "rock");
    assert.equal(entranceStyle("map:rock_foot", "crevice"), "rock");
    assert.equal(entranceStyle("map:canopy", "den"), null);
    // Two dens at two rocks' feet are two entrances, though both are `map:rock_foot`.
    const feet = entranceInstances([
        {point: "map:rock_foot", x: 10, y: 1, z: 10, nx: 0, ny: 1, nz: 0, length: 0.5, kind: "crevice", slug: "rock-hyrax"},
        {point: "map:rock_foot", x: 30, y: 1, z: -4, nx: 0, ny: 1, nz: 0, length: 0.3, kind: "crevice", slug: "gundi"}
    ]);
    assert.equal(feet.rocks.length, 2);
    // A rock den is as wide as what squeezes into it: a pika's a crack, a bear's a gap, both bounded.
    assert.ok(rockGap(0.18) < rockGap(1.6));
    assert.ok(rockGap(0.01) >= 0.05 && rockGap(9) <= 0.9);
    // A crack in a rock's own face only for what fits one: a pika has it, a Komodo dragon lies on the rock.
    // (On a rock that is drawn: a face point of the scenery's own. A point with no drawn rock under it gets none.)
    const face = propsPoints("rock_face").find((point) => inRock(point.x, point.z, 0.1) && Math.abs(point.normal.y) < 0.9)!;
    assert.ok(face, "the scenery has a rock face");
    const faces = entranceInstances([
        {point: `map:${face.id}`, x: face.x, y: face.y, z: face.z, nx: face.normal.x, ny: face.normal.y, nz: face.normal.z, length: 0.18, kind: "crevice", slug: "american-pika"},
        {point: "map:rock_face:decor4:0", x: face.x, y: face.y, z: face.z, nx: face.normal.x, ny: face.normal.y, nz: face.normal.z, length: 2.4, kind: "crevice", slug: "komodo-dragon"},
        {point: "map:rock_face:nowhere:0", x: 500, y: 3, z: 500, nx: 0.7, ny: 0.7, nz: 0, length: 0.18, kind: "crevice", slug: "american-pika"}
    ]);
    assert.ok(!inRock(500, 500, 0.1));
    assert.equal(faces.fissures.length, 1);
    assert.ok(Math.abs(faces.fissures[0].up!.x - face.normal.x) < 1e-6 && Math.abs(faces.fissures[0].up!.y - face.normal.y) < 1e-6, "lying in the rock's face");
    assert.equal(faces.rocks.length, 0);

    const base = {nx: 0.2, ny: 0.97, nz: 0.1, kind: "den"};
    const list: DenEntrance[] = [
        {...base, point: "burrow_entrance:b1:0", x: 1, y: 2, z: 3, length: 0.5, slug: "bat-eared-fox"},
        {...base, point: "burrow_entrance:b1:0", x: 1, y: 2, z: 3, length: 0.6, slug: "bat-eared-fox"},
        {...base, point: "cave_mouth:decor7:0", x: 5, y: 1, z: 5, length: 0.5, slug: "rock-hyrax", kind: "den"},
        {...base, point: "leaf:decor1:0", x: 0, y: 0, z: 0, length: 0.5, slug: "x"},
        // A kind that does not dig has no burrow, though its roost is a burrow point.
        {...base, point: "burrow_entrance:b9:0", x: 20, y: 2, z: 20, length: 0.8, slug: "domestic-dog"}
    ];
    const built = entranceInstances(list);
    const spec = burrowSpecOf("bat-eared-fox", 0.6)!;
    const mouths = built.mouths[spec.shape];
    // (Its other ways in are drawn only where the ground takes one: dry, not rock, not too steep.)
    const drawnMouths = Object.values(built.mouths).flat().length;
    assert.ok(drawnMouths >= 1 && drawnMouths <= spec.entrances, "one roost: its kind's ways in, and nothing for the dog");
    assert.equal(mouths[0].scale, spec.width / 2, "as wide as its kind's hole, for the biggest that uses it");
    assert.ok(mouths[0].up!.y > 0.9, "lying in the ground");
    assert.ok(Math.abs(mouths[0].turn - Math.atan2(0.2, 0.1)) < 1e-9, "facing downhill");
    assert.equal(built.rocks.length, 1);
    assert.ok(built.marks["den:bat-eared-fox"] && built.marks["den:rock-hyrax"] && !built.marks["den:domestic-dog"]);
    const flat = (b: ReturnType<typeof entranceInstances>) => Object.values(b.mouths).flat().map((m) => [m.x, m.z, m.scale]);
    assert.deepEqual(flat(entranceInstances([...list].reverse())), flat(built), "the same whatever the order");
    // Its spoil lies on the ground, each heap where it is; the ground is bare at the mouth and under the fan.
    assert.ok(built.spoil.length > 0 && built.clearings.length >= drawnMouths);
    for (const heap of built.spoil) assert.ok(Math.abs(heap.y - drawnGroundHeight(heap.x, heap.z, 1)) < 0.01, "a heap on its own ground");
    // A hole asked for elsewhere (a warren's, a digger's by its home) is drawn too, but not on top of a way in.
    const site = {key: "home:r1", x: 1.2, z: 3.1, nx: 0, nz: 0, spec: burrowSpecOf("european-rabbit", 0.42)!};
    const far = {...site, key: "home:r2", x: 40, z: 40};
    const withSites = entranceInstances(list, [site, far]);
    assert.equal(Object.values(withSites.mouths).flat().length, drawnMouths + 1);
});

test("props burrows: every size is the table's, only the kinds that dig have one, and the sleep lane goes in only where a way in is drawn", () => {
    // Every row is a measured entrance, a measured tunnel, or (said so) the allometry; and the doc quotes where each was read.
    const doc = readFileSync("docs/ark/burrow-sizes.md", "utf8");
    for (const [kind, row] of Object.entries(BURROW_KINDS)) {
        assert.equal([row.width, row.area, row.allometry].filter(Boolean).length, 1, `${kind}: one way it is sized`);
        if (row.width) assert.ok(row.width[0] > 0 && row.width[0] <= row.width[1] && (!row.height || (row.height[0] > 0 && row.height[0] <= row.height[1])), kind);
        if (row.area) assert.ok(row.area > 0, kind);
        assert.ok(row.body > 0 && row.entrances >= 1 && row.entrances <= 4, kind);
        assert.ok(new RegExp(`\\| \`${kind}\` \\|[^\\n]*https?://`).test(doc), `${kind}: its source is in docs/ark/burrow-sizes.md`);
    }
    // The examples the owner's brief names, each within its row.
    for (const [slug, kind] of [["european-rabbit", "rabbit"], ["red-fox", "red_fox"], ["european-badger", "badger"], ["aardvark", "aardvark"], ["black-tailed-prairie-dog", "prairie_dog"], ["gopher-tortoise", "tortoise"]] as const) {
        assert.equal(burrowKindOf(slug), kind);
        const row = BURROW_KINDS[kind];
        for (const length of [row.body * 0.5, row.body, row.body * 2]) {
            const spec = burrowSpecOf(slug, length)!;
            assert.ok(spec.width >= row.width![0] / 100 - 1e-9 && spec.width <= row.width![1] / 100 + 1e-9, `${slug} at ${length} m: ${spec.width}`);
            if (row.height) assert.ok(spec.height >= row.height[0] / 100 - 1e-9 && spec.height <= row.height[1] / 100 + 1e-9);
        }
    }
    // The owner's examples: a rabbit's 10–15 cm, a fox's about 20 (the brief's 20–30), a badger's 25–35 and D-shaped, an aardvark's 40–50.
    const rabbit = burrowSpecOf("european-rabbit", 0.42)!;
    const fox = burrowSpecOf("red-fox", 0.67)!;
    const badger = burrowSpecOf("european-badger", 0.75)!;
    const aardvark = burrowSpecOf("aardvark", 1.05)!;
    assert.ok(rabbit.width >= 0.1 && rabbit.width <= 0.15 && fox.width === 0.2 && badger.width >= 0.25 && badger.width <= 0.35 && aardvark.width >= 0.4 && aardvark.width <= 0.5);
    assert.ok(rabbit.width < fox.width && fox.width < badger.width && badger.width < aardvark.width);
    assert.ok(badger.spoil > rabbit.spoil, "a badger's heaps against a rabbit's fan");
    // A dwarf rabbit's against a Flemish giant's: the same kind, within the same range.
    assert.ok(burrowSpecOf("netherland-dwarf-rabbit", 0.25)!.width < burrowSpecOf("flemish-giant-rabbit", 0.65)!.width);
    // A tortoise's is as wide as the tortoise is long; a lodger's is its host's; a measured tunnel gives its mouth's width.
    assert.ok(Math.abs(burrowSpecOf("gopher-tortoise", 0.29)!.width - 0.29) < 1e-9);
    assert.equal(burrowSpecOf("common-warthog", 1.3)!.width, aardvark.width);
    const wombat = burrowSpecOf("common-wombat", 0.95)!;
    assert.ok(Math.abs((Math.PI / 4) * wombat.width * wombat.height * 1e4 - 916.7) < 1, "the wombat's tunnel is the measured cross-section");
    // An estimate says so, and is a sensible hole for its animal.
    const fennec = burrowSpecOf("fennec-fox", 0.38)!;
    assert.ok(fennec.estimate && !rabbit.estimate && fennec.width > 0.1 && fennec.width < 0.2);
    assert.equal(burrowSpecOf("european-badger", 0.75)!.shape, "arch", "a badger's is a D on its side");
    assert.ok(burrowSpecOf("black-tailed-prairie-dog", 0.34)!.mound, "a prairie dog's goes down through its mound");
    // Kinds that do not dig get none.
    for (const slug of ["domestic-dog", "labrador-retriever", "black-tailed-jackrabbit", "american-woodcock", "pine-marten", "maned-wolf", "painted-turtle"]) assert.equal(burrowSpecOf(slug, 0.6), null, slug);
    assert.equal(entranceOf("map:burrow", "den", "labrador-retriever", 0.9), null);
    assert.equal(entranceOf("map:burrow", "den", "red-fox", 0.67)?.style, "burrow");
    assert.equal(entranceOf("map:rock_foot", "cave", "labrador-retriever", 0.9)?.style, "rock");
    // The sleep lane: into a burrow only for a kind that has one; a rock den is anyone's; without a slug, as before.
    assert.ok(goesIntoRoost("map:burrow", "den", "red-fox") && !goesIntoRoost("map:burrow", "den", "labrador-retriever"));
    assert.ok(goesIntoRoost("map:rock_foot", "cave", "labrador-retriever") && goesIntoRoost("cave_mouth:12", "cave", "brown-bear"));
    assert.ok(goesIntoRoost("burrow:ground:96", "den") && !goesIntoRoost("limb:oak-a:3", "den", "red-fox"));
});

test("props burrows: a mouth is a hole in the ground's own plane, nothing of it standing over the ground but a low lip; small, with a flat far one", () => {
    for (const shape of ["round", "tall", "wide", "arch", "mound"] as const) {
        const geometry = burrowMouth(shape);
        const form = MOUTH_FORMS[shape];
        const position = geometry.getAttribute("position");
        const hole = geometry.getAttribute("aHole");
        const top = form.mound?.height ?? 0;
        let openings = 0;
        let highest = -Infinity;
        for (let i = 0; i < position.count; i++) {
            if (hole.getX(i) > 0.5) {
                openings++;
                // The opening lies flat in its plane, inside its own outline.
                assert.ok(Math.abs(position.getY(i) - top) < 1e-6, `${shape}: the opening is flat`);
                assert.ok(position.getX(i) ** 2 + (position.getZ(i) / form.az) ** 2 <= 1.0001, `${shape}: inside its outline`);
            } else highest = Math.max(highest, position.getY(i));
        }
        assert.ok(openings >= 3 * 12, `${shape}: has an opening`);
        // Nothing stands over the opening's plane by more than the lip and its clods: a fifth of the hole's width.
        assert.ok(highest - top < 0.45, `${shape}: ${highest - top}`);
        assert.ok(position.count / 3 < 1500, `${shape}: ${position.count / 3} triangles`);
        assert.ok(burrowMouthFar(shape).getAttribute("position").count / 3 <= 60, `${shape}: a few dozen triangles from afar`);
        for (const name of ["normal", "color", "aFade", "aBuild", "aHoleC"]) assert.ok(geometry.getAttribute(name), `${shape}: ${name}`);
    }
    assert.ok(spoilHeap().getAttribute("position").count / 3 < 300 && spoilHeapFar().getAttribute("position").count / 3 <= 8);
    for (const geometry of [rockDen(), rockFissure()]) assert.ok(geometry.getAttribute("position").count / 3 < 1500);
    // Seated on the drawn ground: the seat's plane clears the ground everywhere under the mouth, on the flat and on a slope, and by little.
    for (const [x, z] of [[1, 3], [-42.6, -14.9], [-49.7, -43.6], [28.3, -38.2], [11, -17], [80, -21.5]]) {
        for (const radius of [0.1, 0.35]) {
            const seat = seatOnGround(x, z, radius);
            let gap = Infinity;
            let over = -Infinity;
            for (let k = 0; k < 24; k++) {
                const a = (k / 24) * Math.PI * 2;
                for (const share of [0.3, 0.7, 1]) {
                    const dx = Math.cos(a) * radius * share;
                    const dz = Math.sin(a) * radius * share;
                    // The plane's height there: through (x, seat.y, z), across `up`.
                    const plane = seat.y - (seat.up.x * dx + seat.up.z * dz) / seat.up.y;
                    const off = plane - drawnGroundHeight(x + dx, z + dz, 1);
                    gap = Math.min(gap, off);
                    over = Math.max(over, off);
                }
            }
            assert.ok(gap > -0.004, `the ground cuts the mouth at ${x}, ${z}: ${gap}`);
            assert.ok(over < 0.03 + radius * 0.35, `the mouth stands off the ground at ${x}, ${z}: ${over}`);
        }
    }
});

test("props burrows: nothing grows on the bare ground at a mouth", () => {
    const rounds = [{x: 10, z: 10, inner: 0.3, outer: 0.6}];
    assert.equal(bareKeep(10.1, 10, rounds), 0);
    assert.equal(bareKeep(11, 10, rounds), 1);
    assert.ok(bareKeep(10.45, 10, rounds) > 0 && bareKeep(10.45, 10, rounds) < 1);
    setBareGround(rounds);
    assert.equal(bareRoundsIn(9, 9, 11, 11).length, 1);
    assert.equal(bareRoundsIn(20, 20, 21, 21).length, 0);
    const blade = (x: number, z: number, kind: BugItem["kind"] = "blade") => ({kind, x, y: 0, z, yaw: 0, lean: 0, sx: 1, sy: 1, sz: 1, colour: 0}) as BugItem;
    const kept = withoutBare([blade(10.05, 10.05), blade(10.2, 10.1, "grit"), blade(10.4, 10.4), blade(10.45, 10.45, "grit")], 20, 20);
    assert.deepEqual(kept.map((item) => [item.x, item.kind]), [[10.4, "blade"], [10.45, "grit"]].filter(([x]) => x === 10.45 || kept.some((item) => item.x === x)));
    assert.ok(!kept.some((item) => Math.hypot(item.x - 10, item.z - 10) < 0.3), "none inside the bare round");
    setBareGround([]);
    assert.equal(withoutBare([blade(10.05, 10.05)], 20, 20).length, 1);
});

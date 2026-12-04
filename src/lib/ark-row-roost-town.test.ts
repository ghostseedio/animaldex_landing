// resume18 item 2 (coordinator 70, 12-04): a town flock that sleeps in a row (galahs, eared doves) roosts each on its own
// drawn limb of the leader's crown (`behaviour-schedule.ts` rowPerch), never at an offset in the air, and inside the
// server's town disc of its home (`positions/town-reach.ts` townHome + positions.ts preyDiscRadius). The galah sleeps
// tucked on a branch, not hanging (its "hang upside down" was play).
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {townWorldOrigin} from "@/ark-scene/islands";
import {launchEnclosures} from "@/ark-scene/islands/town/areas";
import {townWorldSampler} from "@/ark-scene/islands/town/sampler";
import {behaviourProfile} from "@/ark-scene/behaviour-profile";
import {roostOf, scheduleWorld, type ScheduleAnimal} from "@/ark-scene/behaviour-schedule";
import {sleepStyle} from "@/ark-scene/sleep";
import {decodeTownReach, townHome} from "@/ark-scene/positions/town-reach";
import * as P from "@/ark-scene/positions/positions";

const DIR = join(process.cwd(), "src/ark-scene/positions");
const town = decodeTownReach(JSON.parse(readFileSync(join(DIR, "town-reach-v3.json"), "utf8")));
const atlas = P.decodeAtlas(JSON.parse(readFileSync(join(DIR, "atlas-v3.json"), "utf8")));
const ORIGIN = townWorldOrigin();
const sampler = townWorldSampler(launchEnclosures(), ORIGIN);
const world = scheduleWorld(sampler);

test("the galah sleeps tucked in a tree with its flock in a row, like the eared dove", () => {
    for (const slug of ["galah", "eared-dove"]) {
        assert.equal(sleepStyle(slug).posture, "tuck", slug);
        assert.equal(sleepStyle(slug).social, "row", slug);
    }
});

test("a town row flock roosts each on a drawn limb of its leader's crown, inside the server's disc of its home", () => {
    // (Homes at three town trees, as a park home under one: the leader's own roost is a limb of that tree.)
    const trees = new Map<string, {x: number; z: number}>();
    for (const p of sampler.attachPoints("branch")) {
        const tree = /^town:tree:(\d+):/.exec(p.id)?.[1];
        if (tree && !trees.has(tree)) trees.set(tree, {x: p.x, z: p.z});
    }
    const homes = Array.from(trees.values()).filter((_, i) => i % 17 === 0).slice(0, 3);
    assert.equal(homes.length, 3);
    for (const [slug, zone, length] of [["galah", "grassland", 0.36], ["eared-dove", "grassland", 0.25]] as const) {
        const profile = behaviourProfile(slug);
        const sheet = P.sheetOf(atlas, slug, "wild")!;
        homes.forEach((at, n) => {
            const home = {x: at.x, y: sampler.heightAt(at.x, at.z), z: at.z};
            const leader = {id: `${slug}-${n}-L`, zone, home, length, sea: false} as ScheduleAnimal;
            const limbs = new Set<string>();
            for (let rank = 0; rank <= 4; rank++) {
                const a = rank === 0 ? roostOf(world, profile, leader) : roostOf(world, profile, {id: `${slug}-${n}-${rank}`, zone, home, length, sea: false, group: {leader, profile, activity: "diurnal", rank, size: 5}} as unknown as ScheduleAnimal);
                assert.ok(a.point, `${slug} ${n} ${rank}: on a place`);
                const p = sampler.attachPoints("branch", {x: a.x, z: a.z, r: 0.05}).find((q) => q.id === a.point);
                assert.ok(p, `${slug} ${n} ${rank}: ${a.point} is a drawn limb`);
                assert.ok(Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z) < 1e-6, `${slug} ${n} ${rank}: on it, not beside it`);
                limbs.add(a.point!);
                // (The server's disc of a town home, rank by rank: where a strike finds it, `player-bind.ts` townDisc.)
                const d = Math.hypot(a.x - home.x, a.z - home.z);
                assert.ok(d <= P.preyDiscRadius(sheet, rank), `${slug} ${n} ${rank}: ${d.toFixed(1)} m from home, disc ${P.preyDiscRadius(sheet, rank).toFixed(1)}`);
            }
            assert.ok(limbs.size >= 2, `${slug} ${n}: its own limbs (${limbs.size}; a town tree has three)`);
        });
    }
});

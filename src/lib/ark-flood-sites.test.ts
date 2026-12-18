// The flood sites (lane FLOOD-SITES; scripts/ark-flood-sites.mts; ~/AnimalDex-work/ark-env/DESIGN.md section 7): the file is
// what the bake makes of today's scene, the shared module and the file are the pinned ones (AnimalDex keeps byte-identical
// copies in supabase/functions/_shared/ark-positions/, pinned there by the same hashes), and the plan holds FloodPlan's rules.
import "@/lib/ark-world-v3-first";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdtempSync, readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import * as FS from "@/ark-scene/positions/flood-sites";
// (The world first, then the ground: the order the page and the bake load them.)
import "@/ark-scene/world";
import {sampleWildGround} from "@/ark-scene/islands/wild/ground";

const PIN = {
    "flood-sites.ts": "afb1183fdb17f44469c17484c16a995a7ddd61ae8f090345098726cd333ea435",
    "flood-sites-v3.json": "4ec31e89396f5db4cadb24f6c3150cafe2b2824771c633b8ae681ba5376862d1"
};
const dir = "src/ark-scene/positions/";
const sha = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");
const raw = JSON.parse(readFileSync(`${dir}flood-sites-v3.json`, "utf8"));
const sites = FS.decodeFloodSites(raw);

test("the shared module and the file are the pinned ones (change both repos together)", () => {
    assert.equal(sha(`${dir}flood-sites.ts`), PIN["flood-sites.ts"]);
    assert.equal(sha(`${dir}flood-sites-v3.json`), PIN["flood-sites-v3.json"]);
    assert.equal(raw.v, FS.FLOOD_SITES_VERSION);
});

test("the file is what the bake makes of today's scene (re-run scripts/ark-flood-sites.mts if not)", () => {
    const out = join(mkdtempSync(join(tmpdir(), "flood-")), "flood-sites-v3.json");
    execFileSync("npx", ["tsx", "scripts/ark-flood-sites.mts", "--out", out], {stdio: "ignore"});
    assert.equal(sha(out), PIN["flood-sites-v3.json"]);
});

test("five sites: the lake, the upper and lower river, the wetland and the crater lake, each with a refuge at its peak", () => {
    assert.deepEqual(sites.map((s) => s.id).sort(), ["crater", "lake", "river_lower", "river_upper", "wetland"]);
    for (const s of sites) {
        assert.ok(s.rise >= FS.RISE_MIN && s.rise <= FS.RISE_MAX, `${s.id} rise ${s.rise}`);
        assert.ok(s.high - s.low <= FS.MAX_SPAN, `${s.id} span`);
        assert.ok(FS.floodCount(s, s.rise) >= FS.MIN_FLOODED, `${s.id} flooded`);
        assert.ok(FS.floodRefuges(s, s.rise).length >= 1, `${s.id} refuges`);
        assert.equal(s.code.length, s.w * s.h);
        assert.equal(s.base.length, s.w * s.h);
    }
    assert.equal(sites.find((s) => s.id === "wetland")!.zone, "wetland");
});

test("the codes are the scene's ground: the reach is its fresh water, a flooded cell lies under the peak's surface", () => {
    for (const s of sites) {
        let checked = 0;
        for (let k = 0; k < s.code.length; k += 7) {
            const c = s.code[k];
            const p = FS.floodCellCentre(s, k);
            const g = sampleWildGround(p.x, p.z);
            if (c === FS.CODE_RIVER) {
                assert.ok(g.freshLevel !== null && Math.abs(g.freshLevel - (s.low + s.base[k] * FS.RISE_UNIT)) <= FS.RISE_UNIT, `${s.id} reach ${k}`);
            } else if (c <= FS.RISE_CODES && c * FS.RISE_UNIT <= s.rise) {
                const surface = FS.floodSurfaceAt(s, k, s.rise)!;
                assert.ok(g.height <= surface - FS.MIN_DEPTH + 0.05, `${s.id} flooded ${k}: ground ${g.height} surface ${surface}`);
                checked++;
            }
        }
        assert.ok(checked > 20, `${s.id} checked ${checked}`);
    }
});

test("the water rises with its share: more of the disc goes under as it rises, none of it before, all of it at the peak", () => {
    const s = sites.find((x) => x.id === "lake")!;
    let last = 0;
    for (const f of [0.1, 0.3, 0.5, 0.7, 0.9, 1]) {
        const n = FS.floodCount(s, s.rise * f);
        assert.ok(n >= last);
        last = n;
    }
    assert.equal(FS.floodPhaseAt(0.2).phase, "warning");
    assert.equal(FS.floodPhaseAt(0.2).share, 0);
    assert.equal(FS.floodPhaseAt(FS.floodPhaseStart("peak") + 0.1).share, 1);
    assert.equal(FS.floodPhaseAt(FS.floodWetDays() + 1).phase, "aftermath");
    // A cell the peak covers is reached in the rise, at the share its code says.
    for (let k = 0; k < s.code.length; k += 11) {
        const t = FS.floodReachShare(s, k, s.rise);
        const covered = FS.floodCovers(s, k, s.rise);
        assert.equal(t >= 0, covered);
        if (covered) assert.ok(FS.floodCovers(s, k, s.rise * FS.floodPhaseAt(FS.floodPhaseStart("rise") + t * 1.5 + 1e-9).share + 1e-9));
    }
});

test("from any flooded cell there is dry ground to make for, and a refuge is dry ground the water rings", () => {
    for (const s of sites) {
        for (let k = 0; k < s.code.length; k += 13) {
            if (!FS.floodCovers(s, k, s.rise)) continue;
            const e = FS.floodEscape(s, k, s.rise);
            assert.ok(e && e.metres > 0 && FS.floodDry(s, e.cell, s.rise), `${s.id} ${k}`);
        }
        for (const r of FS.floodRefuges(s, s.rise)) for (const c of r.cells) assert.ok(FS.floodDry(s, c, s.rise));
    }
});

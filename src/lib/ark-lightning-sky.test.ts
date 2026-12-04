import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {LIGHTNING_SLOT_MS, lightningPlace, thunderClaps} from "@/ark-scene/ambient-beds";

// Lane LOOK brief 3 item 3 (coordinator 70, 2026-12-04): the lightning lights the cloud where its thunder comes from.

test("each flash has one place, 0.6-8 km off, and its thunder comes from there, the sound's travel time later", () => {
    const claps = thunderClaps({fromMs: 0, toMs: 3_600_000, storm: 1});
    assert.ok(claps.length > 20);
    for (const clap of claps) {
        const place = lightningPlace(Math.floor(clap.flashAt / LIGHTNING_SLOT_MS));
        assert.ok(place.distanceKm >= 0.6 && place.distanceKm <= 8 && place.bearing >= 0 && place.bearing < 2 * Math.PI);
        assert.equal(clap.distanceKm, place.distanceKm);
        assert.ok(Math.abs(clap.at - clap.flashAt - (place.distanceKm / 0.343) * 1000) <= 1);
    }
});

test("the cloud deck lights round the flash's way; the weather effects set it, none with reduced motion; a far one flashes the picture less", () => {
    const lighting = readFileSync(path.join(process.cwd(), "src/ark-scene/lighting.ts"), "utf8");
    assert.match(lighting, /uniform vec4 lightning;/);
    assert.match(lighting, /lightning: ARK_LIGHTNING\}/);
    const fx = readFileSync(path.join(process.cwd(), "src/ark-scene/weather-fx.ts"), "utf8");
    assert.match(fx, /const flash = this\.reducedMotion \? 0 :/);
    assert.match(fx, /ARK_LIGHTNING\.value\.set\(Math\.sin\(bearing\) \* Math\.cos\(up\), Math\.sin\(up\), Math\.cos\(bearing\) \* Math\.cos\(up\), flash\);/);
    assert.match(fx, /\(1 \+ 1\.6 \* flash \* \(0\.3 \+ 0\.7 \* near\)\)/);
    const live = readFileSync(path.join(process.cwd(), "src/ark-scene/liveliness-scene.ts"), "utf8");
    assert.match(live, /lightningPlace: lightning > 0 \? lightningPlace\(Math\.floor\(this\.nowMs \/ LIGHTNING_SLOT_MS\)\) : null/);
});

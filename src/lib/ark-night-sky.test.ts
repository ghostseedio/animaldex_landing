import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {Matrix3, Vector3} from "three";
import {NIGHT_FRAGMENT, SKY_POLE, moonLitAt, starFrameAt, yearShare} from "@/ark-scene/night-sky";
import {sunAzimuth, sunElevation} from "@/lib/ark-daylight";

// Lane LOOK brief 3 item 1 (coordinator 70, 2026-12-04): the night sky.

const sunAt = (hours: number) => new Vector3().setFromSphericalCoords(1, ((90 - sunElevation(hours)) * Math.PI) / 180, (sunAzimuth(hours) * Math.PI) / 180);

test("the stars turn about the pole the sun's way, once a day and once more over the year", () => {
    assert.ok(SKY_POLE.y > 0.5 && SKY_POLE.y < 0.56, "the pole about 32° up");
    const frame = starFrameAt(21, 0.3);
    // A rotation: the pole stays put, lengths kept.
    assert.ok(SKY_POLE.clone().applyMatrix3(frame).distanceTo(SKY_POLE) < 1e-9);
    assert.ok(Math.abs(frame.determinant() - 1) < 1e-9);
    // A star fixed among the stars, seen from the scene an hour apart, moves round the pole as the sun does.
    const star = new Vector3(0.6, 0.3, 0.74).normalize();
    const seen = (hours: number) => star.clone().applyMatrix3(starFrameAt(hours, 0.3).clone().transpose());
    const sunSense = Math.sign(new Vector3().crossVectors(sunAt(11), sunAt(13)).dot(SKY_POLE));
    assert.equal(Math.sign(new Vector3().crossVectors(seen(21), seen(22)).dot(SKY_POLE)), sunSense);
    // The same sky a day later at the same hour of the same season, and the season moves it a turn over the year.
    const a = starFrameAt(21, 0.3).elements, b = starFrameAt(45, 0.3).elements, c = starFrameAt(21, 1.3).elements;
    for (let i = 0; i < 9; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-9 && Math.abs(a[i] - c[i]) < 1e-9);
    assert.ok(starFrameAt(21, 0.3, new Matrix3()).elements.some((v, i) => Math.abs(v - starFrameAt(21, 0.55).elements[i]) > 0.1));
    for (const ms of [0, -1e12, Date.UTC(2026, 11, 4)]) assert.ok(yearShare(ms) >= 0 && yearShare(ms) < 1);
});

test("the moon's disc is lit as much as its phase, on the sun's side", () => {
    for (const phase of [0.02, 0.12, 0.25, 0.4, 0.5, 0.7, 0.9]) {
        let lit = 0, all = 0;
        for (let i = 0; i < 200; i++) for (let j = 0; j < 200; j++) {
            const u = (i + 0.5) / 100 - 1, v = (j + 0.5) / 100 - 1;
            if (u * u + v * v > 1) continue;
            all++;
            lit += moonLitAt(u, v, phase);
        }
        const want = (1 - Math.cos(2 * Math.PI * phase)) / 2;
        assert.ok(Math.abs(lit / all - want) < 0.05, `phase ${phase}: ${(lit / all).toFixed(3)} lit, ${want.toFixed(3)} wanted`);
    }
    // A crescent: the limb toward the sun lit, the far limb dark; full: the middle lit; new: dark.
    assert.ok(moonLitAt(0.95, 0, 0.1) > 0.9 && moonLitAt(-0.95, 0, 0.1) === 0);
    assert.equal(moonLitAt(0, 0, 0.5), 1);
    assert.equal(moonLitAt(0, 0, 0), 0);
});

test("the night dome: stars dimmed by cloud, the moon's light and the dawn; the phase and the turn from the clock", () => {
    for (const uniform of ["realSun", "moonPhase", "moonLight", "cover", "starFrame"]) assert.match(NIGHT_FRAGMENT, new RegExp(`uniform \\w+ ${uniform};`));
    assert.match(NIGHT_FRAGMENT, /smoothstep\(0\.55, 0\.97, night\) \* \(1\.0 - smoothstep\(0\.25, 0\.85, cover\)\)/);
    for (const line of NIGHT_FRAGMENT.split("\n")) assert.ok(!/\S\s*#(if|endif|else|include)/.test(line), `a directive mid-line: ${line}`);
    const lighting = readFileSync(path.join(process.cwd(), "src/ark-scene/lighting.ts"), "utf8");
    assert.match(lighting, /cover: ARK_ENV\.cloud, starFrame: \{value: new Matrix3\(\)\}/);
    const index = readFileSync(path.join(process.cwd(), "src/ark-scene/index.ts"), "utf8");
    assert.match(index, /const setLight = \(\) => \{\s+lighting\.setSkyDate\(worldMs\(\)\);\s+lighting\.setHours\(hoursNow\(\), fog\);/);
});

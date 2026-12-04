import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {scrubGeometry} from "@/ark-scene/islands/wild/art/sandstone";

// LOOK (coordinator 70, 12-05: "the dark low-poly mounds (desert, mesa tops) look crude"): the canyon scrub is a shrub's
// crown of leafy clumps on stems, with foliage normals and its own shade, not a flat-shaded dome with a dark skirt.

test("the scrub: a crown held up off the ground (nothing overhangs it, only the stems go down), cheap, with its own shade and foliage normals", () => {
    const g = scrubGeometry();
    const pos = g.getAttribute("position");
    const col = g.getAttribute("color");
    assert.ok(g.getAttribute("normal"), "its own (foliage) normals");
    const tris = (g.getIndex()?.count ?? 0) / 3;
    assert.ok(tris > 200 && tris <= 600, `${tris} triangles`);
    let low = 0;
    let darkest = 1;
    let palest = 0;
    for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) < 0.07 - 1e-6) low++;
        darkest = Math.min(darkest, col.getX(i));
        palest = Math.max(palest, col.getX(i));
    }
    // (Only the stems' feet, four stems of two quads, reach the ground.)
    assert.ok(low <= 16, `${low} vertices under the crown's floor`);
    assert.ok(palest - darkest > 0.4, "shaded inside, pale at the tips");
    let maxR = 0;
    for (let i = 0; i < pos.count; i++) maxR = Math.max(maxR, Math.hypot(pos.getX(i), pos.getZ(i)));
    assert.ok(maxR < 0.62, `about a metre across at scale 1: ${maxR}`);
    const forms = readFileSync(path.join(process.cwd(), "src/ark-scene/islands/wild/art/landforms.ts"), "utf8");
    assert.match(forms, /new MeshStandardMaterial\(\{roughness: 1, metalness: 0, vertexColors: true\}\)/);
    assert.doesNotMatch(forms, /scrubMaterial = new MeshStandardMaterial\(\{[^}]*flatShading: true/);
});

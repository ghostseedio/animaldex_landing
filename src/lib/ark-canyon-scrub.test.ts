import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {sageLeafTexture, scrubGeometry} from "@/ark-scene/islands/wild/art/sandstone";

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

// LOOK (coordinator 70, 12-05: "the desert floor near the mesa has large flat polka-dot circles (red/brown/tan) that read
// as cartoon decals"): the mesa tops' gravel is lag gravel, small sub-angular stones of the ground's own tones shown by the
// light, with grit between, each layer faded to its average tone before it can alias.
test("the mesa tops' gravel: small sub-angular stones lit by the sun, casting their shadows on the sand, in clusters; no flat discs", () => {
    const src = readFileSync(path.join(process.cwd(), "src/ark-scene/islands/wild/art/sandstone.ts"), "utf8");
    assert.doesNotMatch(src, /q \* 6\.0; vec2 pi/, "not the 17 cm grid of round discs");
    assert.match(src, /float rad = 0\.07 \+ 0\.26 \* h2 \* h2 \* h2/, "stones mostly small");
    assert.match(src, /max\(abs\(e\.x\), abs\(e\.y\)\)/, "sub-angular, not round");
    assert.match(src, /sunW = normalize\(\(vec4\(directionalLights\[0\]\.direction, 0\.0\) \* viewMatrix\)\.xyz\);/, "the sun's own direction");
    assert.match(src, /stone \*= \(1\.0 \+ lit \* \(side \* facing \+ 0\.08\)\) \* \(1\.0 - 0\.16 \* rim\);/, "lit on the sun's side");
    assert.match(src, /float s3 = arkStoneT\(d \+ sp \* rad \* reach, h1, h2, h3, rad\);/, "a shadow cast away from the sun");
    assert.match(src, /float clump = smoothstep\(0\.32, 0\.72, snoise3/, "clusters and bare patches");
    assert.match(src, /float pebOn = 1\.0 - smoothstep\(0\.012, 0\.03, fwq\);/);
    assert.match(src, /float gritOn = 1\.0 - smoothstep\(0\.004, 0\.009, fwq\);/);
});

test("the scrub's far crown: two clumps, under a sixth of the full crown's triangles, the same size; binned by the eye past 32 m", () => {
    const tris = (lod: 0 | 1) => (scrubGeometry(lod).getIndex()?.count ?? 0) / 3;
    assert.ok(tris(1) <= 80 && tris(1) * 6 < tris(0), `${tris(1)} vs ${tris(0)}`);
    const box = (lod: 0 | 1) => {
        const g = scrubGeometry(lod);
        g.computeBoundingBox();
        return g.boundingBox!;
    };
    const near = box(0);
    const far = box(1);
    assert.ok(Math.abs(far.max.y - near.max.y) < 0.15, `height ${far.max.y} vs ${near.max.y}`);
    assert.ok(far.max.x - far.min.x > 0.6 * (near.max.x - near.min.x), "about as wide");
    const src = readFileSync(path.join(process.cwd(), "src/ark-scene/islands/wild/art/landforms.ts"), "utf8");
    assert.match(src, /const SCRUB_NEAR = 32;/);
    assert.match(src, /scrubFar = new InstancedMesh\(scrubGeometry\(1\), scrubMaterial, bushes\.length\);/);
    assert.match(src, /const place = \(eye: Vector3\) => \{\n\s+placeScrub\(eye\);/);
});

// LOOK (coordinator 70, 12-06: "the twiggy, more open sagebrush", on the WebGPU path; WebGL's crown frozen as it was):
// three stems from one foot, three twigs each, the leaves in small tufts at and along the twigs, sky between.
test("the node build's scrub: gnarled twigs under alpha-cut silver leaf sprays (no balls), as cheap; WebGL's crown unchanged", () => {
    const legacy = scrubGeometry();
    const was = process.env.ARK_GPU;
    process.env.ARK_GPU = "webgpu";
    try {
        const g = scrubGeometry();
        const pos = g.getAttribute("position");
        const uv = g.getAttribute("uv");
        const tris = (g.getIndex()?.count ?? 0) / 3;
        assert.ok(tris > 300 && tris <= 600, `${tris} triangles`);
        assert.ok(uv && uv.count === pos.count, "every vertex has its place in the leaf texture");
        // The leaf cards (uv off the bark's corner): many, small, and every one a flat quad (no ball's rings).
        let cardVerts = 0;
        for (let i = 0; i < uv.count; i++) if (uv.getX(i) !== 0.02) cardVerts++;
        assert.ok(cardVerts / 4 >= 80, `${cardVerts / 4} leaf cards`);
        let low = 0;
        let maxR = 0;
        for (let i = 0; i < pos.count; i++) {
            if (pos.getY(i) < 0.06 - 1e-6) low++;
            maxR = Math.max(maxR, Math.hypot(pos.getX(i), pos.getZ(i)));
        }
        assert.ok(low <= 12, `only the three stems' feet reach the ground: ${low}`);
        assert.ok(maxR < 0.66, `about a metre across at scale 1: ${maxR}`);
        // The leaves' texture: fine leaves with gaps between (cut), and an opaque corner for the bark.
        const tex = sageLeafTexture();
        const data = tex.image.data as Uint8Array;
        let clear = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] < 107) clear++;
        const share = clear / (data.length / 4);
        assert.ok(share > 0.3 && share < 0.85, `gaps between the leaves: ${share}`);
        assert.equal(data[3], 255);
        const far = scrubGeometry(1);
        assert.equal(far.getAttribute("position").count, (() => {
            delete process.env.ARK_GPU;
            return scrubGeometry(1).getAttribute("position").count;
        })(), "the far crown the same on both");
    } finally {
        if (was === undefined) delete process.env.ARK_GPU;
        else process.env.ARK_GPU = was;
    }
    assert.equal(scrubGeometry().getAttribute("position").count, legacy.getAttribute("position").count, "WebGL's as it was");
    assert.equal(scrubGeometry().getAttribute("uv"), undefined, "WebGL's has no leaf cards");
});

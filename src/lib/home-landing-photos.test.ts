import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";

const root = join(process.cwd(), "src");
const read = (file: string) => readFileSync(join(root, file), "utf8");
const home = read("app/[locale]/(composited)/(home)/page.tsx");

test("the landing page leads with the motto and people's photographs, in order", () => {
    assert.match(home, /<h1[^>]*>\{t\("hero\.slogan"\)\}<\/h1>/);
    const order = ["<HomeHero", "<HomePhotoWall", 'id="home-steps-title"', 'id="home-lesson-title"', 'id="home-talk-title"', "<HomeRobloxBand", "<HomeArkBand", 'id="home-app-title"'];
    let at = -1;
    for (const marker of order) {
        const next = home.indexOf(marker);
        assert.ok(next > at, `${marker} comes after the one before it`);
        at = next;
    }
    assert.match(home, /export const revalidate = 86400/);
});

test("the Ark's clock, food chain and populations left the landing page for How the Ark works, not deleted", () => {
    for (const gone of ["HomeArkDay", "HomeArkPopulations", "HomeFoodChains", "HomeRhythm", "HomeLiveNumbers", "HomeArkHero"]) assert.doesNotMatch(home, new RegExp(gone), gone);
    const bands = read("app/[locale]/(composited)/ark/how-it-works/ark-live-bands.tsx");
    for (const kept of ["HomeArkDay", "HomeArkPopulations", "HomeFoodChains", "HomeRhythm"]) assert.match(bands, new RegExp(kept), kept);
    assert.match(read("app/[locale]/(composited)/ark/how-it-works/ark-how-view.tsx"), /\{await ArkLiveBands\(\{locale\}\)\}/);
});

test("the photo wall is real public captures: thumbnails, no originals, no drag, under the site's capture media guard", () => {
    const wall = read("app/[locale]/(composited)/(home)/_components/home-photo-wall.tsx");
    assert.match(wall, /draggable=\{false\}/);
    assert.match(wall, /data-capture-media/);
    assert.doesNotMatch(wall, /getCaptureImageRoute|\/api\/capture-images\/\$/);
    // The photos are /api/capture-images/... renditions, which is what the document-level guard keys on.
    assert.match(read("lib/capture-media-guard.ts"), /capture-images/);
    assert.match(read("app/[locale]/layout.tsx"), /<CaptureMediaGuard \/>/);
    assert.match(read("data/home-photo-wall.ts"), /toCaptureCardThumbnailRoute\(full\)/);
});

test("EN and ID carry the same landing keys, and the motto is the hero's one tagline", () => {
    const en = JSON.parse(read("data/locales/en.json")).landing;
    const id = JSON.parse(read("data/locales/id.json")).landing;
    for (const group of ["hero", "wall", "steps", "lesson", "talk", "roblox", "ark"]) {
        assert.deepEqual(Object.keys(id[group]).sort(), Object.keys(en[group]).sort(), group);
    }
    assert.equal(en.hero.slogan, "Every animal has a lesson.");
    assert.equal(id.hero.slogan, "Setiap hewan punya pelajaran.");
    assert.match(en.hero.sub, /teaches you its lesson\.$/);
    assert.equal(en.steps.s3Title, "Learn its lesson");
    // The user-facing word is Lesson, never Power.
    for (const key of ["hero", "wall", "steps", "lesson", "roblox", "ark"]) assert.doesNotMatch(JSON.stringify(en[key]), /\bPower\b/i, key);
});

import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";

const root = join(process.cwd(), "src");
const read = (file: string) => readFileSync(join(root, file), "utf8");
const home = read("app/[locale]/(composited)/(home)/page.tsx");

test("the landing page opens on the live Ark under the motto, then the app's loop: photograph, its lesson, watch (owner 12-11; the order of the app since 12-29)", () => {
    assert.match(home, /<h1[^>]*>\{t\("hero\.slogan"\)\}<\/h1>/);
    const order = ["<HomeArkHero", "<StoreBadges locale={locale} placement=\"home_hero\"", "<HomePhotoWall", 'id="home-lesson-title"', "<HomeArkDay", 'id="home-talk-title"', "<HomeRobloxBand", 'id="home-app-title"'];
    let at = -1;
    for (const marker of order) {
        const next = home.indexOf(marker);
        assert.ok(next > at, `${marker} comes after the one before it`);
        at = next;
    }
    assert.match(home, /export const revalidate = 86400/);
});

test("the food chain, populations and rhythm stay on How the Ark works; the clock is on both", () => {
    for (const gone of ["HomeArkPopulations", "HomeFoodChains", "HomeRhythm", "HomeLiveNumbers"]) assert.doesNotMatch(home, new RegExp(gone), gone);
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
    for (const group of ["hero", "wall", "steps", "lesson", "talk", "roblox", "ark", "pins", "day"]) {
        assert.deepEqual(Object.keys(id[group]).sort(), Object.keys(en[group]).sort(), group);
    }
    assert.equal(en.hero.slogan, "Every animal has a lesson.");
    assert.equal(id.hero.slogan, "Setiap hewan punya pelajaran.");
    assert.match(en.hero.sub, /^Photograph any animal\..*learn its lesson, and you steer\.$/);
    assert.equal(en.steps.talkTitle, "Know your animals. Steer yourself.");
    assert.equal(en.steps.s3Title, "Learn its lesson");
    // The user-facing word is Lesson, never Power.
    for (const key of ["hero", "wall", "steps", "lesson", "roblox", "ark"]) assert.doesNotMatch(JSON.stringify(en[key]), /\bPower\b/i, key);
});

test("the hero's pins: real Ark animals by their own public photos, thumbnails only, placed by the live world", () => {
    const pins = read("app/[locale]/(composited)/(home)/_components/home-ark-pins.tsx");
    assert.match(pins, /draggable=\{false\}/);
    assert.match(pins, /data-capture-media/);
    assert.match(pins, /loading="lazy"/);
    assert.match(pins, /type: "ark:pins"/);
    assert.doesNotMatch(pins, /getCaptureImageRoute/);
    const data = read("data/home-photo-wall.ts");
    // Pins come from the same vetted rows as the wall, then only animals aboard now whose bringer still owns the photo.
    assert.match(data, /readAboard\(url, adults, revalidate\)/);
    assert.match(data, /status=in\.\(present,recovering\)/);
    assert.match(data, /show_name=eq\.false/);
    const embed = readFileSync(join(process.cwd(), "public/ark/embed.html"), "utf8");
    assert.match(embed, /message\.type === "ark:pins"/);
    assert.match(embed, /tell\(\{type: "ark:pins", pins: pins\}\)/);
});

/**
 * The pictures of a shared profile (`/u/<name>`): the page's own loader gives the addresses, the real picture route
 * answers them, and only the network is stood in for by a made-up database and storage that count.
 */
import test, {beforeEach} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import sharp from "sharp";

process.env.SUPABASE_URL = "https://testref.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";

const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
stub("server-only", {});
stub("next/headers", {cookies: () => ({getAll: () => [], get: () => undefined, set() {}}), headers: () => new Headers()});
stub("next/cache", {unstable_cache: (load: unknown) => load, revalidateTag() {}, revalidatePath() {}, unstable_noStore() {}});

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PERSON = uuid(900);
const folder = (n: number) => `${PERSON}/${uuid(n)}`;
const original = (n: number) => `${folder(n)}/photo.jpg`;
const small = (n: number) => `${folder(n)}/derived/${uuid(5000 + n)}/card_640.jpg`;
const card = (n: number) => ({capture_id: uuid(n), profile_username: "someone", animal_name: "Red Fox", normalized_identity_key: "red_fox", score: 5, capture_created_at: "2026-12-01T00:00:00Z", image_media_kind: "photo"});

let feed: Array<ReturnType<typeof card>> = [];
let asked: string[] = [];
let opened: string[] = [];
let isPublic: (path: string) => boolean = () => true;
let smallPathOf: (n: number) => string | null = small;
let photos: {full: Buffer; card: Buffer};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});
const idsIn = (value: string | null) => Array.from((value ?? "").matchAll(/[0-9a-f]{8}-[0-9a-f-]{27}/g), (match) => match[0]);
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.protocol === "data:") return realFetch(input, init);
    await new Promise((resolve) => setImmediate(resolve));
    if (url.pathname.startsWith("/storage/v1/object/authenticated/")) {
        const path = url.pathname.replace("/storage/v1/object/authenticated/captures/", "");
        opened.push(path);
        return new Response(new Uint8Array(path.includes("/derived/") ? photos.card : photos.full), {headers: {"Content-Type": "image/jpeg"}});
    }
    const table = url.pathname.split("/").pop() ?? "";
    asked.push(table);
    if (table === "capture_object_is_discoverable") return json(isPublic(JSON.parse(String(init?.body)).p_name));
    if (table === "discover_feed_v1") return json(feed);
    if (table === "profiles") return json([{id: PERSON, username: "someone", display_name: "Someone"}]);
    if (table === "capture_images") {
        return json(idsIn(url.searchParams.get("capture_id") ?? url.searchParams.get("or")).filter((id) => id !== PERSON).slice(0, 60).map((id) => {
            const n = Number(id.slice(-12));
            return {capture_id: id, storage_bucket: "captures", storage_path: original(n), mime_type: "image/jpeg", media_kind: "photo", sort_order: 0,
                card_640_storage_bucket: "captures", card_640_storage_path: smallPathOf(n)};
        }));
    }
    return url.pathname.includes("/rpc/") ? json({}, 404) : json([]);
}) as typeof fetch;

// (Before the routes load: they keep hold of the clock.)
const realNow = Date.now;
let later = 0;
Date.now = () => realNow() + later;

const {NextRequest} = require("next/server") as typeof import("next/server");

async function pageOf(from: number, count: number) {
    feed = Array.from({length: count}, (_, i) => card(from + i));
    const profile = await (require("@/data/public-profiles") as typeof import("@/data/public-profiles")).getPublicProfileCard("someone");
    return (profile?.recentCaptures ?? []).map((capture) => capture.imageSrc);
}

function open(address: string): Promise<Response> {
    const url = new URL(address, "https://animaldex.app");
    const {GET} = require("@/app/api/capture-images/[captureId]/route") as typeof import("@/app/api/capture-images/[captureId]/route");
    return GET(new NextRequest(url), {params: {captureId: url.pathname.split("/")[3]}});
}

beforeEach(async () => {
    const flat = (width: number, height: number) => sharp({create: {width, height, channels: 3, background: "#5a6e50"}}).jpeg().toBuffer();
    photos ??= {full: await flat(960, 1280), card: await flat(480, 640)};
    asked = [];
    opened = [];
    later = 0;
    isPublic = () => true;
    smallPathOf = small;
});

test("a grid of 48 is one question for its pictures, then only each file's own access question", async () => {
    const addresses = await pageOf(1, 48);
    assert.equal(addresses.length, 48);
    assert.equal(asked.filter((table) => table === "capture_images").length, 1);

    asked = [];
    const answers = await Promise.all(addresses.map(open));
    for (const answer of answers) {
        assert.equal(answer.status, 200);
        assert.equal(answer.headers.get("content-type"), "image/jpeg");
    }
    assert.deepEqual(Array.from(new Set(asked)), ["capture_object_is_discoverable"]);
    assert.equal(asked.length, 48);
    assert.equal(opened.length, 48);
    assert.ok(opened.every((path) => path.endsWith("/card_640.jpg")), "never the full photo");

    // A second visitor within the hour: nothing is opened again.
    opened = [];
    await Promise.all(addresses.map(open));
    assert.equal(opened.length, 0);
});

test("a small copy that is not public is not shown and not even opened, whatever the page said", async () => {
    const [closed, shown] = await pageOf(101, 2);
    isPublic = (path) => path !== small(101);
    const no = await open(closed);
    assert.equal(no.status, 307);
    assert.doesNotMatch(no.headers.get("location") ?? "", /storage|captures/);
    assert.deepEqual(opened, []);
    assert.equal((await open(shown)).status, 200);
});

test("a small copy made while it was public closes with the photo", async () => {
    const [address] = await pageOf(201, 1);
    assert.equal((await open(address)).status, 200);
    isPublic = () => false;
    later = 6 * 60_000;
    assert.equal((await open(address)).status, 307);
});

test("pictures begun with the page are finished for the browser, without a second question; a closed one is not opened", async () => {
    const addresses = await pageOf(501, 3);
    const {smallPictureOf} = require("@/data/profile-grid-pictures") as typeof import("@/data/profile-grid-pictures");
    const {prepareCapturePhotos} = require("@/lib/capture-photo-response") as typeof import("@/lib/capture-photo-response");
    isPublic = (path) => path !== small(502);
    asked = [];
    prepareCapturePhotos(addresses.flatMap((address) => smallPictureOf(address) ?? []));
    const answers = await Promise.all(addresses.map(open));
    assert.deepEqual(answers.map((answer) => answer.status), [200, 307, 200]);
    assert.equal(asked.length, 3, "one question per picture, shared");
    assert.deepEqual(opened.sort(), [small(501), small(503)]);
});

test("a card without a real small copy keeps its old address", async () => {
    smallPathOf = (n) => (n === 301 ? null : n === 302 ? original(n) : small(n));
    const addresses = await pageOf(301, 3);
    assert.equal(addresses[0], `/api/capture-images/${uuid(301)}`);
    assert.equal(addresses[1], `/api/capture-images/${uuid(302)}`);
    assert.match(addresses[2], /card_640\.jpg$/);
});

test("the Ark's copy without a name and the profile's with one are never each other's", async () => {
    const {getBrandedCapturePhoto} = require("@/lib/capture-photo-branding") as typeof import("@/lib/capture-photo-branding");
    const named = await getBrandedCapturePhoto("captures", original(401), async () => "someone", {named: true});
    const unnamed = await getBrandedCapturePhoto("captures", original(401), async () => null);
    assert.ok(named && unnamed);
    assert.ok(!named.equals(unnamed));
});

test("the small copy carries the same watermark as the full photo, only smaller with it", async () => {
    const {brandCapturePhoto} = require("@/lib/capture-photo-compose") as typeof import("@/lib/capture-photo-compose");
    const grey = (photo: Buffer) => sharp(photo).resize(240, 320, {fit: "fill"}).greyscale().raw().toBuffer();
    const [plain, full, copy] = await Promise.all([
        grey(photos.card),
        brandCapturePhoto(photos.full, "someone").then(grey),
        brandCapturePhoto(photos.card, "someone", {smallCopy: true}).then(grey)
    ]);
    const apart = (a: Buffer, b: Buffer) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
    assert.ok(apart(copy, plain) > 1.5, `the watermark is there (${apart(copy, plain)})`);
    assert.ok(apart(copy, full) < apart(copy, plain) / 3, `and where the full photo has it (${apart(copy, full)} of ${apart(copy, plain)})`);
});

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const opens = (sent: Record<string, string>) => (require("@/lib/person-opens-page") as typeof import("@/lib/person-opens-page")).personOpensPage(new Headers(sent));
const NAVIGATION = {"sec-fetch-mode": "navigate", "sec-fetch-dest": "document"};

test("a browser opening the page begins the pictures", () => {
    assert.equal(opens({...NAVIGATION, "user-agent": IPHONE}), true);
    // Not a browser that only loads the page ahead, a frame, or a script's own request.
    assert.equal(opens({...NAVIGATION, "user-agent": IPHONE, "sec-purpose": "prefetch;prerender"}), false);
    assert.equal(opens({...NAVIGATION, "sec-fetch-dest": "iframe", "user-agent": IPHONE}), false);
    assert.equal(opens({"sec-fetch-mode": "cors", "sec-fetch-dest": "empty", "user-agent": IPHONE}), false);
});

test("a crawler does not, whether it is silent about itself or loads pages with a real browser", () => {
    assert.equal(opens({"user-agent": IPHONE}), false);
    for (const agent of ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Mozilla/5.0 (compatible; bingbot/2.0)", "Mozilla/5.0 (compatible; GPTBot/1.2)", ""]) {
        assert.equal(opens({"user-agent": agent}), false, agent);
        assert.equal(opens({...NAVIGATION, "user-agent": agent}), false, `${agent}, as a browser`);
    }
});

test("a link preview does not", () => {
    for (const agent of ["WhatsApp/2.24.6.77 A", "facebookexternalhit/1.1", "TelegramBot (like TwitterBot)", "Slackbot-LinkExpanding 1.0", "Mozilla/5.0 (compatible; Discordbot/2.0)"]) {
        assert.equal(opens({"user-agent": agent}), false, agent);
    }
});

test("the page begins the first pictures only for a person opening it, never for the owner", () => {
    const page = readFileSync("src/app/[locale]/(composited)/u/[handle]/profile-page-body.tsx", "utf8");
    assert.match(page, /if \(!viewer\.isOwner && personOpensPage\(headers\(\)\)\) \{[^}]*?prepareCapturePhotos\(/);
    assert.equal((page.match(/prepareCapturePhotos\(/g) ?? []).length, 1);
});

test("the grid's first rows are asked for at once, the rest when they come near", () => {
    const grid = readFileSync("src/app/[locale]/(composited)/u/[handle]/profile-content.tsx", "utf8");
    assert.match(grid, /priority=\{first\}/);
    assert.match(grid, /first=\{index < PROFILE_FIRST_PICTURES\}/);
});

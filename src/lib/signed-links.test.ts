/**
 * How often the pages ask storage for a signed link. The pages' own loaders give the addresses of their photos, the real
 * routes answer them, and only the network is stood in for: a made-up database and a made-up storage that counts.
 */
import test, {beforeEach} from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL = "https://testref.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";

const stub = (name: string, exports: unknown) => {
    const id = require.resolve(name);
    require.cache[id] = {id, filename: id, loaded: true, exports} as unknown as NodeModule;
};
let jar: Array<{name: string; value: string}> = [];
stub("server-only", {});
// (The picture work has its own test; here only who opens the file, and how.)
stub("./capture-photo-compose", {brandCapturePhoto: async (photo: Buffer) => photo});
stub("next/headers", {cookies: () => ({getAll: () => jar, get: (name: string) => jar.find((one) => one.name === name), set() {}}), headers: () => new Headers()});
stub("next/cache", {unstable_cache: (load: unknown) => load, revalidateTag() {}, revalidatePath() {}, unstable_noStore() {}});

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const PHOTOGRAPHER = uuid(900);
const pathOf = (n: number) => `${PHOTOGRAPHER}/${uuid(n)}/photo.jpg`;

/** Made-up cards. Each page has its own, so the pages do not help one another. */
const card = (n: number) => ({
    capture_id: uuid(n), user_id: PHOTOGRAPHER, animal_name: "Red Fox", scientific_name: "Vulpes vulpes", normalized_identity_key: "red_fox",
    identity_kind: "species", profile_username: "someone", profile_user_id: PHOTOGRAPHER, capture_grade: 9, score: 100 - (n % 50), zoo_or_wild: "Wild", human_context: "Free-ranging",
    location_display_label: "Scotland · United Kingdom", location_lat: 57.1, confidence: 0.97, feed_activity_at: "2026-12-01T00:00:00Z", capture_created_at: "2026-12-01T00:00:00Z",
    image_bucket: "captures", image_path: pathOf(n), image_mime_type: "image/jpeg", image_media_kind: "photo",
    image_quality: "clear", authenticity: "likely_authentic", validity: "valid_live_capture", originality: "false", authenticity_signals: []
});
/** (The home page never shows a species twice, so its cards need different ones.) */
const WALL_SPECIES = ["red_deer", "gray_wolf", "brown_bear", "lion", "tiger", "leopard", "cheetah", "african_elephant", "plains_zebra", "giraffe",
    "moose", "bald_eagle", "snowy_owl", "barn_owl", "american_bison", "jaguar", "cougar", "polar_bear", "red_fox", "raccoon"];
const wallCards = WALL_SPECIES.map((key, i) => ({...card(100 + i), user_id: uuid(800 + i), profile_username: `someone${i}`, normalized_identity_key: key, animal_name: key.replace(/_/g, " "), scientific_name: null}));
const cards = (from: number, count: number) => Array.from({length: count}, (_, i) => card(from + i));

let signQuestions = 0;
let openedDirectly = 0;
let linkNumber = 0;
let storage: "normal" | "no lists" | "refuses the key" | "down" = "normal";
let publicFiles: (path: string) => boolean = () => true;
let missingFiles: (path: string) => boolean = () => false;
let feed: unknown[] = [];
let jpeg: Buffer;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});
const picture = () => new Response(new Uint8Array(jpeg), {headers: {"Content-Type": "image/jpeg"}});
const linkTo = (file: string, seconds: number) => `/object/sign/${file}?token=t${++linkNumber}&ends=${Date.now() + seconds * 1000}`;

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.protocol === "data:") return realFetch(input, init);
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    await new Promise((resolve) => setImmediate(resolve));
    const file = /^\/storage\/v1\/(object\/sign|object\/authenticated|render\/image\/authenticated)\/(.+)$/.exec(url.pathname);
    if (file) {
        const [, kind, name] = file;
        if (storage === "down") return json({}, 503);
        if (kind === "object/sign" && method === "POST") {
            signQuestions += 1;
            if (body.paths) {
                if (storage === "no lists") return json({statusCode: "400", error: "bad request"}, 400);
                // In another order than asked: only the path says whose link it is.
                return json([...body.paths].reverse().map((path: string) => missingFiles(path)
                    ? {error: "Either the object does not exist or you do not have access to it", path, signedURL: null}
                    : {error: null, path, signedURL: linkTo(`${name}/${path}`, body.expiresIn)}));
            }
            return missingFiles(name) ? json({statusCode: "404", error: "not_found", message: "Object not found"}, 400) : json({signedURL: linkTo(name, body.expiresIn)});
        }
        if (kind !== "object/sign") {
            if (storage === "refuses the key") return json({statusCode: "403", error: "Unauthorized"}, 400);
            openedDirectly += 1;
        }
        return missingFiles(name) ? json({statusCode: "404", error: "not_found"}, 400) : picture();
    }
    if (url.pathname.endsWith("/rpc/capture_object_is_discoverable")) return json(publicFiles(body.p_name));
    if (url.pathname.endsWith("/discover_feed_v1")) return json(feed);
    if (url.pathname.endsWith("/capture_images")) {
        const id = /[0-9a-f-]{36}/.exec(url.searchParams.get("capture_id") ?? url.searchParams.get("or") ?? "")?.[0];
        const n = Number(id?.slice(-12));
        return json(id ? [{capture_id: id, storage_bucket: "captures", storage_path: pathOf(n), mime_type: "image/jpeg", media_kind: "photo", sort_order: 0}] : []);
    }
    if (url.pathname.endsWith("/profiles")) return json([{id: PHOTOGRAPHER, username: "someone", display_name: "Someone"}]);
    if (url.pathname.endsWith("/profile_age_consent")) return json(Array.from({length: 20}, (_, i) => ({user_id: uuid(800 + i), birth_year: 1980})));
    return url.pathname.includes("/rpc/") ? json({code: "PGRST202", message: "not there"}, 404) : json([]);
}) as typeof fetch;

const realNow = Date.now;
let later = 0;
Date.now = () => realNow() + later;
console.warn = () => {};

const HOUR = 3_600_000;
const host = globalThis as Record<string, any>;
/** As after a restart: nothing remembered. */
const forget = () => {
    host.__animalDexSignedUrlCache?.clear();
    for (const shelf of Object.values(host.__animalDexBrandedPhotoShelves ?? {}) as Array<{cache: Map<string, unknown>}>) shelf.cache.clear();
};

beforeEach(async () => {
    jpeg ??= await (require("sharp") as typeof import("sharp"))({create: {width: 64, height: 48, channels: 3, background: "#456"}}).jpeg().toBuffer();
    forget();
    signQuestions = openedDirectly = later = 0;
    storage = "normal";
    publicFiles = () => true;
    missingFiles = () => false;
    jar = [];
});

const {NextRequest} = require("next/server") as typeof import("next/server");
const links = () => require("@/lib/capture-storage-image") as typeof import("@/lib/capture-storage-image");

/** What the browser asks when it draws `<img src={address}>`. */
async function open(address: string): Promise<Response> {
    const url = new URL(address, "https://animaldex.app");
    const request = new NextRequest(url);
    const [, , route, id, last] = url.pathname.split("/");
    if (route === "species-images") return require("@/app/api/species-images/[slug]/route").GET(request, {params: {slug: id}});
    if (route === "capture-media") return require("@/app/api/capture-media/[captureId]/route").GET(request, {params: {captureId: id}});
    assert.equal(route, "capture-images", address);
    return (last === "card" ? require("@/app/api/capture-images/[captureId]/card/route") : require("@/app/api/capture-images/[captureId]/route"))
        .GET(request, {params: {captureId: id}});
}

/** The photos of each page, from the page's own loader. */
const PAGES: Record<string, () => Promise<string[]>> = {
    "the home page": async () => {
        feed = wallCards;
        const wall = await (require("@/data/home-photo-wall") as typeof import("@/data/home-photo-wall")).readHomePhotoWall();
        return [...wall.wall.map((one) => one.thumb), ...[wall.stepsPhoto, wall.lessonPhoto].flatMap((one) => (one ? [one.medium] : []))];
    },
    "Discover": async () => {
        feed = cards(200, 20);
        const {timeline} = await (require("@/data/discover-timeline") as typeof import("@/data/discover-timeline")).getDiscoverTimelineBundle(20);
        return timeline.flatMap((item) => ("imageSrc" in item && typeof item.imageSrc === "string" ? [item.imageSrc] : []));
    },
    "a profile": async () => {
        feed = cards(300, 20);
        const profile = await (require("@/data/public-profiles") as typeof import("@/data/public-profiles")).getPublicProfileCard("someone");
        return Array.from(new Set([...(profile?.topCaptures ?? []), ...(profile?.recentCaptures ?? [])].map((one) => one.imageSrc)));
    },
    "an animal's page": async () => {
        feed = cards(400, 12);
        const {getSpeciesRankings} = require("@/data/species-rankings") as typeof import("@/data/species-rankings");
        const {getSpeciesImageRoute} = require("@/lib/species-image-public") as typeof import("@/lib/species-image-public");
        const fox = (require("@/data/species") as typeof import("@/data/species")).getSpeciesBySlug("red-fox");
        assert.ok(fox);
        return (await getSpeciesRankings(fox)).map((one) => `${getSpeciesImageRoute("red-fox", one.captureId)}&thumbnail=1`);
    }
};

/** Questions to storage when each page is opened once an hour for a day, before this change (measured with this same test). */
const BEFORE: Record<string, number> = {"the home page": 336, "Discover": 480, "a profile": 480, "an animal's page": 288};

for (const [page, photosOf] of Object.entries(PAGES)) {
    test(`${page}, opened once an hour for a day, asks storage for at most half the links it did`, async () => {
        const photos = await photosOf();
        assert.ok(photos.length >= 10, `${page} has photos (${photos.length})`);
        for (let hour = 0; hour < 24; hour++) {
            later = hour * HOUR;
            const answers = await Promise.all(photos.map(open));
            for (const [i, answer] of answers.entries()) {
                const to = answer.headers.get("location");
                assert.ok(answer.status === 200 || to?.includes("/object/sign/"), `${photos[i]}: a photo, not the placeholder (${answer.status} ${to})`);
                if (to) assert.match(answer.headers.get("cache-control") ?? "", /^private/, "a link is never kept in a shared cache");
                // The browser may use a kept redirect for 35 minutes.
                if (to) assert.ok(Number(new URL(to).searchParams.get("ends")) - Date.now() > 35 * 60_000, "the link outlives the redirect");
            }
        }
        if (process.env.PRINT_SIGNED_LINKS) console.log(`${page}: ${photos.length} photos, ${signQuestions} questions for links, ${openedDirectly} opened directly`);
        assert.ok(signQuestions * 2 <= BEFORE[page], `${signQuestions} now, ${BEFORE[page]} before`);
    });
}

const a = pathOf(1), b = pathOf(2), c = pathOf(3);

test("a list is one question, and every file gets its own link back", async () => {
    const {createSignedStorageUrl} = links();
    missingFiles = (path) => path.endsWith(b);
    const [first, second, third] = await Promise.all([a, b, c].map((path) => createSignedStorageUrl("captures", path)));
    assert.equal(signQuestions, 1);
    assert.ok(first?.includes(a) && third?.includes(c));
    assert.equal(second, null);
    // Another bucket and another life are other questions; the known files are none.
    signQuestions = 0;
    await Promise.all([createSignedStorageUrl("captures", a), createSignedStorageUrl("capture-media", a), createSignedStorageUrl("captures", a, 3600)]);
    assert.equal(signQuestions, 2);
});

test("storage that takes no list is asked file by file", async () => {
    storage = "no lists";
    const urls = await Promise.all([a, c].map((path) => links().createSignedStorageUrl("captures", path)));
    assert.ok(urls[0]?.includes(a) && urls[1]?.includes(c));
});

test("a link is kept for three quarters of its life, never to its end", async () => {
    const {createSignedStorageUrl, signedUrlKeepSeconds} = links();
    for (const life of [600, 3600, 24 * 3600]) assert.equal(signedUrlKeepSeconds(life), life * 3 / 4);
    const first = await createSignedStorageUrl("captures", a, 3600);
    later = 44 * 60_000;
    assert.equal(await createSignedStorageUrl("captures", a, 3600), first);
    later = 46 * 60_000;
    assert.notEqual(await createSignedStorageUrl("captures", a, 3600), first);
});

test("a missing file is asked again after a minute, a failure at once", async () => {
    const {createSignedStorageUrl} = links();
    missingFiles = () => true;
    assert.equal(await createSignedStorageUrl("captures", a), null);
    assert.equal(await createSignedStorageUrl("captures", a), null);
    assert.equal(signQuestions, 1);
    missingFiles = () => false;
    later = 61_000;
    assert.ok(await createSignedStorageUrl("captures", a));
    storage = "down";
    assert.equal(await createSignedStorageUrl("captures", c), null);
    storage = "normal";
    assert.ok(await createSignedStorageUrl("captures", c));
});

test("the server opens a file without a link, and through one where storage refuses the key", async () => {
    const {fetchStoredFile} = links();
    assert.equal((await fetchStoredFile("captures", a))?.status, 200);
    assert.deepEqual([signQuestions, openedDirectly], [0, 1]);
    storage = "refuses the key";
    assert.equal((await fetchStoredFile("captures", a))?.status, 200);
    assert.deepEqual([signQuestions, openedDirectly], [1, 1]);
    storage = "normal";
    missingFiles = () => true;
    assert.equal((await fetchStoredFile("captures", b))?.ok, false);
    assert.equal(signQuestions, 1, "a file that is not there is not asked for twice");
});

test("a photo that is not public stays closed to a stranger, also when its link is already known", async () => {
    const query = (n: number) => `?${new URLSearchParams({bucket: "captures", path: pathOf(n), kind: "photo"})}`;
    const known = await links().createSignedStorageUrl("captures", pathOf(501), undefined, {width: 640, height: 480, quality: 76, resize: "cover"});
    assert.ok(known);
    await links().createSignedStorageUrl("captures", pathOf(501));
    signQuestions = 0;
    publicFiles = () => false;
    for (const address of [
        `/api/capture-images/${uuid(501)}/card${query(501)}`,
        `/api/capture-images/${uuid(501)}${query(501)}`,
        `/api/capture-media/${uuid(501)}${query(501).replace("kind=photo", "kind=video")}`,
        `/api/species-images/red-fox?captureId=${uuid(501)}&thumbnail=1`
    ]) {
        const answer = await open(address);
        assert.match(answer.headers.get("location") ?? "", /species-no-image/, address);
    }
    assert.deepEqual([signQuestions, openedDirectly], [0, 0]);
});

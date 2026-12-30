/**
 * The photo of a small box (a grid tile, a list row): the real picture routes answer, and only the network is stood in
 * for by a made-up database and storage that remember what was asked.
 */
import test, {beforeEach} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import sharp from "sharp";
import {smallPhoto} from "./small-photo";
import {SPECIES_NO_IMAGE_SRC} from "./species-image-public";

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
let reader: string | null = null;
stub("@/lib/capture-photo-viewer", {
    requestHasSession: () => reader !== null,
    viewerTookPhoto: async (_request: unknown, path: string) => reader !== null && path.startsWith(`${reader}/`)
});

/** Card 700 and up came from Instagram: their photos lie in the import folder. */
const folder = (n: number) => (n >= 700 ? `${PERSON}/imports/${uuid(n)}` : `${PERSON}/${uuid(n)}`);
const original = (n: number) => `${folder(n)}/${n >= 700 ? "17900000000000000" : "primary"}.jpg`;
const small = (n: number) => `${folder(n)}/derived/${uuid(5000 + n)}/card_640.jpg`;

let opened: string[] = [];
let isPublic = true;
let smallPathOf: (n: number) => string | null = small;
let photos: {full: Buffer; card: Buffer};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {"Content-Type": "application/json"}});
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.protocol === "data:") return realFetch(input, init);
    if (url.pathname.startsWith("/storage/v1/object/authenticated/")) {
        const path = url.pathname.replace("/storage/v1/object/authenticated/captures/", "");
        opened.push(path);
        return new Response(new Uint8Array(path.includes("/derived/") ? photos.card : photos.full), {headers: {"Content-Type": "image/jpeg"}});
    }
    if (url.pathname.startsWith("/storage/v1/object/sign/captures")) {
        const path = url.pathname.replace("/storage/v1/object/sign/captures/", "");
        return json({signedURL: `/object/sign/captures/${path}?token=t`});
    }
    const table = url.pathname.split("/").pop() ?? "";
    if (table === "capture_object_is_discoverable") return json(isPublic);
    if (table === "capture_images") {
        const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(url.searchParams.get("capture_id") ?? "")?.[0];
        if (!id) return json([]);
        const n = Number(id.slice(-12));
        return json([
            {capture_id: id, storage_bucket: "captures", storage_path: original(n), mime_type: "image/jpeg", media_kind: "photo", sort_order: 0,
                card_640_storage_bucket: "captures", card_640_storage_path: smallPathOf(n)},
            // A second photo of the same card, which the card does not show.
            {capture_id: id, storage_bucket: "captures", storage_path: `${folder(n)}/extra.jpg`, mime_type: "image/jpeg", media_kind: "photo", sort_order: 1,
                card_640_storage_bucket: "captures", card_640_storage_path: `${folder(n)}/derived/${uuid(8000 + n)}/card_640.jpg`}
        ]);
    }
    return url.pathname.includes("/rpc/") ? json({}, 404) : json([]);
}) as typeof fetch;

const {NextRequest} = require("next/server") as typeof import("next/server");

function open(address: string): Promise<Response> {
    const url = new URL(address, "https://animaldex.app");
    const name = url.pathname.split("/")[3];
    if (url.pathname.startsWith("/api/species-images/")) {
        const {GET} = require("@/app/api/species-images/[slug]/route") as typeof import("@/app/api/species-images/[slug]/route");
        return GET(new NextRequest(url), {params: {slug: name}});
    }
    const {GET} = require("@/app/api/capture-images/[captureId]/route") as typeof import("@/app/api/capture-images/[captureId]/route");
    return GET(new NextRequest(url), {params: {captureId: name}});
}

/** The two addresses a card's photo has. */
const addresses = (n: number) => [`/api/species-images/red-fox?captureId=${uuid(n)}`, `/api/capture-images/${uuid(n)}`];

beforeEach(async () => {
    const flat = (width: number, height: number) => sharp({create: {width, height, channels: 3, background: "#5a6e50"}}).jpeg().toBuffer();
    photos ??= {full: await flat(960, 1280), card: await flat(480, 640)};
    opened = [];
    reader = null;
    isPublic = true;
    smallPathOf = small;
});

test("a small box asks the same address for the small copy", () => {
    const id = uuid(1);
    assert.equal(smallPhoto(`/api/species-images/red-fox?captureId=${id}`), `/api/species-images/red-fox?captureId=${id}&small=1`);
    assert.equal(smallPhoto(`/api/capture-images/${id}`), `/api/capture-images/${id}?small=1`);
    assert.equal(smallPhoto(smallPhoto(`/api/capture-images/${id}`)), `/api/capture-images/${id}?small=1`);
});

test("every other picture keeps its address: drawings, placeholders, files named already, other sites", () => {
    for (const src of [
        "",
        "/api/species-images/red-fox",
        SPECIES_NO_IMAGE_SRC,
        "https://testref.supabase.co/storage/v1/object/public/animals/red-fox.webp",
        `/api/capture-images/${uuid(1)}?bucket=captures&path=${encodeURIComponent(small(1))}`,
        `/api/capture-images/${uuid(1)}?proxy=1`,
        `/api/capture-images/${uuid(1)}/card`,
        `/api/species-images/red-fox?captureId=${uuid(1)}&thumbnail=1`
    ]) {
        assert.equal(smallPhoto(src), src, src);
    }
});

test("a visitor's small box gets the marked copy of the card's own photo, and the full one is never opened", async () => {
    for (const [index, address] of Array.from(addresses(11).entries())) {
        opened = [];
        const answer = await open(smallPhoto(address));
        assert.equal(answer.status, 200, address);
        assert.equal(answer.headers.get("content-type"), "image/jpeg");
        const {width} = await sharp(Buffer.from(await answer.arrayBuffer())).metadata();
        assert.equal(width, 480, address);
        // (The second address finds the finished copy of the first.)
        assert.deepEqual(opened, index === 0 ? [small(11)] : [], address);
    }
});

test("the person who took it is sent to the small copy in storage, and to the original where the photo is shown large", async () => {
    reader = PERSON;
    for (const address of addresses(21)) {
        const inBox = await open(smallPhoto(address));
        assert.equal(inBox.status, 307, address);
        assert.ok(inBox.headers.get("location")?.includes(`/${small(21)}?`), address);
        assert.match(inBox.headers.get("cache-control") ?? "", /^private/);
        const large = await open(address);
        assert.ok(large.headers.get("location")?.includes(`/${original(21)}?`), address);
    }
    assert.deepEqual(opened, []);
});

test("a photo without a small copy is shown in full, by the same rules", async () => {
    smallPathOf = (n) => (n === 31 ? null : original(n));
    reader = PERSON;
    for (const n of [31, 32]) {
        for (const address of addresses(n)) {
            const answer = await open(smallPhoto(address));
            assert.ok(answer.headers.get("location")?.includes(`/${original(n)}?`), address);
        }
    }
});

test("a closed photo stays closed, however small it is asked for", async () => {
    isPublic = false;
    for (const signedIn of [null, uuid(901)]) {
        reader = signedIn;
        for (const address of addresses(41)) {
            const answer = await open(smallPhoto(address));
            assert.equal(answer.status, 307, address);
            assert.ok(answer.headers.get("location")?.endsWith(SPECIES_NO_IMAGE_SRC), address);
        }
    }
    assert.deepEqual(opened, []);
});

test("a photo that came from Instagram is shown like any other", async () => {
    for (const address of addresses(701)) {
        reader = null;
        assert.equal((await open(address)).status, 200, address);
        assert.equal((await open(smallPhoto(address))).status, 200, address);
        reader = PERSON;
        assert.ok((await open(address)).headers.get("location")?.includes(`/${original(701)}?`), address);
        assert.ok((await open(smallPhoto(address))).headers.get("location")?.includes(`/${small(701)}?`), address);
    }
});

test("the small boxes of the signed-in pages ask for the small copy", () => {
    const app = "src/app/[locale]/(authenticated)/app";
    const boxes: Record<string, string[]> = {
        [`${app}/collection/collection-my-animals.tsx`]: ["animal.imageSrc"],
        [`${app}/collection/collection-catalog.tsx`]: ["item.imageSrc"],
        [`${app}/collection/binder-detail-view.tsx`]: ["slot.imageSrc", "binder.coverImageSrc"],
        [`${app}/collection/collection-binders-panel.tsx`]: ["binder.coverImageSrc"],
        [`${app}/settings/gifts/page.tsx`]: ["capture.imageSrc"],
        [`${app}/settings/_components/ark-talk-section.tsx`]: ["animal.imageSrc"],
        [`${app}/trades/trade-capture-picker.tsx`]: ["option.imageSrc", "selected.imageSrc"],
        [`${app}/train/packs/packs-client.tsx`]: ["capture.imageSrc"],
        [`${app}/sets/power-set-detail-view.tsx`]: ["item.imageSrc"],
        [`${app}/discover-home.tsx`]: ["item.imageSrc", "collector.bestFindImageSrc"],
        "src/app/[locale]/(composited)/u/[handle]/profile-page-body.tsx": ["capture.imageSrc"],
        "src/app/[locale]/(composited)/animals/[slug]/species-growth-interactive.tsx": ["donor.imageSrc"]
    };
    for (const [file, pictures] of Object.entries(boxes)) {
        const source = readFileSync(file, "utf8");
        for (const picture of pictures) {
            assert.ok(source.includes(`smallPhoto(${picture})`), `${file}: ${picture}`);
            assert.ok(!source.includes(`src={${picture}}`), `${file}: ${picture} in full`);
        }
    }
});

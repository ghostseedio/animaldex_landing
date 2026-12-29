import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import sharp from "sharp";
import robots from "../app/robots";
import {brandCapturePhoto} from "./capture-photo-compose";
import {brandedPhotoSize, creditFontSize, creditHandle, creditParts} from "./capture-photo-credit";
import {isCaptureMediaSrc} from "./capture-media-guard";
import {photographerIdOfPath} from "./capture-storage-reference";

const OWNER = "11111111-2222-4333-8444-555555555555";
const CAPTURE = "66666666-7777-4888-8999-000000000000";
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (...parts: string[]) => readFileSync(join(repoRoot, ...parts), "utf8");

// Owner 12-11: someone else's capture photo is shown full-size on the web only as the branded copy, and scrapers are turned away.

test("the credit names the photographer, or the app when there is no username", () => {
    assert.deepEqual(creditParts("lena"), {who: "@lena", where: "· animaldex.app"});
    assert.deepEqual(creditParts("@@lena "), {who: "@lena", where: "· animaldex.app"});
    assert.deepEqual(creditParts(null), {who: "AnimalDex", where: "· animaldex.app"});
    assert.deepEqual(creditParts("   "), {who: "AnimalDex", where: "· animaldex.app"});
    // A very long handle is cut, never wrapped over the photo.
    assert.equal(creditHandle("a".repeat(60))?.length, 28);
    assert.ok(creditHandle("a".repeat(60))?.endsWith("…"));
});

test("a branded copy keeps the photo's shape, is capped at 1600 px, and is never enlarged", () => {
    assert.deepEqual(brandedPhotoSize(1280, 960), {width: 1280, height: 960});
    assert.deepEqual(brandedPhotoSize(3200, 1600), {width: 1600, height: 800});
    assert.deepEqual(brandedPhotoSize(1000, 4000), {width: 400, height: 1600});
    assert.equal(brandedPhotoSize(0, 100), null);
    assert.ok(creditFontSize(300) >= 13 && creditFontSize(6000) <= 36);
});

async function flatPhoto(width: number, height: number, orientation?: number) {
    let image = sharp({create: {width, height, channels: 3, background: {r: 90, g: 110, b: 80}}});
    if (orientation) image = image.withMetadata({orientation});
    return image.jpeg({quality: 95}).toBuffer();
}

test("the branded copy is a JPEG with the credit pill bottom left and the faint pattern across it", async () => {
    const source = await flatPhoto(800, 600);
    const branded = await brandCapturePhoto(source, "lena");
    const meta = await sharp(branded).metadata();
    assert.equal(meta.format, "jpeg");
    assert.equal(meta.width, 800);
    assert.equal(meta.height, 600);

    // The pill sits in the bottom-left corner: that region is no longer the flat photo.
    const stats = (buffer: Buffer, region: {left: number; top: number; width: number; height: number}) =>
        sharp(buffer).extract(region).stats();
    const plain = await stats(source, {left: 10, top: 520, width: 330, height: 70});
    const credited = await stats(branded, {left: 10, top: 520, width: 330, height: 70});
    assert.ok(plain.channels[0].stdev < 2, "the source corner is flat");
    assert.ok(credited.channels[0].stdev > 12, `the credit changes the corner (stdev ${credited.channels[0].stdev})`);

    // The diagonal pattern reaches the middle of the photo, so cropping the corner does not remove the credit.
    const middle = await stats(branded, {left: 250, top: 150, width: 300, height: 200});
    assert.ok(middle.channels[0].stdev > 1.5, `the pattern is in the middle (stdev ${middle.channels[0].stdev})`);
});

test("a rotated phone photo is turned upright, and camera metadata is dropped", async () => {
    // Stored sideways (600 x 400) with orientation 6: it is a portrait photo, 400 x 600.
    const sideways = await flatPhoto(600, 400, 6);
    const branded = await brandCapturePhoto(sideways, null);
    const meta = await sharp(branded).metadata();
    assert.equal(meta.width, 400);
    assert.equal(meta.height, 600);
    assert.equal(meta.exif, undefined);
});

test("something that is not an image is refused, never passed through", async () => {
    await assert.rejects(() => brandCapturePhoto(Buffer.from("not a picture"), "lena"));
});

test("robots.txt blocks picture scrapers outright, and keeps AI assistants off people's pages and photos", () => {
    const rules = robots().rules;
    assert.ok(Array.isArray(rules), "rules is a list");
    const list = (value?: string | string[]) => ([] as string[]).concat(value ?? []);
    const everyone = rules[0];
    assert.equal(everyone.userAgent, "*");
    assert.ok(list(everyone.allow).includes("/"));

    const blocked = rules[1];
    for (const name of ["img2dataset", "ImagesiftBot", "Bytespider", "Omgilibot", "Webzio-Extended", "Scrapy", "Diffbot"]) {
        assert.ok(list(blocked.userAgent).includes(name), name);
    }
    assert.deepEqual(list(blocked.disallow), ["/"]);

    // The assistants' crawlers read the guides (owner 12-28), never the pages and posts that are people's own.
    const assistants = rules.find((rule) => list(rule.userAgent).includes("GPTBot"));
    assert.ok(assistants, "a group for the AI assistants");
    for (const name of ["GPTBot", "ClaudeBot", "Google-Extended", "PerplexityBot", "Applebot-Extended", "Amazonbot", "CCBot"]) {
        assert.ok(list(assistants.userAgent).includes(name), name);
    }
    assert.ok(!list(assistants.disallow).includes("/"));
    // Robots that take the first line that fits would read an "Allow: /" as "everything".
    assert.deepEqual(list(assistants.allow), []);
    for (const path of ["/u/", "/id/u/", "/p/", "/id/p/", "/shop/", "/id/shop/", "/guides/", "/id/guides/", "/videos/card-video", "/account", "/app", "/api/", "/admin"]) {
        assert.ok(list(assistants.disallow).includes(path), path);
    }
    for (const guide of ["/animals/red-fox", "/locations/bali", "/wildlife-guides/bali", "/animal-map", "/data/animals.json", "/llms.txt"]) {
        assert.ok(!list(assistants.disallow).some((path) => guide.startsWith(path)), `${guide} is open`);
    }

    for (const search of ["Googlebot", "Googlebot-Image", "bingbot", "*"]) {
        assert.ok(!list(blocked.userAgent).includes(search), `${search} must stay indexable`);
    }
});

test("pages made of people's captures carry noai, noimageai; the guides keep only noimageai; neither touches indexing", async () => {
    const config = require(join(repoRoot, "next.config.js"));
    const rules: Array<{source: string; headers: Array<{key: string; value: string}>}> = await config.headers();
    const people = rules.find((rule) => rule.headers.some((header) => header.value === "noai, noimageai"));
    assert.ok(people, "a rule for people's pages");
    assert.deepEqual(people.headers, [{key: "X-Robots-Tag", value: "noai, noimageai"}]);
    assert.match(people.source, /:section\(u\|p\|app\|ark\|shop\|guides\)/);
    const guides = rules.find((rule) => rule.headers.some((header) => header.value === "noimageai"));
    assert.ok(guides, "a rule for the guides");
    assert.deepEqual(guides.headers, [{key: "X-Robots-Tag", value: "noimageai"}]);
    assert.match(guides.source, /:section\(animals\|locations\)/);
    // The /api rule is the one the indexing-hygiene test pins; it is unchanged.
    const api = rules.filter((rule) => rule.source === "/api/:path*");
    assert.equal(api.length, 1);
});

test("both full-size capture photo routes answer through the branded copy, and the raw proxy is operator-only", () => {
    const route = read("src/app/api/capture-images/[captureId]/route.ts");
    assert.match(route, /respondWithCapturePhoto\(/);
    assert.match(route, /isSupportAdminRequestAuthorized\(request\)/);
    // proxy=1 alone must never reach the raw bytes.
    assert.match(route, /searchParams\.get\("proxy"\) === "1" && await isSupportAdminRequestAuthorized/);
    assert.doesNotMatch(route, /redirectWithBrowserCache\(signedUrl\)/);

    const species = read("src/app/api/species-images/[slug]/route.ts");
    assert.match(species, /if \(!isThumbnail\) \{\s*return await respondWithCapturePhoto\(/);
});

test("the photo response sends the owner to the original, everyone else the branded bytes, and never the raw file as a fallback", () => {
    const response = read("src/lib/capture-photo-response.ts");
    assert.match(response, /access === "taker"/);
    assert.match(read("src/lib/capture-file-access.ts"), /viewerTookPhoto\(request, path\)/);
    assert.match(response, /getBrandedCapturePhoto\(/);
    // The only redirect to storage is inside the owner branch.
    assert.equal((response.match(/NextResponse\.redirect\(/g) ?? []).length, 1);
    assert.ok(response.indexOf("NextResponse.redirect(") < response.indexOf("getBrandedCapturePhoto("));
    assert.match(response, /"X-Robots-Tag": CAPTURE_PHOTO_ROBOTS/);
    // A session-bearing request is answered per person: never in a shared cache.
    assert.match(response, /private, max-age=/);
    assert.match(response, /shared: mayShareCaptureResponse\(access, requestHasSession\(request\)\)/);
});

test("the Ark card's large photo carries the app's credit but never a name the founder did not choose to show", () => {
    const route = read("src/app/api/ark/photo/[id]/[size]/route.ts");
    assert.match(route, /params\.size === "large"/);
    // The username lookup returns nothing: the Ark names a founder only when they opt in.
    assert.match(route, /getBrandedCapturePhoto\(object\.bucket, object\.path, async \(\) => null\)/);
    // The small size stays a plain redirect.
    assert.match(route, /NextResponse\.redirect\(signed, 307\)/);
});

test("the photographer is read from the session and the stored path, never from a capture id in the URL", () => {
    const viewer = read("src/lib/capture-photo-viewer.ts");
    assert.doesNotMatch(viewer, /searchParams/);
    assert.match(viewer, /userId\.toLowerCase\(\) === photographerId/);
    assert.equal(photographerIdOfPath(`${OWNER}/${CAPTURE}/primary.jpg`), OWNER);
    // A path outside an owner's capture folder names no photographer, so nobody is "the owner" of it.
    assert.equal(photographerIdOfPath("avatars/x.jpg"), null);
    assert.equal(photographerIdOfPath(`${OWNER}/animal-trials/low/clip.mp4`), null);
    assert.equal(photographerIdOfPath(null), null);
});

test("the media guard recognises capture routes, also behind /_next/image", () => {
    assert.ok(isCaptureMediaSrc("/api/capture-images/abc?bucket=b&path=p"));
    assert.ok(isCaptureMediaSrc("/api/capture-media/abc?kind=video"));
    assert.ok(isCaptureMediaSrc("/api/species-images/red-fox?captureId=abc"));
    assert.ok(isCaptureMediaSrc("/_next/image?url=%2Fapi%2Fcapture-images%2Fabc&w=640&q=75"));
    assert.ok(isCaptureMediaSrc("/_next/image?url=%2Fapi%2Fspecies-images%2Fred-fox%3FcaptureId%3Dabc&w=640"));
    // Species artwork and site images are not someone's photo.
    assert.ok(!isCaptureMediaSrc("/api/species-images/red-fox"));
    assert.ok(!isCaptureMediaSrc("/images/logo.webp"));
    assert.ok(!isCaptureMediaSrc(null));
});

test("the guard is mounted for every locale route and the shield sits over the card hero photo", () => {
    assert.match(read("src/app/[locale]/layout.tsx"), /<CaptureMediaGuard \/>/);
    const hero = read("src/app/[locale]/(authenticated)/app/capture/[id]/capture-detail-client.tsx");
    assert.match(hero, /className="capture-media-shield"/);
    assert.match(hero, /draggable=\{false\}/);
    const css = read("src/app/[locale]/_assets/globals.css");
    assert.match(css, /-webkit-touch-callout: none/);
    assert.match(css, /\.capture-media-shield/);
});

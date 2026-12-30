import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import test from "node:test";
import vm from "node:vm";
import {NextRequest, NextResponse} from "next/server";
import sharp from "sharp";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {IconTokens} from "@/ark-scene/icons";

/** A kind whose Ark name differs from its drawing's gets that drawing, however late the list comes; one without any gets the neutral sign. */

process.env.SUPABASE_URL = "https://testref.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-key";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
const load = createRequire(__filename);
const serverOnly = load.resolve("server-only");
load.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;

const BUCKET = "/storage/v1/object/public/animals/";

type Node = {localName: string; attrs: Record<string, string>; getAttribute: (name: string) => string | null; setAttribute: (name: string, value: string) => void};
type Embed = {iconFor: (slug: string) => string; liteIconFor: (slug: string) => string; answer: (body: unknown) => void; iconsAreKnown: () => void};

/** The embed page's own icon functions and the lines that take the list from an answer, on a made-up page. */
function embed() {
    const html = readFileSync("public/ark/embed.html", "utf8");
    const own = html.slice(html.indexOf('  var icons = "https://'), html.indexOf("  var scene = null;", html.indexOf('  var icons = "https://')));
    const from = html.indexOf("        if (body && body.noIcon && body.noIcon.length !== undefined) {");
    const till = html.indexOf("        iconsAreKnown();\n", from);
    assert.ok(own.includes("function iconFor") && from > 0 && till > from);
    const nodes: Node[] = [];
    const listeners: Array<(event: {target: Node}) => void> = [];
    const timers: Array<() => void> = [];
    const page = vm.runInNewContext(`var ui = null; ${own}; ({iconFor: iconFor, liteIconFor: liteIconFor, iconsAreKnown: iconsAreKnown, answer: function (body) { ${html.slice(from, till)} iconsAreKnown(); }})`, {
        Ark: {ARK_PLACEHOLDER_ICON},
        document: {querySelectorAll: () => nodes, addEventListener: (_: string, run: (event: {target: Node}) => void) => listeners.push(run)},
        setTimeout: (run: () => void) => timers.push(run)
    }) as Embed;
    const node = (localName: "img" | "image", url: string): Node => {
        const attrs: Record<string, string> = {[localName === "img" ? "src" : "href"]: url};
        return {localName, attrs, getAttribute: (name) => attrs[name] ?? null, setAttribute: (name, value) => { attrs[name] = value; }};
    };
    return {page, nodes, node, listeners, timers};
}

const ANSWER = {
    snapshot: {animals: [{model_slug: "two-spotted-cricket"}, {model_slug: "red-fox"}, {model_slug: "axolotl"}]},
    noIcon: ["axolotl", ["two-spotted-cricket", "field-cricket"]]
};

test("second names: the light page draws nothing by a guessed name, and draws what waits once the list is there", () => {
    const {page, nodes, node, listeners} = embed();
    const kinds = ["two-spotted-cricket", "red-fox", "axolotl", "gone-kind"];
    for (const kind of kinds) {
        const url = page.liteIconFor(kind);
        assert.match(url, /^data:/, `${kind}: no request before the list`);
        nodes.push(node("img", url), node("image", url));
    }
    const late = node("img", page.liteIconFor("two-spotted-cricket"));
    page.answer(ANSWER);
    const drawn = kinds.map((_, i) => [nodes[i * 2].attrs.src, nodes[i * 2 + 1].attrs.href]);
    for (const [img, image] of drawn) assert.equal(img, image);
    assert.ok(drawn[0][0].endsWith(`${BUCKET}field-cricket.webp`));
    assert.ok(drawn[1][0].endsWith(`${BUCKET}red-fox.webp`));
    assert.equal(drawn[2][0], ARK_PLACEHOLDER_ICON);
    assert.equal(drawn[3][0], "/api/species-artwork/gone-kind?own=ark", "not in the list: the route knows it");
    // One put on the page after that, too.
    for (const run of listeners) run({target: late});
    assert.ok(late.attrs.src.endsWith(`${BUCKET}field-cricket.webp`));
    assert.ok(page.liteIconFor("two-spotted-cricket").endsWith(`${BUCKET}field-cricket.webp`));
});

test("second names: without a list the light page and the 3D Ark ask the route, never the bucket by a guess", () => {
    const {page, nodes, node, timers} = embed();
    assert.equal(page.iconFor("two-spotted-cricket"), "/api/species-artwork/two-spotted-cricket?own=ark", "the 3D Ark does not wait");
    assert.equal(page.iconFor("placeholder--x"), ARK_PLACEHOLDER_ICON);
    nodes.push(node("img", page.liteIconFor("two-spotted-cricket")));
    // (A slow or failed read: after a few seconds.)
    for (const run of timers) run();
    assert.equal(nodes[0].attrs.src, "/api/species-artwork/two-spotted-cricket?own=ark");
    // An answer that names no list vouches for no file.
    page.answer({snapshot: ANSWER.snapshot});
    assert.equal(page.iconFor("red-fox"), "/api/species-artwork/red-fox?own=ark");
    const html = readFileSync("public/ark/embed.html", "utf8");
    assert.equal((html.match(/icons \+ encodeURIComponent\(/g) ?? []).length, 2, "a file is named in iconFor only");
});

test("second names: ?own=ark answers with the drawing under the second name; the names are read once, not per request", async () => {
    const files = ["field-cricket.webp", "red-fox.webp"];
    const kinds = [
        {species_profile_id: "00000000-0000-4000-8000-000000000001", model_slug: "two-spotted-cricket"},
        {species_profile_id: "00000000-0000-4000-8000-000000000002", model_slug: "red-fox"},
        {species_profile_id: "00000000-0000-4000-8000-000000000003", model_slug: "axolotl"}
    ];
    const asked: string[] = [];
    const real = globalThis.fetch;
    const realNow = Date.now;
    let namesFail = true;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        asked.push(url);
        if (url.includes("/object/list/animals")) return NextResponse.json(files.map((name) => ({name})));
        if (url.includes("/voyage_species?")) return namesFail ? new Response(null, {status: 500}) : NextResponse.json(kinds);
        if (url.includes("/species_profiles?")) return NextResponse.json([{id: kinds[0].species_profile_id, landing_page_slug: "field-cricket", display_name: "Two-spotted Cricket"}, {id: kinds[2].species_profile_id, landing_page_slug: "axolotl"}]);
        throw new Error(`asked for ${url}`);
    }) as typeof fetch;
    try {
        const {GET} = await import("@/app/api/species-artwork/[slug]/route");
        const {SPECIES_NO_IMAGE_SRC} = await import("@/lib/species-image-public");
        const get = (slug: string, own = "ark") => GET(new NextRequest(`https://animaldex.app/api/species-artwork/${slug}?own=${own}`), {params: {slug}});
        // The names cannot be read: the sign, and not kept for long.
        const unsure = await get("two-spotted-cricket");
        assert.equal(unsure.status, 200);
        assert.equal(unsure.headers.get("cache-control"), "public, max-age=60");
        namesFail = false;
        const before = asked.length;
        assert.equal((await get("two-spotted-cricket")).status, 200);
        assert.equal(asked.length, before, "a failed read is not asked again at once");
        Date.now = () => realNow() + 61_000;
        const [cricket, again, fox, none, unknown] = await Promise.all(["two-spotted-cricket", "two-spotted-cricket", "red-fox", "axolotl", "no-such-kind"].map((slug) => get(slug)));
        for (const answer of [cricket, again]) {
            assert.equal(answer.status, 307);
            assert.ok(answer.headers.get("location")?.endsWith(`${BUCKET}field-cricket.webp`));
        }
        assert.ok(fox.headers.get("location")?.endsWith(`${BUCKET}red-fox.webp`));
        for (const answer of [none, unknown]) {
            assert.equal(answer.status, 200);
            assert.equal(answer.headers.get("content-type"), "image/svg+xml");
            assert.equal(answer.headers.get("cache-control"), "public, max-age=3600");
            assert.equal(await answer.text(), decodeURIComponent(ARK_PLACEHOLDER_ICON.split(",")[1]));
        }
        assert.equal(asked.length - before, 2, "the Ark's kinds once and their names once, for five requests");
        await get("two-spotted-cricket");
        await get("another-unknown");
        assert.equal(asked.length - before, 2, "and never again while the listing is kept");
        assert.equal((await get("two-spotted-cricket", "1")).headers.get("location"), SPECIES_NO_IMAGE_SRC, "the site's own=1 as before");
        assert.ok(asked.every((url) => !url.includes(BUCKET)), "no file tried out");
    } finally {
        globalThis.fetch = real;
        Date.now = realNow;
    }
});

test("the neutral sign: a square picture that is drawn, without an animal's legs", async () => {
    const svg = decodeURIComponent(ARK_PLACEHOLDER_ICON.slice(ARK_PLACEHOLDER_ICON.indexOf(",") + 1));
    assert.equal(svg.includes("<rect"), false);
    const {data, info} = await sharp(Buffer.from(svg)).resize(96, 96).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    assert.deepEqual([info.width, info.height], [96, 96]);
    let covered = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) covered++;
    assert.ok(covered > 96 * 96 * 0.1 && covered < 96 * 96 * 0.5, `${covered}`);
});

test("the 3D Ark's icon sheet: the sign goes into the cell of a kind without a drawing, and of one whose drawing fails", () => {
    class FakeImage {
        static made: FakeImage[] = [];
        src = "";
        width = 24;
        height = 24;
        onload: () => void = () => undefined;
        onerror: () => void = () => undefined;
        constructor() {
            FakeImage.made.push(this);
        }
    }
    const drawn: unknown[][] = [];
    const context = {clearRect: () => undefined, drawImage: (...args: unknown[]) => drawn.push(args)};
    const scope = globalThis as unknown as Record<string, unknown>;
    const held = {document: scope.document, Image: scope.Image};
    scope.document = {createElement: () => ({width: 0, height: 0, getContext: () => context})};
    scope.Image = FakeImage;
    try {
        const sheet = new IconTokens((slug) => (slug === "axolotl" ? "" : slug === "sign" ? ARK_PLACEHOLDER_ICON : "data:image/webp;base64,broken"), 2048, ARK_PLACEHOLDER_ICON);
        for (const slug of ["axolotl", "sign", "broken"]) sheet.ensure(slug);
        const [none, sign, broken] = FakeImage.made;
        assert.equal(none.src, ARK_PLACEHOLDER_ICON);
        assert.equal(sign.src, ARK_PLACEHOLDER_ICON);
        broken.onerror();
        assert.equal(broken.src, ARK_PLACEHOLDER_ICON);
        for (const image of FakeImage.made) image.onload();
        for (const slug of ["axolotl", "sign", "broken"]) assert.equal(sheet.loaded(slug), true, slug);
        assert.equal(drawn.length, 3);
        for (const [, , , w, h] of drawn) assert.ok(w === h && Number(w) > 0);
        sheet.dispose();
    } finally {
        Object.assign(scope, held);
    }
});

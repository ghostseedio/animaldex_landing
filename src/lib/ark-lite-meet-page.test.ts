/**
 * The first meeting as a person sees it, in a real browser (Chrome, as on GitHub's machines): the app lifts its photo off this
 * page the moment it says "started". On a busy Android phone the animal then stood over Lite's own list for 16 s (Dec 24,
 * 2026): the browser had shown its canvas, not yet what it paints itself behind it. Made-up data and a made-up fish, no network.
 */
import assert from "node:assert/strict";
import {test} from "node:test";
import {build} from "esbuild";
import sharp from "sharp";

type Route = {request(): {url(): string}; fulfill(answer: {status?: number; contentType?: string; body?: string | Buffer; json?: unknown}): Promise<void>};
type Page = {
    route(url: string, answer: (route: Route) => Promise<void>): Promise<void>;
    addInitScript(code: string): Promise<void>;
    goto(url: string): Promise<unknown>;
    addScriptTag(tag: {content: string}): Promise<unknown>;
    addStyleTag(tag: {content: string}): Promise<unknown>;
    evaluate(code: string): Promise<unknown>;
    waitForTimeout(ms: number): Promise<void>;
    waitForFunction(code: string, arg: undefined, options: {timeout: number}): Promise<unknown>;
    screenshot(): Promise<Buffer>;
    close(): Promise<void>;
};
type Browser = {newContext(options: {viewport: {width: number; height: number}; reducedMotion: "reduce" | "no-preference"}): Promise<{newPage(): Promise<Page>}>; close(): Promise<void>};
type Playwright = {chromium: {launch(options: {channel: string; headless: boolean; args: string[]}): Promise<Browser>}};

/** playwright-core by its name, not its types: those bring in zod's, which this project's TypeScript cannot read. */
async function chromium(): Promise<Playwright["chromium"]> {
    const name = "playwright-core";
    const loaded = await import(name) as Playwright & {default?: Playwright};
    return (loaded.chromium ? loaded : loaded.default!).chromium;
}

/** A box as long as a fish, as a model file. */
function boxModel(): Buffer {
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [];
    const half = [0.05, 0.2, 0.5];
    for (const axis of [0, 1, 2]) {
        for (const side of [-1, 1]) {
            const first = positions.length / 3;
            for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                const at = [0, 0, 0], out = [0, 0, 0];
                at[axis] = side * half[axis];
                at[(axis + 1) % 3] = a * half[(axis + 1) % 3];
                at[(axis + 2) % 3] = b * half[(axis + 2) % 3];
                out[axis] = side;
                positions.push(...at);
                normals.push(...out);
                uvs.push((a + 1) / 2, (b + 1) / 2);
            }
            index.push(...(side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((i) => first + i));
        }
    }
    const parts = [new Float32Array(positions), new Float32Array(normals), new Float32Array(uvs), new Uint16Array(index)].map((part) => Buffer.from(part.buffer));
    const bin = Buffer.concat(parts);
    let start = 0;
    const views = parts.map((part) => ({buffer: 0, byteOffset: (start += part.length) - part.length, byteLength: part.length}));
    const count = positions.length / 3;
    const json = {
        asset: {version: "2.0"},
        scene: 0,
        scenes: [{nodes: [0]}],
        nodes: [{mesh: 0}],
        materials: [{pbrMetallicRoughness: {baseColorFactor: [1, 0.5, 0, 1]}}],
        meshes: [{primitives: [{attributes: {POSITION: 0, NORMAL: 1, TEXCOORD_0: 2}, indices: 3, material: 0}]}],
        buffers: [{byteLength: bin.length}],
        bufferViews: views,
        accessors: [
            {bufferView: 0, componentType: 5126, count, type: "VEC3", min: half.map((h) => -h), max: half},
            {bufferView: 1, componentType: 5126, count, type: "VEC3"},
            {bufferView: 2, componentType: 5126, count, type: "VEC2"},
            {bufferView: 3, componentType: 5123, count: index.length, type: "SCALAR"}
        ]
    };
    const pad = (part: Buffer, fill: number) => Buffer.concat([part, Buffer.alloc((4 - (part.length % 4)) % 4, fill)]);
    const text = pad(Buffer.from(JSON.stringify(json)), 32), data = pad(bin, 0);
    const chunk = (kind: number, body: Buffer) => {
        const head = Buffer.alloc(8);
        head.writeUInt32LE(body.length, 0);
        head.writeUInt32LE(kind, 4);
        return Buffer.concat([head, body]);
    };
    const chunks = Buffer.concat([chunk(0x4e4f534a, text), chunk(0x004e4942, data)]);
    const head = Buffer.alloc(12);
    head.writeUInt32LE(0x46546c67, 0);
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(12 + chunks.length, 8);
    return Buffer.concat([head, chunks]);
}

const ENTRY = `
import {mountArkLite} from "@/ark-scene/lite/lite-view";
const animal = {id: "a1", name: "Blue Tang", model_slug: "blue-tang", zone: "coral_reef", island: 1, stage: "adult", scientific_name: "Paracanthurus hepatus", activity: "diurnal", mine: true};
const lite = mountArkLite(document.body, {words: null, locale: "en", iconUrl: () => "", posterUrl: null, onOpen3d: () => undefined});
const list = document.createElement("button");
list.id = "list";
list.textContent = "Pick an animal";
document.querySelector(".arkl-col").append(list);
window.shown = true;
window.states = [];
window.meet = () => lite.arrive({animal, name: "Pip", modelBase: "http://ark.test/models", reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches, visible: () => window.shown, covered: () => 250, meet: true, told: (state) => {
    const canvas = document.querySelector(".arkl-stage canvas");
    window.states.push({state, opacity: canvas ? getComputedStyle(canvas).opacity : null, foot: canvas ? canvas.getBoundingClientRect().bottom : 0});
}});
`;

async function openPage(browser: Browser, code: string, models: "come" | "none" | "stall first", reducedMotion: "reduce" | "no-preference") {
    const page = await (await browser.newContext({viewport: {width: 402, height: 874}, reducedMotion})).newPage();
    const model = boxModel();
    let stalls = models === "stall first" ? 1 : 0;
    await page.route("http://ark.test/**", async (route) => {
        const at = new URL(route.request().url()).pathname;
        if (at === "/") return route.fulfill({contentType: "text/html", body: '<!doctype html><meta name="viewport" content="width=device-width"><body style="margin:0"></body>'});
        if (at.endsWith("/1.near.glb") && stalls-- > 0) return; // (Never answered, and never refused.)
        if (models !== "none" && at === "/models/manifest.json") return route.fulfill({json: {models: {"blue-tang": "1"}}});
        if (models !== "none" && at.endsWith("/1.near.glb")) return route.fulfill({contentType: "model/gltf-binary", body: model});
        return route.fulfill({status: 404, body: ""});
    });
    await page.addInitScript("window.__arkClockSyncOff = true; window.process = {env: {}};");
    await page.goto("http://ark.test/");
    await page.addScriptTag({content: code});
    return page;
}

const listSeen = "document.querySelector('#list').checkVisibility({visibilityProperty: true, opacityProperty: true})";

test("a first meeting is one whole picture before it says it has started, with nothing else on the page", {timeout: 180_000}, async (t) => {
    let browser: Browser;
    try {
        browser = await (await chromium()).launch({channel: "chrome", headless: true, args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]});
    } catch (error) {
        // (GitHub's machines have Chrome: there it is never passed over.)
        if (process.env.CI) throw error;
        t.skip("no Chrome on this machine");
        return;
    }
    try {
        const bundle = await build({stdin: {contents: ENTRY, resolveDir: process.cwd(), loader: "ts"}, bundle: true, write: false, format: "iife", platform: "browser", target: ["es2020"], tsconfig: "tsconfig.json", loader: {".json": "json"}, define: {"process.env.NODE_ENV": '"production"'}, logLevel: "error"});
        const code = bundle.outputFiles[0].text;
        for (const motion of ["no-preference", "reduce"] as const) {
            const page = await openPage(browser, code, "come", motion);
            assert.equal(await page.evaluate(listSeen), true, "Lite as ever before it is asked");
            // Loaded ahead and covered by the app, as it is while the animal boards.
            await page.evaluate("window.shown = false; window.meet();");
            assert.equal(await page.evaluate(listSeen), false, "from the moment it is asked for, no list");
            await page.waitForTimeout(700);
            assert.deepEqual(await page.evaluate("window.states"), [], "nothing is said while nobody could see it");
            // What the browser paints itself on the stage never comes, and what lies beneath is glaring.
            await page.addStyleTag({content: ".arkl-stage{background:none!important}.arkl-stage img{display:none!important}.arkl-bg{display:none!important}html,.arkl{background:#ff00ff!important}"});
            await page.evaluate("window.shown = true;");
            await page.waitForFunction("window.states.length > 0", undefined, {timeout: 60_000});
            const [said] = (await page.evaluate("window.states")) as Array<{state: string; opacity: string; foot: number}>;
            assert.equal(said.state, "started");
            assert.equal(said.opacity, "1", `${motion}: all there as it says so`);
            assert.ok(said.foot >= 873, "to the foot of the screen");
            const {data, info} = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject: true});
            let bare = 0;
            for (let i = 0; i < data.length; i += info.channels) if (data[i] > 240 && data[i + 1] < 15 && data[i + 2] > 240) bare++;
            assert.equal(bare, 0, `${motion}: the page beneath shows through`);
            assert.equal(await page.evaluate(listSeen), false);
            await page.close();
        }
        // A download that stalls (a phone going from Wi-Fi to its own signal) is given up on and asked for again.
        const stalled = await openPage(browser, code, "stall first", "no-preference");
        await stalled.evaluate("window.meet();");
        await stalled.waitForFunction("window.states.length > 0", undefined, {timeout: 60_000});
        assert.equal(((await stalled.evaluate("window.states")) as Array<{state: string}>)[0].state, "started");
        await stalled.close();
        // An animal there is no model of: the app keeps its photo, and Lite is there again.
        const page = await openPage(browser, code, "none", "no-preference");
        await page.route("http://ark.test/models/manifest.json", (route) => route.fulfill({json: {models: {}}}));
        await page.evaluate("window.meet();");
        await page.waitForFunction("window.states.length > 0", undefined, {timeout: 30_000});
        assert.equal(((await page.evaluate("window.states")) as Array<{state: string}>)[0].state, "none");
        assert.equal(await page.evaluate(listSeen), true);
    } finally {
        await browser.close();
    }
});

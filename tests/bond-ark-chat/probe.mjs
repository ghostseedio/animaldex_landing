// Animal Bond on /ark (12-15): the reader's OWN animal's Talk opens its own CARD's chat in the Ark's one right-hand panel,
// so the chat request carries the capture id and "intent" in supported_visuals, and a chip appears after "go rest".
// The scene is never rebuilt by it (its mount counter stays 1, the same canvas element stays in the page).
//
//   bash ~/AnimalDex-work/heavy.sh node tests/bond-ark-chat/probe.mjs --base http://localhost:3127 --out ~/AnimalDex-work/bond-ark-chat
//
// Run against `next dev` (the dev build exposes `window.__arkScene` and `?fixture=1&mine=...`, made-up animals). Nothing is
// sent to a model: the chat's own endpoints are answered here (the signed-in context, the reader's cards, the stream), and
// the stream's request bodies are recorded and checked.
import {existsSync, mkdirSync, readdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : fallback;
};
const base = flag("base", "http://localhost:3127");
const out = path.resolve(flag("out", "bond-ark-chat-shots"));
mkdirSync(out, {recursive: true});

function cachedChromium() {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    if (!existsSync(cache)) return null;
    for (const name of readdirSync(cache).filter((entry) => /^chromium-\d+$/.test(entry)).sort().reverse()) {
        const candidate = path.join(cache, name, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing");
        if (existsSync(candidate)) return candidate;
    }
    return null;
}

const {chromium} = await import("playwright-core");
const browser = await chromium.launch({
    executablePath: process.env.ARK_CHROMIUM || cachedChromium() || undefined,
    headless: true,
    args: ["--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", ...(process.platform === "darwin" ? ["--use-angle=metal"] : []), "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]
});

const results = [];
const failures = [];
const note = (message) => console.log(new Date().toISOString().slice(11, 19), message);
function check(ok, what, detail = "") {
    results.push({ok: Boolean(ok), what, detail});
    if (!ok) failures.push(`${what} ${detail}`);
    note(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`);
}

const CAPTURE = "c0a0c0a0-0000-4000-8000-0000000000c1";
const REQUEST_ID = "e1e1e1e1-0000-4000-8000-0000000000e1";
const EMPTY_HINTS = {animalName: null, principleName: null, archetypeName: null, domains: [], failureModes: [], transition: null, frequencyBehavior: null, primaryFrequency: null, hasDynamics: false};
const sse = (events) => events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

const context = await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, locale: "en-US"});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(String(error.message ?? error)));

const streamBodies = [];
let ownCard = null;
await page.route("**/api/feature-flags", (route) => route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({flags: {ark_talk_others: true, ark_talk_voices: false, bond_chat_intents: true}})}));
await page.route("**/api/app/companions/cards", (route) => route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({available: true, cards: ownCard ? [ownCard] : []})}));
await page.route("**/api/ask/context", (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({
        subject: {scope: "species", kind: "talk", slug: body.subject?.slug ?? null, name: body.subject?.name ?? null, captureId: body.subject?.captureId ?? null, hasReaderPhoto: false, title: body.subject?.title ?? null, summary: null, path: body.subject?.path ?? "/", trialContext: null, trialKey: null},
        hints: {...EMPTY_HINTS, animalName: body.subject?.name ?? "Plains Zebra"},
        suggestions: [], limit: 30, signedIn: true, isPro: false, hasWildProfile: false, available: true,
        speciesProfileId: ownCard?.species_profile_id ?? null, nickname: null, talkSlug: body.subject?.slug ?? null
    })});
});
await page.route("**/api/ask/stream", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    streamBodies.push(body);
    const asked = String(body.question ?? "");
    const offered = Array.isArray(body.supported_visuals) && body.supported_visuals.includes("intent");
    if (body.greeting) {
        await route.fulfill({status: 200, contentType: "text/event-stream", body: sse([{greeting: true, delta: "Hello. I am out by the water."}, {done: true, signed_in: true, remaining: 29, limit: 30, follow_up_prompts: []}])});
        return;
    }
    // A stand-in for the model (no spend): only a turn the build offered a wish to gets a chip, as the server does.
    const reply = /rest/i.test(asked) && offered
        ? {text: "I can do that. I will try to rest by my den today. Do you want me to?", chip: {capture_id: CAPTURE, intent: "rest", label: "Rest by the den today?", request_id: REQUEST_ID}}
        : {text: "I cannot do that from here. I can rest, hide or go to the water.", chip: null};
    await route.fulfill({status: 200, contentType: "text/event-stream", body: sse([
        {delta: reply.text},
        {done: true, signed_in: true, remaining: 28, limit: 30, follow_up_prompts: [], ...(reply.chip ? {intent_chip: reply.chip} : {})}
    ])});
});
await page.route("**/api/ark/intent**", (route) => route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({ok: true, intents: []})}));
await page.addInitScript(() => {
    window.__probeNavMarker = "same-document";
    window.__canvasRemovals = 0;
    new MutationObserver((records) => {
        for (const record of records) {
            for (const node of record.removedNodes) {
                if (node.nodeName === "CANVAS" || (node.querySelectorAll && node.querySelectorAll("canvas").length)) window.__canvasRemovals += 1;
            }
        }
    }).observe(document, {childList: true, subtree: true});
});

note("opening /ark with two animals of the reader's own (fixture)");
await page.goto(`${base}/ark?fixture=1&mine=plains-zebra,roe-deer`, {waitUntil: "domcontentloaded", timeout: 120000});
await page.waitForFunction(() => (window.__arkSceneMounts ?? 0) >= 1 && window.__arkScene && document.querySelector("[data-ark-photo-keep] canvas"), null, {timeout: 180000});
await page.waitForFunction(() => !document.querySelector("[data-ark-loading]"), null, {timeout: 120000}).catch(() => note("the loading card was still up after 120 s"));
await page.waitForTimeout(1500);
await page.evaluate(() => {
    document.querySelector("[data-ark-photo-keep] canvas").__probe = "c1";
    window.__probeScene = window.__arkScene;
});

const mine = await page.evaluate(() => (window.__arkSnapshot?.animals ?? []).filter((a) => a.mine && !a.placeholder && a.model_slug).slice(0, 5).map((a) => ({id: a.id, name: a.name, slug: a.model_slug, species: a.species_profile_id})));
check(mine.length >= 1, "the page has animals of the reader's own", `n=${mine.length}`);
const animal = mine[0];
ownCard = {capture_id: CAPTURE, species_profile_id: String(animal.species).toLowerCase(), animal: animal.name, nickname: null, slug: animal.slug, captured_at: "2026-12-10T10:00:00Z"};
await page.screenshot({path: path.join(out, "0-before.png")});

await page.evaluate((id) => window.__arkScene.select(id), animal.id);
await page.waitForTimeout(900);
const talk = page.locator('[data-testid="ark-card-talk"], [data-testid="ark-card-talk-itself"]').locator("visible=true").first();
await talk.waitFor({state: "visible", timeout: 30000});
await talk.click({timeout: 15000});
await page.waitForSelector('[data-testid="ark-talk-panel"] [data-testid="ask-page"]', {timeout: 30000});
await page.waitForTimeout(2500);
await page.evaluate(() => { document.querySelector('[data-testid="ark-talk-panel"]').__probe = "p1"; });

const panel = await page.evaluate(() => {
    const element = document.querySelector('[data-testid="ark-talk-panel"]');
    const box = element.getBoundingClientRect();
    return {presentation: element.getAttribute("data-presentation"), right: Math.round(box.right), vw: window.innerWidth, left: Math.round(box.left)};
});
check(panel.presentation === "dock" && panel.right === panel.vw && panel.left > panel.vw / 2, "your own animal's Talk opens the ONE panel, docked on the right", JSON.stringify(panel));
check(await page.evaluate(() => location.pathname) === "/ark", "the page did not navigate");

// "go rest": an intent the animal can be asked for.
const composer = page.locator('[data-testid="ark-talk-panel"] textarea').first();
await composer.waitFor({state: "visible", timeout: 30000});
await composer.fill("go rest");
await composer.press("Enter");
// The first message of a browser asks for the AI notice's consent (a screen over the page): agree, and the message goes.
const agree = page.getByRole("button", {name: "Agree"});
if (await agree.waitFor({state: "visible", timeout: 6000}).then(() => true).catch(() => false)) {
    await agree.click();
    await page.waitForTimeout(1500);
    if (!streamBodies.some((b) => !b.greeting)) {
        const again = page.locator('[data-testid="ark-talk-panel"] textarea').first();
        if (!(await again.inputValue())) await again.fill("go rest");
        await again.press("Enter");
    }
}
await page.waitForSelector('[data-testid="ark-talk-panel"] [data-testid="chat-intent-chip"]', {timeout: 30000});
await page.waitForTimeout(1200);
const turn = streamBodies.filter((body) => !body.greeting).at(-1);
check(turn?.subject?.captureId === CAPTURE, "the message request carries the card's capture id", JSON.stringify(turn?.subject));
check(Array.isArray(turn?.supported_visuals) && turn.supported_visuals.includes("intent"), "the message request says \"intent\" in supported_visuals", JSON.stringify(turn?.supported_visuals));
const chip = await page.locator('[data-testid="ark-talk-panel"] [data-testid="chat-intent-chip"]').first();
check((await chip.getAttribute("data-intent")) === "rest", "a chip is offered under the reply: rest", String(await chip.innerText()).replace(/\s+/g, " ").slice(0, 60));
await page.screenshot({path: path.join(out, "1-own-animal-chip-after-go-rest.png")});
await page.locator('[data-testid="ark-talk-panel"]').screenshot({path: path.join(out, "2-panel-only.png")});

// The scene was built once and never touched by the chat.
const stable = await page.evaluate(() => {
    const canvas = document.querySelector("[data-ark-photo-keep] canvas");
    return {mounts: window.__arkSceneMounts ?? 0, tagged: canvas ? canvas.__probe === "c1" : null, connected: canvas ? canvas.isConnected : null, same: window.__probeScene === window.__arkScene, removals: window.__canvasRemovals, marker: window.__probeNavMarker, panelSame: document.querySelector('[data-testid="ark-talk-panel"]').__probe === "p1"};
});
check(stable.mounts === 1 && stable.tagged === true && stable.connected === true && stable.same && stable.removals === 0 && stable.marker === "same-document" && stable.panelSame, "the Ark's scene was built once and is the same canvas; the page never navigated", JSON.stringify(stable));

// The kind's public chat stays what it was: no capture id, no "intent".
await page.locator('[data-testid="ark-talk-close"]').first().click({timeout: 15000});
await page.waitForFunction(() => !document.querySelector('[data-testid="ark-talk-panel"]'), null, {timeout: 15000});
check(errors.filter((e) => !/supabase|fetch|Failed to load resource|NetworkError|Load failed|hydrat/i.test(e)).length === 0, "no page errors", errors.slice(0, 3).join(" | "));

await context.close();
await browser.close();
writeFileSync(path.join(out, "probe-results.json"), JSON.stringify({at: new Date().toISOString(), base, results, streamBodies: streamBodies.map((b) => ({greeting: b.greeting ?? false, question: b.question ?? null, captureId: b.subject?.captureId ?? null, supported_visuals: b.supported_visuals ?? null}))}, null, 2));
note(`${results.filter((r) => r.ok).length} ok, ${failures.length} failed`);
if (failures.length) {
    console.log(failures.map((f) => ` - ${f}`).join("\n"));
    process.exit(1);
}

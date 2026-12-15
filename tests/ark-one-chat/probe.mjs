// The Ark's chat is ONE panel (owner 2026-12-15): open, switch animal and close it from each entry point, at 1440 and 390
// wide, and prove in a real browser that the 3D scene is never remounted: the scene's mount counter stays 1, the WebGL
// canvas is the very same element (never removed from the page), the dev scene handle is the same object, the page never
// navigates, and the panel itself is the same element across a switch.
//
//   bash ~/AnimalDex-work/heavy.sh node tests/ark-one-chat/probe.mjs --base http://localhost:3123 --out ~/AnimalDex-work/ark-one-chat
//
// Run against `next dev` (the dev build exposes `window.__arkScene` and `?fixture=1`, made-up animals). Nothing is sent to
// the model: the chat's own endpoints are answered here, and `/api/ask/stream` is refused.
import {existsSync, mkdirSync, readdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
    const at = args.indexOf(`--${name}`);
    return at >= 0 ? args[at + 1] : fallback;
};
const base = flag("base", "http://localhost:3123");
const out = path.resolve(flag("out", "ark-one-chat-shots"));
mkdirSync(out, {recursive: true});
const only = flag("only", null);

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

const ARK_TALK_WORDS = {
    talkTo: "Talk to {name}", back: "Back", close: "Close", loading: "Loading", loadFailed: "It is not answering", tryAgain: "Try again",
    voiceLabel: "Answering in its own words", days: "{days} days on the Ark", oneDay: "1 day on the Ark",
    stages: {adult: "adult", young: "young"}, openers: {day: "How is your day?", food: "What do you eat?"},
    unavailable: "Not talking right now", speciesInstead: "Talk to its kind instead", resting: "Resting", restingSoon: "Resting soon", gone: "Gone",
    budget: "Quiet for now", signIn: "Sign in to talk", signInAction: "Sign in", age: "Not for this age", notNow: "Not now", coolingDown: "A moment", retry: "Try again",
    settingsTitle: "t", settingsAllow: "a", settingsAllowNote: "a", settingsDigest: "d", settingsDigestNote: "d", settingsChoose: "c", settingsNone: "n", settingsFailed: "f"
};

const DEVICES = {
    desktop: {viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, isMobile: false, hasTouch: false},
    phone: {viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 14; SM-A356B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36"}
};

const results = [];
const failures = [];
const note = (message) => console.log(new Date().toISOString().slice(11, 19), message);
function check(ok, what, detail = "") {
    results.push({ok: Boolean(ok), what, detail});
    if (!ok) failures.push(`${what} ${detail}`);
    note(`${ok ? "ok  " : "FAIL"} ${what}${detail ? ` (${detail})` : ""}`);
}

async function newPage(deviceName, query, animalsOn) {
    const context = await browser.newContext({...DEVICES[deviceName], locale: "en-US"});
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(String(error.message ?? error)));
    await page.route("**/api/feature-flags", (route) => route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({flags: {ark_talk_others: animalsOn, ark_talk_voices: false}})}));
    await page.route("**/api/ark/talk/open?**", (route) => {
        const url = new URL(route.request().url());
        const id = url.searchParams.get("animal");
        route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({
            open: {animal_id: id, can_talk: true, name: "Picture-check animal", species_name: "Picture-check animal", zone_label: "The woodland", life_stage: "adult", ark_days: 41, openers: ["What is your day like?", "What do you eat?"], opener_keys: [], can_hear: false},
            words: ARK_TALK_WORDS
        })});
    });
    await page.route("**/api/ask/stream", (route) => route.abort());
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
    await page.goto(`${base}/ark${query}`, {waitUntil: "domcontentloaded", timeout: 120000});
    return {context, page, errors};
}

const sceneState = (page) => page.evaluate(() => {
    const canvas = document.querySelector("[data-ark-photo-keep] canvas");
    return {
        mounts: window.__arkSceneMounts ?? 0,
        canvasTagged: canvas ? canvas.__probe === "c1" : null,
        canvasConnected: canvas ? canvas.isConnected : null,
        sameScene: Boolean(window.__probeScene) && window.__probeScene === window.__arkScene,
        removals: window.__canvasRemovals,
        marker: window.__probeNavMarker,
        path: location.pathname
    };
});

async function assertStable(page, label) {
    const now = await sceneState(page);
    check(now.mounts === 1, `${label}: the scene was built once`, `mounts=${now.mounts}`);
    check(now.canvasTagged === true && now.canvasConnected === true, `${label}: the WebGL canvas is the same element, still in the page`);
    check(now.sameScene, `${label}: the scene handle is the same object`);
    check(now.removals === 0, `${label}: no canvas was ever removed from the page`, `removals=${now.removals}`);
    check(now.marker === "same-document" && now.path === "/ark", `${label}: the page never navigated`, now.path);
}

async function panelFacts(page) {
    return page.evaluate(() => {
        const panel = document.querySelector('[data-testid="ark-talk-panel"]');
        if (!panel) return null;
        const box = panel.getBoundingClientRect();
        const world = document.querySelector("[data-ark-photo-keep]")?.closest("section");
        const worldBox = world?.getBoundingClientRect();
        return {
            presentation: panel.getAttribute("data-presentation"),
            left: Math.round(box.left), right: Math.round(box.right), width: Math.round(box.width), top: Math.round(box.top), height: Math.round(box.height),
            vw: window.innerWidth, vh: window.innerHeight,
            worldWidth: worldBox ? Math.round(worldBox.width) : null,
            marked: panel.__probe === "p1",
            title: panel.getAttribute("aria-label"),
            hasConversation: Boolean(panel.querySelector('[data-testid="ask-page"]'))
        };
    });
}

async function waitForScene(page) {
    await page.waitForFunction(() => (window.__arkSceneMounts ?? 0) >= 1 && window.__arkScene && document.querySelector("[data-ark-photo-keep] canvas"), null, {timeout: 180000});
    // The loading card over the world is gone once the scene has drawn its first settled frame.
    await page.waitForFunction(() => !document.querySelector("[data-ark-loading]"), null, {timeout: 120000}).catch(() => note("the loading card was still up after 120 s"));
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
        document.querySelector("[data-ark-photo-keep] canvas").__probe = "c1";
        window.__probeScene = window.__arkScene;
    });
}

const pickAnimals = (page, wantMine) => page.evaluate((mine) => {
    const animals = (window.__arkSnapshot?.animals ?? []).filter((a) => !a.placeholder && a.model_slug && Boolean(a.mine) === mine);
    return animals.slice(0, 40).map((a) => ({id: a.id, name: a.name, slug: a.model_slug}));
}, wantMine);

async function selectAnimal(page, id) {
    await page.evaluate((animalId) => window.__arkScene.select(animalId), id);
    await page.waitForTimeout(900);
}

async function closePanel(page) {
    await page.locator('[data-testid="ark-talk-close"]').first().click({timeout: 15000});
    await page.waitForFunction(() => !document.querySelector('[data-testid="ark-talk-panel"]'), null, {timeout: 15000});
    await page.waitForTimeout(400);
}

async function openByClick(page, selector, label, how = "click") {
    // (The card draws its moves twice, one per layout, and hides one: only the one on screen counts.)
    const target = (how === "dom-click" ? page.locator(selector) : page.locator(selector).locator("visible=true")).first();
    if (how === "dom-click") {
        // The 3D box's chat link is hidden while an animal's card is open (`ARK_SELECTION_COMPACT_CSS`), so it is tapped as the
        // scene's own listener sees a tap: a click event on the anchor.
        await target.waitFor({state: "attached", timeout: 30000});
        await target.evaluate((element) => element.click());
    } else {
        await target.waitFor({state: "visible", timeout: 30000});
        await target.click({timeout: 15000});
    }
    await page.waitForSelector('[data-testid="ark-talk-panel"]', {timeout: 20000});
    await page.waitForSelector('[data-testid="ark-talk-panel"] [data-testid="ask-page"]', {timeout: 30000});
    await page.waitForTimeout(800);
    await page.evaluate(() => { document.querySelector('[data-testid="ark-talk-panel"]').__probe = "p1"; });
    note(`opened by ${label}`);
}

// ---------------------------------------------------------------------------------------------------------------------
async function desktop3d() {
    const {context, page, errors} = await newPage("desktop", "?fixture=1", true);
    note("desktop 1440: waiting for the 3D Ark");
    await waitForScene(page);
    const before = await sceneState(page);
    check(before.mounts === 1, "desktop: the scene built once on load", `mounts=${before.mounts}`);
    const others = await pickAnimals(page, false);
    check(others.length >= 3, "desktop: the fixture has other people's animals", `n=${others.length}`);
    await page.screenshot({path: path.join(out, "desktop-1440-0-before.png")});

    // Entry 1: the card's Talk (the animal itself).
    await selectAnimal(page, others[0].id);
    await openByClick(page, '[data-testid="ark-card-talk-itself"]', "the card's Talk (the animal itself)");
    let facts = await panelFacts(page);
    check(facts?.presentation === "dock" && facts.right === facts.vw && facts.left > facts.vw / 2, "desktop card Talk: docked on the RIGHT", JSON.stringify(facts));
    check(facts?.worldWidth !== null && facts.worldWidth <= facts.vw - facts.width + 2, "desktop card Talk: the Ark made room (stays wide, narrows by the dock)", `world=${facts?.worldWidth} dock=${facts?.width}`);
    check(facts?.hasConversation, "desktop card Talk: the conversation is in the panel");
    await assertStable(page, "desktop card Talk (open)");
    await page.screenshot({path: path.join(out, "desktop-1440-1-card-talk-open.png")});

    // Switch to another animal: its Talk, in the same panel.
    await selectAnimal(page, others[1].id);
    await page.locator('[data-testid="ark-card-talk-itself"]').locator("visible=true").first().click({timeout: 15000});
    await page.waitForTimeout(1200);
    facts = await panelFacts(page);
    check(facts?.marked === true, "desktop switch animal: the panel element is the same one (not rebuilt)");
    check(facts?.presentation === "dock" && facts.right === facts.vw, "desktop switch animal: still docked on the right");
    await assertStable(page, "desktop switch animal");
    await page.screenshot({path: path.join(out, "desktop-1440-2-card-talk-switched.png")});

    // The window narrows and widens with the chat open: the same panel element changes its classes, nothing is rebuilt.
    await page.setViewportSize({width: 900, height: 900});
    await page.waitForTimeout(1200);
    facts = await panelFacts(page);
    check(facts?.marked === true && facts.presentation === "overlay" && facts.width === facts.vw && facts.hasConversation, "desktop narrowed to 900 with the chat open: the same panel, now over the screen, its conversation kept", JSON.stringify(facts));
    await assertStable(page, "desktop narrowed");
    await page.setViewportSize({width: 1440, height: 900});
    await page.waitForTimeout(1200);
    facts = await panelFacts(page);
    check(facts?.marked === true && facts.presentation === "dock" && facts.right === facts.vw && facts.hasConversation, "desktop widened back to 1440: the same panel, docked on the right again", JSON.stringify(facts));
    await assertStable(page, "desktop widened back");
    await closePanel(page);
    check((await panelFacts(page)) === null, "desktop close: the panel is gone");
    await assertStable(page, "desktop close");
    await page.screenshot({path: path.join(out, "desktop-1440-3-closed.png")});

    // Entry 2: the 3D box's chat link, over the animal itself.
    await selectAnimal(page, others[2].id);
    const boxLink = page.locator('[data-ark-photo-keep] a[href*="/talk/"]').first();
    if (await boxLink.count()) {
        await openByClick(page, '[data-ark-photo-keep] a[href*="/talk/"]', "the 3D box's chat link", "dom-click");
        facts = await panelFacts(page);
        check(facts?.presentation === "dock" && facts.right === facts.vw, "desktop 3D box link: docked on the RIGHT");
        await assertStable(page, "desktop 3D box link");
        await page.screenshot({path: path.join(out, "desktop-1440-4-box-link-open.png")});
        await closePanel(page);
        await assertStable(page, "desktop 3D box link (closed)");
    } else check(false, "desktop 3D box link: the box's chat link was found");

    await context.close();
    check(errors.filter((e) => !/supabase|fetch|Failed to load resource|NetworkError|Load failed|hydrat/i.test(e)).length === 0, "desktop: no page errors", errors.slice(0, 3).join(" | "));
}

// Entry 3: a herd's Talk (its kind), from the herd band over a crowd of one species.
async function desktopHerd() {
    const {context, page} = await newPage("desktop", "?fixture=herd5", true);
    note("desktop 1440 (herd fixture): waiting for the 3D Ark");
    await waitForScene(page);
    const herdKey = await page.evaluate(() => {
        const counts = new Map();
        for (const a of window.__arkSnapshot.animals) {
            const key = a.species_profile_id || `slug:${a.model_slug}`;
            counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        return [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
    });
    const herdOpened = await page.evaluate((key) => Boolean(window.__arkScene.selectHerd?.(key)), herdKey);
    check(herdOpened, "desktop herd: the herd band opened", String(herdKey));
    await page.waitForTimeout(1200);
    await openByClick(page, '[data-testid="ark-herd-talk"]', "a herd's Talk (its kind)");
    const facts = await panelFacts(page);
    check(facts?.presentation === "dock" && facts.right === facts.vw, "desktop herd Talk: docked on the RIGHT");
    await assertStable(page, "desktop herd Talk");
    await page.screenshot({path: path.join(out, "desktop-1440-5-herd-talk-open.png")});
    await closePanel(page);
    await assertStable(page, "desktop herd Talk (closed)");
    await context.close();
}

// Entry 4: the reader's own animal (no chat of its own as another's: its kind answers, in the same panel).
async function desktopMine() {
    const {context, page} = await newPage("desktop", "?fixture=1&mine=plains-zebra,roe-deer", true);
    note("desktop 1440 (own animals): waiting for the 3D Ark");
    await waitForScene(page);
    const mine = await pickAnimals(page, true);
    check(mine.length >= 1, "desktop own animal: the page has the reader's own animals", `n=${mine.length}`);
    await selectAnimal(page, mine[0].id);
    await openByClick(page, '[data-testid="ark-card-talk"], [data-testid="ark-card-talk-itself"]', "the card's Talk on the reader's own animal");
    const facts = await panelFacts(page);
    check(facts?.presentation === "dock" && facts.right === facts.vw, "desktop own animal Talk: docked on the RIGHT");
    await assertStable(page, "desktop own animal Talk");
    await page.screenshot({path: path.join(out, "desktop-1440-6-own-animal-open.png")});
    await closePanel(page);
    await assertStable(page, "desktop own animal Talk (closed)");
    await context.close();
}

async function desktopSwitchOff() {
    const {context, page} = await newPage("desktop", "?fixture=1", false);
    note("desktop 1440, animals' chats off: waiting for the 3D Ark");
    await waitForScene(page);
    const others = await pickAnimals(page, false);
    await selectAnimal(page, others[0].id);
    await openByClick(page, '[data-testid="ark-card-talk"]', "the card's Talk, the animals' chats off (its kind)");
    const facts = await panelFacts(page);
    check(facts?.presentation === "dock" && facts.right === facts.vw, "desktop switch off Talk: docked on the RIGHT, not a Talk page on the left");
    await assertStable(page, "desktop switch off Talk");
    await page.screenshot({path: path.join(out, "desktop-1440-7-switch-off-kind-chat.png")});
    await closePanel(page);
    await assertStable(page, "desktop switch off Talk (closed)");
    await context.close();
}

async function phone3d() {
    const {context, page} = await newPage("phone", "?fixture=1&view=3d", true);
    note("phone 390 (3D): waiting for the 3D Ark");
    await waitForScene(page);
    const others = await pickAnimals(page, false);
    await selectAnimal(page, others[0].id);
    await page.screenshot({path: path.join(out, "phone-390-0-card.png")});
    await openByClick(page, '[data-testid="ark-card-talk-itself"]', "phone card Talk");
    let facts = await panelFacts(page);
    check(facts?.presentation === "overlay" && facts.left === 0 && facts.right === facts.vw && facts.width === facts.vw, "phone card Talk: the panel covers the screen", JSON.stringify(facts));
    await assertStable(page, "phone card Talk (open)");
    await page.screenshot({path: path.join(out, "phone-390-1-card-talk-open.png")});
    await closePanel(page);
    await assertStable(page, "phone card Talk (closed)");
    await selectAnimal(page, others[1].id);
    await openByClick(page, '[data-testid="ark-card-talk-itself"]', "phone card Talk (second animal)");
    facts = await panelFacts(page);
    await assertStable(page, "phone card Talk (second animal)");
    await page.screenshot({path: path.join(out, "phone-390-2-card-talk-second.png")});
    await closePanel(page);
    await assertStable(page, "phone second animal (closed)");
    await context.close();
}

async function phoneLite() {
    const {context, page} = await newPage("phone", "?fixture=1", true);
    note("phone 390 (Ark Lite): waiting for Lite");
    await page.waitForSelector(".arkl-talk, [class*='arkl']", {timeout: 120000});
    await page.waitForTimeout(2500);
    await page.screenshot({path: path.join(out, "phone-390-3-lite.png")});
    const link = page.locator("a.arkl-talk, button.arkl-talk").first();
    if (!(await link.count())) {
        // Lite lists an animal's Talk once a kind is opened: tap the first kind row.
        const row = page.locator(".arkl-who, [class*='arkl-kind'], .arkl-list li").first();
        if (await row.count()) await row.click().catch(() => undefined);
        await page.waitForTimeout(1200);
    }
    const talk = page.locator("a.arkl-talk, button.arkl-talk").first();
    if (await talk.count()) {
        await talk.scrollIntoViewIfNeeded().catch(() => undefined);
        await talk.click({timeout: 15000});
        await page.waitForSelector('[data-testid="ark-talk-panel"] [data-testid="ask-page"]', {timeout: 30000});
        await page.waitForTimeout(800);
        const facts = await panelFacts(page);
        check(facts?.presentation === "overlay" && facts.width === facts.vw, "phone Lite Talk: the panel covers the screen, no page change", JSON.stringify(facts));
        const now = await page.evaluate(() => ({marker: window.__probeNavMarker, path: location.pathname}));
        check(now.marker === "same-document" && now.path === "/ark", "phone Lite Talk: the page never navigated", now.path);
        await page.screenshot({path: path.join(out, "phone-390-4-lite-talk-open.png")});
        await closePanel(page);
    } else check(false, "phone Lite: a Talk control was found");
    await context.close();
}

const runs = {desktop3d, desktopHerd, desktopMine, desktopSwitchOff, phone3d, phoneLite};
for (const [name, run] of Object.entries(runs)) {
    if (only && only !== name) continue;
    try {
        await run();
    } catch (error) {
        check(false, `${name} ran to the end`, String(error.message ?? error).split("\n")[0]);
    }
}
await browser.close();
writeFileSync(path.join(out, "probe-results.json"), JSON.stringify({at: new Date().toISOString(), base, results}, null, 2));
note(`${results.filter((r) => r.ok).length} ok, ${failures.length} failed`);
if (failures.length) {
    console.log(failures.map((f) => ` - ${f}`).join("\n"));
    process.exit(1);
}

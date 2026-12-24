// Local measurement only (the first choice: the real handler, judge and room on a memory store): the apps' embed as a phone opens it (?view=lite), watched as the apps ask
// (ark:select, ark:watch) with no change of view, then an order: how long from the tap to its act on Lite's stage.
const {chromium} = await import(process.env.PLAYWRIGHT_CORE);
import {existsSync, mkdirSync, readdirSync, writeFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
const [out, who = "house", nth = "0", rate = "4", port = "8793", how = "ark"] = process.argv.slice(2); let chip = "";
mkdirSync(out, {recursive: true});
const ids = {wild: "00000000-0000-4000-8000-0000000000c0", house: "00000000-0000-4000-8000-0000000000c1", farm: "00000000-0000-4000-8000-0000000000c2", zoo: "00000000-0000-4000-8000-0000000000c3"};
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((e) => path.join(cache, e, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find((p) => existsSync(p));
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"]});
const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148", recordVideo: {dir: path.join(out, "raw"), size: {width: 390, height: 844}}});
const made = Date.now();
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
await page.addInitScript(() => {
    window.__told = [];
    window.webkit = {messageHandlers: {ark: {postMessage: (m) => window.__told.push(typeof m === "string" ? JSON.parse(m) : m)}}};
});
const cdp = await context.newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", {rate: Number(rate)});
if (who === "wild") ids.wild = (await (await fetch(`http://127.0.0.1:${port}/api/ark/voyage`)).json()).animals.find((a) => a.model_slug === "plains-zebra").id;
const post = (m) => page.evaluate((x) => window.postMessage(x, "*"), m);
await page.goto(`http://127.0.0.1:${port}/ark/embed.html?view=lite&hud=0`, {waitUntil: "domcontentloaded", timeout: 180000});
await page.waitForSelector(".arkl-col", {timeout: 60000});
await page.waitForTimeout(3000);
const watchAt = await page.evaluate(() => performance.now());
// (`meet`: the first meeting over the whole screen, as the reveal has it; then the watch, which keeps it up.)
await post({type: "ark:inset", bottom: how === "meet" ? 250 : 200});
await post(how === "meet" ? {type: "ark:select", id: ids[who], closeUp: true, arrival: true, meet: true} : {type: "ark:select", id: ids[who]});
if (how !== "meet") await post({type: "ark:watch", on: true, animal: ids[who]});
let stageS = null;
try {
    await page.waitForSelector(".arkl-stage.in", {timeout: 40000});
    stageS = Math.round((await page.evaluate(() => performance.now())) - watchAt) / 1000;
} catch (e) { errors.push("no stage"); }
await page.waitForTimeout(2500);
if (how === "meet") await post({type: "ark:watch", on: true, animal: ids[who]});
await page.waitForTimeout(1500);
await page.screenshot({path: path.join(out, "before.png")});
const card = `00000000-0000-4000-8000-00000000000${["wild", "house", "farm", "zoo"].indexOf(who)}`;
await fetch(`http://127.0.0.1:${port}/again`);
const ask = (body) => fetch(`http://127.0.0.1:${port}/functions/v1/ark-order-hints`, {method: "POST", body: JSON.stringify({capture_id: card, ...body})}).then((r) => r.json());
const offer = await ask({first_choice: true});
chip = offer.choices[Number(nth)]?.id;
if (!chip) throw new Error(JSON.stringify(offer));
const at = await page.evaluate(() => performance.now());
const said = await ask({first_choice_tap: chip, request_id: crypto.randomUUID()});
const answeredS = Math.round((await page.evaluate(() => performance.now())) - at) / 1000;
const tap = {at, decision: said.started ? said.decision : said.reason};
const tapVideo = (Date.now() - made) / 1000;
let actS = null;
try {
    await page.waitForFunction((t) => performance.getEntriesByName("ark:lite-act").some((m) => m.startTime > t), tap.at, {timeout: 30000, polling: 100});
    actS = await page.evaluate((t) => Math.round(performance.getEntriesByName("ark:lite-act").find((m) => m.startTime > t).startTime - t) / 1000, tap.at);
} catch (e) { errors.push("act never drawn"); }
for (let i = 0; i < 12; i++) {
    await page.screenshot({path: path.join(out, `act-${String(i).padStart(2, "0")}.png`), clip: {x: 0, y: 0, width: 390, height: how === "meet" ? 844 : 440}});
    await page.waitForTimeout(350);
}
const report = {who, chip, offered: offer.choices.map((c) => c.id), answeredS, rate: Number(rate), stageS, decision: tap.decision, tapToDrawnS: actS, tapVideo, told: await page.evaluate(() => window.__told.filter((m) => /ark:(can|view|stage|acting|arrival)/.test(m.type))), errors};
const video = page.video();
await context.close();
report.video = await video.path();
writeFileSync(path.join(out, "phone.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
await browser.close();

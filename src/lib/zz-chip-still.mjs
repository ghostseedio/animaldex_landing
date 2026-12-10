// Probe (never commit): the Ark card's setting chip, the photo route stubbed (the dev server has no Supabase).
import {existsSync, readdirSync, readFileSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
const {chromium} = await import("playwright-core");
const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
const exe = readdirSync(cache).filter((e) => /^chromium-\d+$/.test(e)).sort().reverse().map((n) => path.join(cache, n, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")).find(existsSync);
const browser = await chromium.launch({executablePath: exe, headless: true, args: ["--headless=new", "--enable-gpu", "--use-angle=metal"]});
const jpg = readFileSync("public/images/placeholders/peregrine-falcon.jpg");
const shots = [];
for (const [id, setting] of [["ef2599c6-15a1-4ed8-a708-354b9a48de42", {tag: "wild", context: null}], ["0a71bdbf-82ec-4177-8736-5eea61b1a0d0", null]]) {
    const page = await browser.newPage({viewport: {width: 1280, height: 800}});
    await page.route(/\/api\/ark\/photo\/[^/]+$/, (route) => {
        const pid = route.request().url().split("/").pop();
        const photo = setting ? {animal_id: pid, relation: "self", generation: 0, brought_by: null, thumb: {width: 640, height: 480, path: `/api/ark/photo/${pid}/thumb`}, large: {width: 1200, height: 900, path: `/api/ark/photo/${pid}/large`}, setting} : null;
        route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({photo})});
    });
    await page.route(/\/api\/ark\/photo\/[^/]+\/(thumb|large)/, (route) => route.fulfill({status: 200, contentType: "image/jpeg", body: jpg}));
    await page.goto(`http://localhost:3133/ark?snapshot=/ark-local/census.json&wild=v3&hour=10&focus=${id}`, {waitUntil: "domcontentloaded", timeout: 600_000});
    const chip = page.locator("[data-testid=ark-card-setting]").first();
    await chip.waitFor({timeout: 300_000});
    await page.waitForTimeout(2500);
    const box = await chip.boundingBox();
    const y = Math.max(0, Math.round(box.y - 70));
    shots.push(await page.screenshot({clip: {x: 0, y, width: 1280, height: 220}}));
    console.log(id, await chip.getAttribute("data-setting"), await chip.textContent());
    await page.close();
}
await browser.close();
const cap = (t) => Buffer.from(`<svg width="1280" height="34" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#111"/><text x="10" y="23" font-family="Helvetica" font-size="16" fill="#fff">${t}</text></svg>`);
const parts = [cap("Ark card, an animal that arrived with its capture: the capture's setting chip (WILD), tappable for Why it says Wild (photo stubbed: the dev server has no database)"), shots[0], cap("An animal born on the Ark: Born on the Ark in the same slot"), shots[1]];
const metas = await Promise.all(parts.map((p) => sharp(p).metadata()));
let top = 0;
const comp = parts.map((p, i) => { const o = {input: p, top, left: 0}; top += metas[i].height; return o; });
await sharp({create: {width: 1280, height: top, channels: 3, background: "#111"}}).composite(comp).png().toFile(process.argv[2]);
console.log("ok");

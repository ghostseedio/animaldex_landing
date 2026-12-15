import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {ROBLOX_GAME_NAME, robloxExperienceUrl} from "./roblox-experience";

const root = join(process.cwd(), "src");

test("no link, an empty link or a link that is not Roblox's: coming soon, no button", () => {
    assert.equal(robloxExperienceUrl(undefined), null);
    assert.equal(robloxExperienceUrl(""), null);
    assert.equal(robloxExperienceUrl("   "), null);
    assert.equal(robloxExperienceUrl("not a url"), null);
    assert.equal(robloxExperienceUrl("http://www.roblox.com/games/1/x"), null);
    assert.equal(robloxExperienceUrl("https://evil.example/games/1/x"), null);
    assert.equal(robloxExperienceUrl("https://roblox.com.evil.example/games/1/x"), null);
});

test("a Roblox https link turns the band into Play on Roblox", () => {
    assert.equal(robloxExperienceUrl("https://www.roblox.com/games/123456/AnimalDex-Ark"), "https://www.roblox.com/games/123456/AnimalDex-Ark");
    assert.equal(robloxExperienceUrl(" https://roblox.com/games/123456 "), "https://roblox.com/games/123456");
    assert.equal(ROBLOX_GAME_NAME, "AnimalDex Ark");
});

test("the Roblox band: the owner's words in EN and ID, no button without a link, shots picked up from a folder", () => {
    const en = JSON.parse(readFileSync(join(root, "data/locales/en.json"), "utf8")).landing.roblox;
    const id = JSON.parse(readFileSync(join(root, "data/locales/id.json"), "utf8")).landing.roblox;
    // owner 2026-12-15: "collect every animal", and no "lesson" wording on the Roblox band
    assert.equal(en.title, "AnimalDex Ark on Roblox: collect every animal");
    assert.match(en.line, /^Collect 2,200\+ real animals/);
    assert.doesNotMatch(`${en.title} ${en.line}`, /be any animal|lesson|\bpower\b/i);
    assert.deepEqual(Object.keys(id).sort(), Object.keys(en).sort());
    assert.match(id.title, /^AnimalDex Ark/);
    const band = readFileSync(join(root, "app/[locale]/(composited)/(home)/_components/home-roblox-band.tsx"), "utf8");
    assert.match(band, /url \? \(/);
    assert.match(band, /words\.soon/);
    assert.match(band, /words\.play/);
    const shots = readFileSync(join(root, "data/roblox-shots.ts"), "utf8");
    assert.match(shots, /images\/home\/roblox/);
    assert.match(shots, /shot-/);
    // the game trailer, when present, plays muted on a loop in the band
    assert.match(shots, /videos\/roblox\/ark-trailer\.mp4/);
    assert.match(band, /trailer \? \(/);
    assert.match(band, /muted/);
    assert.match(band, /playsInline/);
});

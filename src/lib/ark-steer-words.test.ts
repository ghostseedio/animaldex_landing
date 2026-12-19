import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {applySteerWords, HUD_WORDS, outcomeLine, SENSE_ICON} from "@/ark-scene/control/hud";
import {applyRemoteWords, REMOTE_WORDS, remoteLine} from "@/ark-scene/control/scene-watch";

/**
 * The steering HUD and the steered cards in the reader's language (coordinator 70, 12-04): `ark.steer` overlays the
 * English key by key, prompts are templates, and a missing or empty key keeps English. Its own file: it changes the
 * modules' words for the rest of the process.
 */

const en = JSON.parse(readFileSync(path.join(__dirname, "..", "data", "locales", "en.json"), "utf8")) as {ark: {steer: Record<string, unknown>}};

test("English: the locale file's ark.steer says what the HUD says when nothing is applied", () => {
    const steer = en.ark.steer as {actions: Record<string, string>; greyed: Record<string, string>; prompts: Record<string, string>; moment: string; remote: {doing: Record<string, string>}};
    assert.deepEqual(steer.actions, {...HUD_WORDS.actions});
    assert.deepEqual(steer.greyed, {...HUD_WORDS.greyed});
    assert.equal(steer.moment, HUD_WORDS.moment);
    assert.equal(steer.prompts.rest, HUD_WORDS.prompts.rest);
    assert.equal(HUD_WORDS.prompts.prey("red fox"), "Red fox in reach: press Hunt");
    assert.equal(HUD_WORDS.prompts.courting("head bobbing", "Mallard"), "Head bobbing to the mallard");
    assert.deepEqual(steer.remote.doing, {...REMOTE_WORDS.doing});
    assert.equal(remoteLine({clip: "hang", mode: "ground", speed: 0.2} as never, null), "Being guided by a player · On its silk line");
    // The practice panel's own words (I18N-2): English in the locale file is what the panel says by default.
    assert.deepEqual((steer as unknown as {panel: Record<string, string>}).panel, {...HUD_WORDS.panel});
});

test("the practice panel's words are in every Ark bundle and the site's id, none of them empty", () => {
    const dir = path.join(__dirname, "..", "data", "locales");
    const files = [path.join(dir, "id.json"), ...readdirSync(path.join(dir, "ark")).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, "ark", f))];
    assert.equal(files.length, 44, "id + the 43 Ark bundles");
    for (const file of files) {
        const panel = (JSON.parse(readFileSync(file, "utf8")) as {ark: {steer: {panel?: Record<string, string>}}}).ark.steer.panel;
        assert.deepEqual(Object.keys(panel ?? {}).sort(), Object.keys(HUD_WORDS.panel).sort(), file);
        for (const [key, value] of Object.entries(panel ?? {})) assert.ok(value.trim().length > 0, `${file} ${key}`);
    }
});

test("another language: words, prompt templates, senses and the remote line; a missing or empty key keeps English", () => {
    applySteerWords({
        actions: {hunt: "Jagen", court: ""},
        greyed: {noPrey: "Nichts Fressbares in der Nähe"},
        prompts: {prey: "{name} in Reichweite: „Jagen“ drücken", threat: "no placeholder here is fine"},
        senses: {smell: "Gerochen"},
        moment: "Kurz anhalten",
        hunt: {caught: "Gefangen"},
        unknownKey: "ignored"
    });
    assert.equal(HUD_WORDS.actions.hunt, "Jagen");
    assert.equal(HUD_WORDS.actions.court, "Court", "an empty value keeps English");
    assert.equal(HUD_WORDS.greyed.noPrey, "Nichts Fressbares in der Nähe");
    assert.equal(HUD_WORDS.greyed.noPartner, "No partner within reach");
    assert.equal(HUD_WORDS.prompts.prey("rotfuchs"), "Rotfuchs in Reichweite: „Jagen“ drücken");
    assert.equal(HUD_WORDS.moment, "Kurz anhalten");
    assert.equal(SENSE_ICON.smell.title, "Gerochen");
    assert.equal(SENSE_ICON.sight.title, "Seen");
    assert.equal(outcomeLine({kind: "hunt", result: "caught"}), "Gefangen");
    assert.equal((HUD_WORDS as unknown as Record<string, unknown>).unknownKey, undefined);

    applyRemoteWords({line: "Gesteuert von {name} · {doing}", aPlayer: "einem Spieler", doing: {silkLine: "Am Seidenfaden"}});
    assert.equal(remoteLine({clip: "hang", mode: "ground", speed: 0.2} as never, null), "Gesteuert von einem Spieler · Am Seidenfaden");
    assert.equal(remoteLine({clip: "run", mode: "ground", speed: 2} as never, "@fern"), "Gesteuert von @fern · Running");
    applyRemoteWords({line: "missing its placeholders"});
    assert.equal(REMOTE_WORDS.line, "Gesteuert von {name} · {doing}", "a line without {name} and {doing} is refused");
});

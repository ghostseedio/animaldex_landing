import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

/**
 * UI clean-up, the card step (the owner via coordinator 70, 12-05: "keep main functions primary only", "anything secondary
 * collapse it", "ensure no information is duplicated"; the Power "MUCH more compact").
 */
const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const card = read("src/app/[locale]/(composited)/ark/ark-animal-card.tsx");
const power = read("src/app/[locale]/(composited)/ark/ark-card-power.tsx");
const bars = read("src/ark-scene/selection-bars.ts");

test("the card's actions: Talk and Steer with a More toggle; follow, its day, life story and share only under More", () => {
    const moves = card.slice(card.indexOf("    const moves = ("), card.indexOf("    const secondary = ("));
    const secondary = card.slice(card.indexOf("    const secondary = ("), card.indexOf("    // Who brought it, or whom it was born to"));
    assert.match(moves, /href=\{`\/talk\//);
    assert.match(moves, /data-testid="ark-card-practice"/);
    assert.match(moves, /data-testid="ark-card-more-toggle"/);
    for (const id of ["aria-pressed={following}", 'data-testid="ark-card-its-day"', "onClick={onStory}", "<ArkShareButton"]) {
        assert.ok(!moves.includes(id), `${id} is not a primary action`);
        assert.ok(secondary.includes(id), `${id} is under More`);
    }
    assert.match(card, /\{moreOpen \? <div data-testid="ark-card-more"[^>]*>\{secondary\}<\/div> : null\}/);
    // The More words are the bundles' own ("Show more" / "Show less"), in all 45.
    assert.match(card, /more: words\.liteView\?\.showMore \?\? "Show more", less: words\.liteView\?\.showLess \?\? "Show less"/);
});

test("the header: no number chip and no by-line by the name; on a phone the status is its second line", () => {
    const header = card.slice(card.indexOf("{/* Who: icon, name"), card.indexOf("{cycle && stepCycle ? <div className=\"md:hidden\">"));
    assert.doesNotMatch(header, /data-testid="ark-card-index"|data-testid="ark-card-by"/);
    assert.match(header, /<p className="mt-0\.5 flex min-w-0 items-center gap-1\.5 [^"]* sm:hidden">/);
    // Under More: who brought it (the capturer's credit stays, coordinator 70) and its AnimalDex number.
    const more = card.slice(card.indexOf("{moreOpen ? (\n"));
    assert.match(more, /data-testid="ark-card-by"/);
    assert.match(more, /data-testid="ark-card-index"/);
    assert.match(more, /data-testid="ark-card-log"/);
    // "Hunting now" (eat-soon) is never said beside the same status.
    assert.match(card, /!\(status\?\.eatSoon\?\.kind === "hunting" && activity\)/);
});

test("its Power is one line: a bolt and the name, no box and no label; a tap opens its sentence inline", () => {
    assert.doesNotMatch(power, /border border-primary-300|uppercase tracking/);
    assert.match(power, /<button\s+type="button"\s+onClick=\{sentence \? \(\) => setOpen\(\(now\) => !now\) : undefined\}\s+aria-expanded=\{sentence \? open : undefined\}/);
    assert.match(power, /\{open && sentence \? <p /);
    assert.doesNotMatch(card, /<ArkCardPower[^>]*href=/);
});

test("the box over the selected animal: name and status only while the card or the practice HUD is open", () => {
    assert.match(bars, /html:has\(\[data-testid="ark-animal-card"\]\) \.\$\{ARK_SELECTION_DETAIL\}/);
    assert.match(bars, /html:has\(\[data-ark-practice\] \[data-ark-bars\]\) \.\$\{ARK_SELECTION_DETAIL\}\{display:none!important\}/);
    assert.match(bars, /for \(const part of \[this\.byline, this\.talk, this\.countdown, this\.countdownText, this\.hearts, this\.soon, \.\.\.Array\.from\(this\.rows\.values\(\), \(one\) => one\.row\)\]\) part\.classList\.add\(ARK_SELECTION_DETAIL\);/);
    assert.match(card, /data-testid="ark-animal-card"/);
});

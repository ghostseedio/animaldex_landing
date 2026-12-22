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

test("the card's actions: Talk and Guide (GUIDE-MERGE: one button) with a More toggle; follow, its day, life story and share only under More", () => {
    const moves = card.slice(card.indexOf("    const moves = ("), card.indexOf("    const secondary = ("));
    const secondary = card.slice(card.indexOf("    const secondary = ("), card.indexOf("    // Who brought it, or whom it was born to"));
    assert.match(moves, /href=\{`\/talk\//);
    assert.match(moves, /data-testid="ark-card-guide"/);
    for (const gone of ['data-testid="ark-card-practice"', 'data-testid="ark-card-control"']) assert.ok(!card.includes(gone), `${gone} merged into Guide`);
    assert.match(moves, /data-testid="ark-card-more-toggle"/);
    // On a phone Talk is the chat icon and one word, Steer's size; "Talk to a …" from md when it fits.
    assert.match(moves, /<span aria-hidden="true" className="flex items-center gap-1\.5 whitespace-nowrap md:hidden">\{CHAT_ICON\}\{simple\?\.talk \?\? "Talk"\}<\/span>/);
    assert.match(moves, /<span className="hidden min-w-0 flex-1 md:flex"><ArkTalkLabel /);
    for (const id of ["aria-pressed={following}", 'data-testid="ark-card-its-day"', "onClick={onStory}", "<ArkShareButton"]) {
        assert.ok(!moves.includes(id), `${id} is not a primary action`);
        assert.ok(secondary.includes(id), `${id} is under More`);
    }
    assert.match(card, /\{moreOpen \? <div data-testid="ark-card-more"[^>]*>\{secondary\}<\/div> : null\}/);
    // The More words are the bundles' own ("Show more" / "Show less"), in all 45.
    assert.match(card, /more: words\.liteView\?\.showMore \?\? "Show more", less: words\.liteView\?\.showLess \?\? "Show less"/);
});

test("the header: no number chip and no by-line by the name; on a phone the status is its second line", () => {
    const header = card.slice(card.indexOf("{/* Who: icon, name"), card.indexOf("* Always (the owner, 12-05"));
    assert.doesNotMatch(header, /data-testid="ark-card-index"|data-testid="ark-card-by"/);
    // The name has the first row to itself on a phone: its chip, its status and the small pager are the second line.
    const nameRow = header.slice(0, header.indexOf("* The second line"));
    assert.doesNotMatch(nameRow, /<ArkCardSetting|<ArkCycler/);
    const second = header.slice(header.indexOf("* The second line"), header.indexOf("<ArkCardPhoto "));
    assert.match(second, /<p className="flex max-w-\[65%\] shrink-0 items-center gap-1\.5 [^"]* sm:hidden">/);
    assert.match(second, /<ArkCardSetting /);
    assert.doesNotMatch(second, /<ArkCycler/);
    // The small pager ends a phone's action row (beside Talk, Steer and More).
    assert.match(card, /\{moves\}\n\s*\{cycle && stepCycle \? <ArkCycler cycle=\{cycle\} words=\{words\} locale=\{locale\} onStep=\{stepCycle\} wide=\{false\} small \/> : null\}/);
    assert.doesNotMatch(card, /<ArkCycler [^>]* wide \/>/, "no tall pager row");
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

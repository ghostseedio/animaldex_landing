import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {test} from "node:test";
import {
    ARK_MOMENT_ENGLISH,
    arkMomentAgo,
    arkMomentCaption,
    arkMomentHref,
    arkMomentPowerLine,
    arkMomentRowsFromRpc,
    arkMomentWords,
    ARK_MOMENT_FEED_MIN_POSTS,
    mergeFeedArkMoments,
    parseArkMoment,
    parseArkMoments,
    parseFeedArkMoments,
    placeArkMoments,
    planArkMomentSlots,
    planFeedArkMoments,
    type ArkMoment
} from "./ark-moments";
import en from "../data/locales/en.json";
import id from "../data/locales/id.json";

const ANIMAL = "5b0f2a9e-0f6e-4c1a-9a43-3a2d4f1b7c11";

/** The contract's two fixtures: an own young (Grey Crowned Crane) and a public first aboard (Song Sparrow). */
const own = {
    moment_id: "0b6d7a51-3c1e-4f0a-9d2b-000000000001",
    kind: "your_young",
    tier: "own",
    slot: 5,
    happened_at: "2026-11-18T01:00:00Z",
    ark_day: 210,
    species_profile_id: "1c2d3e4f-0000-4000-8000-000000000001",
    species_name: "Grey Crowned Crane",
    species_slug: "grey-crowned-crane",
    model_slug: "grey-crowned-crane",
    zone: "wetland",
    focus_animal_id: ANIMAL,
    facts: {young: 2, from_egg: true},
    credit: null
};
const pub = {
    moment_id: "0b6d7a51-3c1e-4f0a-9d2b-000000000002",
    kind: "first_aboard",
    tier: "public",
    slot: 18,
    happened_at: "2026-11-17T22:00:00Z",
    ark_day: 212,
    species_profile_id: "1c2d3e4f-0000-4000-8000-000000000002",
    species_name: "Song Sparrow",
    species_slug: "song-sparrow",
    model_slug: "song-sparrow",
    zone: "woodland",
    focus_animal_id: "5b0f2a9e-0f6e-4c1a-9a43-3a2d4f1b7c12",
    facts: {},
    credit: {display_name: "Lena", handle: "lena"}
};

/** S8 (3.4 round 3), real production values (2026-12-09): an African Grey Parrot's young, its Power, and a clip. */
const s8 = {
    ...own,
    video_url: "https://example.supabase.co/storage/v1/object/public/ark-moments/clip.mp4",
    poster_url: "https://example.supabase.co/storage/v1/object/public/ark-moments/clip.jpg",
    video_seconds: 12.5,
    power_name: "Mimic Intelligence",
    power_line: "Echo with mind."
};

const caption = (row: Record<string, unknown>, locale = "en") => arkMomentCaption(parseArkMoment(row) as ArkMoment, ARK_MOMENT_ENGLISH, locale);

test("parses the contract's rows; tier follows the kind; credit only on public rows", () => {
    const a = parseArkMoment(own)!;
    assert.equal(a.kind, "your_young");
    assert.equal(a.tier, "own");
    assert.equal(a.slot, 5);
    assert.deepEqual(a.facts, {young: 2, fromEgg: true});
    assert.equal(a.focusAnimalId, ANIMAL);
    const b = parseArkMoment(pub)!;
    assert.deepEqual(b.credit, {displayName: "Lena", handle: "lena"});
    assert.equal(parseArkMoment({...own, tier: "public", credit: {display_name: "X"}})!.credit, null);
    assert.equal(parseArkMoment({...own, tier: "public"})!.tier, "own");
});

test("unknown kinds and malformed rows are skipped", () => {
    assert.equal(parseArkMoment({...own, kind: "hunt"}), null);
    assert.equal(parseArkMoment({...own, moment_id: "nope"}), null);
    assert.equal(parseArkMoment({...own, ark_day: "210"}), null);
    assert.equal(parseArkMoment({...own, species_name: null}), null);
    assert.equal(parseArkMoment({...own, kind: "your_line", facts: {}}), null);
    assert.equal(parseArkMoment({...own, kind: "species_milestone", facts: {}}), null);
    assert.equal(parseArkMoment(null), null);
    assert.equal(parseArkMoment([own]), null);
    // The Ark's total needs no species; extinction and the total never focus an animal.
    const total = parseArkMoment({...pub, kind: "ark_milestone", species_name: null, facts: {mark: 4000}})!;
    assert.equal(total.focusAnimalId, null);
    assert.equal(parseArkMoment({...pub, kind: "extinction"})!.focusAnimalId, null);
    assert.equal(parseArkMoment({...own, focus_animal_id: "x"})!.focusAnimalId, null);
});

test("a session keeps valid rows once each, own first, at most two", () => {
    const list = parseArkMoments([pub, {...own, kind: "hunt"}, own, own, {...pub, moment_id: "0b6d7a51-3c1e-4f0a-9d2b-000000000003"}]);
    assert.deepEqual(list.map((m) => m.id), [own.moment_id, pub.moment_id]);
    assert.deepEqual(parseArkMoments("nope"), []);
});

test("a missing RPC or any error is no moments", () => {
    assert.deepEqual(arkMomentRowsFromRpc(null, {code: "PGRST202", message: "Could not find the function"}), []);
    assert.deepEqual(arkMomentRowsFromRpc([own], {code: "42883"}), []);
    assert.deepEqual(arkMomentRowsFromRpc({}, null), []);
    assert.deepEqual(arkMomentRowsFromRpc([own, pub], null), [own, pub]);
});

test("placement: no poll, the moments keep their slots", () => {
    const [a, b] = parseArkMoments([own, pub]);
    assert.deepEqual(planArkMomentSlots([a, b], null).map((p) => p.slot), [5, 18]);
});

test("placement: the poll keeps its slot and moments move to stay 8 apart", () => {
    const [a, b] = parseArkMoments([own, pub]);
    // Poll at 6: the own moment (5) is within 8, so it goes to 14; the public one (18) is within 8 of 14, so 22.
    assert.deepEqual(planArkMomentSlots([a, b], 6).map((p) => p.slot), [14, 22]);
    // Poll at 8, moment at 4: |4 - 8| < 8 -> 16.
    assert.deepEqual(planArkMomentSlots([{...a, slot: 4}], 8).map((p) => p.slot), [16]);
    // A moment far enough from the poll stays.
    assert.deepEqual(planArkMomentSlots([{...b, slot: 16}], 8).map((p) => p.slot), [16]);
    // Two moments close together, no poll: the second goes 8 after the first.
    assert.deepEqual(planArkMomentSlots([{...a, slot: 6}, {...b, slot: 8}], null).map((p) => p.slot), [6, 14]);
    // Never more than two.
    const c = {...b, id: "0b6d7a51-3c1e-4f0a-9d2b-000000000009", slot: 30};
    assert.equal(planArkMomentSlots([a, b, c], null).length, 2);
});

test("placement in the feed: after N posts, not counting debates or the poll, dropped beyond the loaded posts", () => {
    const [a, b] = parseArkMoments([own, pub]);
    type Slot = {kind: "post"; n: number} | {kind: "debate"} | {kind: "poll"} | {kind: "moment"; id: string};
    const posts = (count: number): Slot[] => Array.from({length: count}, (_, i) => ({kind: "post", n: i + 1}));
    const feed: Slot[] = [...posts(3), {kind: "debate"}, ...posts(3), {kind: "poll"}, ...posts(14)];
    const placed = placeArkMoments<Slot>(feed, planArkMomentSlots([a, b], null), (m) => ({kind: "moment", id: m.id}));
    const at = (id: string) => placed.findIndex((s) => s.kind === "moment" && s.id === id);
    const postsBefore = (index: number) => placed.slice(0, index).filter((s) => s.kind === "post").length;
    assert.equal(postsBefore(at(own.moment_id)), 5);
    assert.equal(placed[at(own.moment_id) - 1].kind, "post");
    assert.equal(postsBefore(at(pub.moment_id)), 18);
    // Only 12 posts loaded: the second moment (slot 18) is not shown yet.
    const short = placeArkMoments<Slot>(posts(12), planArkMomentSlots([a, b], null), (m) => ({kind: "moment", id: m.id}));
    assert.deepEqual(short.filter((s) => s.kind === "moment").map((s) => (s as {id: string}).id), [own.moment_id]);
    // Exactly as many posts as the slot: shown, last.
    const exact = placeArkMoments<Slot>(posts(5), planArkMomentSlots([a], null), (m) => ({kind: "moment", id: m.id}));
    assert.equal(exact[exact.length - 1].kind, "moment");
    assert.deepEqual(placeArkMoments<Slot>([], planArkMomentSlots([a], null), (m) => ({kind: "moment", id: m.id})), []);
});

test("captions from kind and facts, in the contract's words", () => {
    assert.deepEqual(caption(own), {title: "Your Grey Crowned Crane is a parent", facts: "2 young hatched · Ark day 210", credit: null});
    assert.deepEqual(caption(pub), {title: "The first Song Sparrow came aboard the Ark", facts: "Ark day 212", credit: "Brought aboard by Lena"});
    assert.equal(caption({...pub, credit: {display_name: "", handle: "lena"}}).credit, "Brought aboard by @lena");
    assert.equal(caption({...pub, credit: null}).credit, null);
    assert.equal(caption({...own, kind: "your_first_aboard", facts: {}}).title, "Your Grey Crowned Crane is the first of its kind on the Ark");
    assert.equal(caption({...own, kind: "your_line", facts: {generation: 3}}).title, "Your Grey Crowned Crane's line reached generation 3");
    const firstYoung = caption({...pub, kind: "first_young", facts: {young: 3, from_egg: false}});
    assert.deepEqual(firstYoung, {title: "First Song Sparrow young born on the Ark", facts: "3 young born · Ark day 212", credit: "From Lena's line"});
    assert.equal(caption({...pub, kind: "first_young", facts: {young: 2, from_egg: true}}).title, "First Song Sparrow young hatched on the Ark");
    assert.deepEqual(caption({...pub, kind: "new_generation", facts: {generation: 4}, credit: null}), {title: "Generation 4 is born on the Ark", facts: "Song Sparrow · Ark day 212", credit: null});
    assert.equal(caption({...pub, kind: "species_milestone", facts: {mark: 25}}).title, "Song Sparrow: 25 now aboard the Ark");
    assert.equal(caption({...pub, kind: "ark_milestone", species_name: null, facts: {mark: 4000}}).title, "4,000 animals now aboard the Ark");
    assert.equal(caption({...pub, kind: "ark_milestone", species_name: null, facts: {mark: 4000}}, "de").title, "4.000 animals now aboard the Ark");
    assert.deepEqual(caption({...pub, kind: "extinction", facts: {first_ark_day: 82}, credit: null}), {
        title: "The last Song Sparrow on the Ark has died",
        facts: "It came aboard on day 82. · Ark day 212",
        credit: null
    });
    assert.equal(caption({...pub, kind: "extinction", facts: {}, credit: null}).facts, "Ark day 212");
});

test("the button opens the Ark on the animal and follows it, or the plain Ark", () => {
    assert.equal(arkMomentHref(parseArkMoment(own)!), `/ark?focus=${ANIMAL}&follow=1`);
    assert.equal(arkMomentHref(parseArkMoment({...pub, kind: "extinction"})!), "/ark");
});

test("how long ago", () => {
    const now = Date.parse("2026-11-18T03:00:00Z");
    assert.equal(arkMomentAgo("2026-11-18T01:00:00Z", "en", now), "2 hr. ago");
    assert.equal(arkMomentAgo(null, "en", now), null);
    assert.equal(arkMomentAgo("2026-11-15T03:00:00Z", "en", now), "3 days ago");
});

test("words: every locale file has every key, the same placeholders, and nothing gendered in English", () => {
    const keys = Object.keys(ARK_MOMENT_ENGLISH) as (keyof typeof ARK_MOMENT_ENGLISH)[];
    assert.deepEqual(arkMomentWords(en), ARK_MOMENT_ENGLISH);
    assert.deepEqual(arkMomentWords(null), ARK_MOMENT_ENGLISH);
    const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");
    const files: Record<string, unknown> = {en, id};
    const dir = new URL("../data/locales/ark/", import.meta.url);
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) files[file] = JSON.parse(readFileSync(new URL(file, dir), "utf8"));
    for (const [name, messages] of Object.entries(files)) {
        const raw: Record<string, unknown> | undefined = (messages as {ark?: {moments?: Record<string, unknown>}}).ark?.moments;
        assert.ok(raw, `${name}: ark.moments`);
        for (const key of keys) {
            const text: unknown = raw[key];
            assert.equal(typeof text, "string", `${name}: ${key}`);
            assert.equal(holes(text as string), holes(ARK_MOMENT_ENGLISH[key]), `${name}: ${key} placeholders`);
            // The colon form of the Power line ("{power}: {line}") and a borrowed word may rightly read as in English.
            if (name !== "en" && key !== "label" && key !== "powerLine" && key !== "powerLabel") assert.notEqual(text, ARK_MOMENT_ENGLISH[key], `${name}: ${key} untranslated`);
        }
    }
    for (const text of Object.values(ARK_MOMENT_ENGLISH)) assert.doesNotMatch(text, /\b(he|she|his|her|mother|father)\b/i);
    assert.equal(arkMomentWords(id).seeInArk !== "See it in the Ark", true);
});

test("S8: the clip and the Power are read when the server sends them", () => {
    const m = parseArkMoment(s8)!;
    assert.deepEqual(m.video, {url: s8.video_url, posterUrl: s8.poster_url, seconds: 12.5});
    assert.deepEqual(m.power, {name: "Mimic Intelligence", line: "Echo with mind."});
    assert.equal(arkMomentPowerLine(m, ARK_MOMENT_ENGLISH), "Mimic Intelligence: Echo with mind.");
    // numeric through a client that sends it as text
    assert.equal(parseArkMoment({...s8, video_seconds: "8"})!.video!.seconds, 8);
});

test("S8: an old server's row (no S8 columns) has no clip and no Power chip, and is still a moment", () => {
    const m = parseArkMoment(own)!;
    assert.equal(m.video, null);
    assert.equal(m.power, null);
    assert.equal(arkMomentPowerLine(m, ARK_MOMENT_ENGLISH), null);
    assert.deepEqual(parseArkMoments([own, pub]).map((x) => x.id), [own.moment_id, pub.moment_id]);
});

test("S8: null and malformed clip / Power fields hide them without dropping the moment", () => {
    const nulls = parseArkMoment({...own, video_url: null, poster_url: null, video_seconds: null, power_name: null, power_line: null})!;
    assert.equal(nulls.video, null);
    assert.equal(nulls.power, null);
    // Only an https clip plays; a poster that is not https is left out, the clip stays.
    assert.equal(parseArkMoment({...s8, video_url: "http://example.com/clip.mp4"})!.video, null);
    assert.equal(parseArkMoment({...s8, video_url: "javascript:alert(1)"})!.video, null);
    assert.equal(parseArkMoment({...s8, poster_url: "ftp://x"})!.video!.posterUrl, null);
    assert.equal(parseArkMoment({...s8, video_seconds: -3})!.video!.seconds, null);
    // A Power without its line shows the name alone; a line without a name shows nothing.
    const nameOnly = parseArkMoment({...s8, power_line: "  "})!;
    assert.deepEqual(nameOnly.power, {name: "Mimic Intelligence", line: null});
    assert.equal(arkMomentPowerLine(nameOnly, ARK_MOMENT_ENGLISH), "Mimic Intelligence");
    assert.equal(parseArkMoment({...s8, power_name: "", power_line: "Echo with mind."})!.power, null);
    assert.equal(parseArkMoment({...s8, power_name: 42})!.power, null);
});

test("S8: the Power line follows the reader's words (French spacing)", () => {
    const m = parseArkMoment(s8)!;
    assert.equal(arkMomentPowerLine(m, {...ARK_MOMENT_ENGLISH, powerLine: "{power} : {line}"}), "Mimic Intelligence : Echo with mind.");
});

// ---- 3.4 P3c: moments ranked into the feed (discover_feed_items_v2)

/** The moment object of `discover_feed_items_v2`: the same row, no `slot`. */
const {slot: _ownSlot, ...v2own} = own;
const {slot: _pubSlot, ...v2pub} = pub;
const MOMENT_A = {...v2own, moment_id: "0b6d7a51-3c1e-4f0a-9d2b-0000000000a1"};
const MOMENT_B = {...v2pub, moment_id: "0b6d7a51-3c1e-4f0a-9d2b-0000000000a2"};
const MOMENT_C = {...v2pub, moment_id: "0b6d7a51-3c1e-4f0a-9d2b-0000000000a3"};
const postIds = (count: number) => Array.from({length: count}, (_, i) => `capture-p${i + 1}`);
const feedMoments = (...entries: {row: unknown; afterPostId: string | null; earlierPostIds?: string[]}[]) => parseFeedArkMoments(entries);
const slotsOf = (placed: {moment: ArkMoment; slot: number}[]) => placed.map((p) => [p.moment.id, p.slot]);

test("rows without a slot are accepted (v2); the old read still orders and caps by slot", () => {
    const parsed = parseArkMoment(v2own)!;
    assert.equal(parsed.id, own.moment_id);
    assert.equal(parsed.afterPostId, undefined, "an old-path moment carries no anchor");
    assert.deepEqual(parseArkMoments([v2pub, v2own]).map((m) => m.id), [own.moment_id, pub.moment_id]);
    assert.equal(parseArkMoment(v2own, {afterPostId: "capture-p4", earlierPostIds: ["capture-p3"]})!.afterPostId, "capture-p4");
});

test("feed moments keep the feed's order, each once, with the post they follow, and no cap of two", () => {
    const list = feedMoments(
        {row: MOMENT_B, afterPostId: "capture-p9", earlierPostIds: ["capture-p8"]},
        {row: {...MOMENT_A, kind: "hunt"}, afterPostId: "capture-p4"},
        {row: MOMENT_A, afterPostId: "capture-p4"},
        {row: MOMENT_A, afterPostId: "capture-p5"},
        {row: MOMENT_C, afterPostId: null}
    );
    assert.deepEqual(list.map((m) => m.id), [MOMENT_B.moment_id, MOMENT_A.moment_id, MOMENT_C.moment_id]);
    assert.equal(list[0].afterPostId, "capture-p9");
    assert.deepEqual(list[0].earlierPostIds, ["capture-p8"]);
    assert.equal(list[1].afterPostId, "capture-p4");
    assert.equal(list[2].afterPostId, null);
    assert.deepEqual(parseFeedArkMoments("nope"), []);
    assert.deepEqual(parseFeedArkMoments([null, 3, []]), []);
});

test("pages append moments, a moment held already is not added again", () => {
    const one = feedMoments({row: MOMENT_A, afterPostId: "capture-p4"});
    const two = feedMoments({row: MOMENT_A, afterPostId: "capture-p4"}, {row: MOMENT_B, afterPostId: "capture-p12"});
    assert.deepEqual(mergeFeedArkMoments(one, two).map((m) => m.id), [MOMENT_A.moment_id, MOMENT_B.moment_id]);
    assert.deepEqual(mergeFeedArkMoments([], []), []);
});

test("feed placement: a moment goes right after the post it follows", () => {
    const moments = feedMoments({row: MOMENT_A, afterPostId: "capture-p5"}, {row: MOMENT_B, afterPostId: "capture-p14"});
    const plan = planFeedArkMoments(postIds(20), moments, null);
    assert.deepEqual(slotsOf(plan), [[MOMENT_A.moment_id, 5], [MOMENT_B.moment_id, 14]]);
    // Through the same renderer as the old path: after post 5 and after post 14.
    type Slot = {kind: "post"; id: string} | {kind: "moment"; id: string};
    const feed: Slot[] = postIds(20).map((id) => ({kind: "post", id}));
    const placed = placeArkMoments<Slot>(feed, plan, (m) => ({kind: "moment", id: m.id}));
    const at = (id: string) => placed.findIndex((s) => s.kind === "moment" && s.id === id);
    assert.deepEqual(placed[at(MOMENT_A.moment_id) - 1], {kind: "post", id: "capture-p5"});
    assert.deepEqual(placed[at(MOMENT_B.moment_id) - 1], {kind: "post", id: "capture-p14"});
});

test("feed placement: a post that is not rendered puts the moment after the nearest earlier post that is", () => {
    const moments = feedMoments({row: MOMENT_A, afterPostId: "capture-p6", earlierPostIds: ["capture-p5", "capture-p4", "capture-p3"]});
    const ids = postIds(20).filter((id) => id !== "capture-p6" && id !== "capture-p5");
    // p6 and p5 were filtered out; p4 is the nearest earlier one left, at position 4.
    assert.deepEqual(slotsOf(planFeedArkMoments(ids, moments, null)), [[MOMENT_A.moment_id, 4]]);
    // Nothing of its chain rendered: it waits (not placed), never guessed.
    assert.deepEqual(planFeedArkMoments(postIds(20).slice(8), moments, null), []);
    // Deduped from the loaded list entirely: position follows the posts that remain.
    const rest = ["capture-p1", "capture-p2", "capture-p4", "capture-p7", "capture-p8"];
    assert.deepEqual(slotsOf(planFeedArkMoments(rest, feedMoments({row: MOMENT_A, afterPostId: "capture-p5", earlierPostIds: ["capture-p4"]}), null)), [[MOMENT_A.moment_id, 3]]);
});

test("feed placement: never before the 4th slot", () => {
    assert.equal(ARK_MOMENT_FEED_MIN_POSTS, 3);
    for (const after of ["capture-p1", "capture-p2", "capture-p3"]) {
        const [placed] = planFeedArkMoments(postIds(12), feedMoments({row: MOMENT_A, afterPostId: after}), null);
        assert.equal(placed.slot, 3, `after ${after} -> after the 3rd post at the earliest`);
    }
    // A moment with no post before it on its page also waits for the 4th slot.
    assert.equal(planFeedArkMoments(postIds(12), feedMoments({row: MOMENT_A, afterPostId: null}), null)[0].slot, 3);
    type Slot = {kind: string; id: string};
    const feed: Slot[] = postIds(12).map((id) => ({kind: "post", id}));
    const placed = placeArkMoments<Slot>(feed, planFeedArkMoments(postIds(12), feedMoments({row: MOMENT_A, afterPostId: "capture-p1"}), null), (m) => ({kind: "moment", id: m.id}));
    assert.ok(placed.findIndex((s) => s.kind === "moment") >= 3, "at least three slots come before it");
    // Fewer posts than the earliest place: not shown yet.
    assert.deepEqual(planFeedArkMoments(postIds(2), feedMoments({row: MOMENT_A, afterPostId: "capture-p1"}), null).map((p) => p.slot), [3]);
    const short = placeArkMoments<Slot>(postIds(2).map((id) => ({kind: "post", id})), planFeedArkMoments(postIds(2), feedMoments({row: MOMENT_A, afterPostId: "capture-p1"}), null), (m) => ({kind: "moment", id: m.id}));
    assert.equal(short.some((s) => s.kind === "moment"), false);
});

test("feed placement: never two moments adjacent, nor one on the poll's place", () => {
    // Both moments land after the same post (the server's anchor was filtered for one): the second moves on one post.
    const both = feedMoments({row: MOMENT_A, afterPostId: "capture-p7"}, {row: MOMENT_B, afterPostId: "capture-p7"});
    assert.deepEqual(slotsOf(planFeedArkMoments(postIds(20), both, null)), [[MOMENT_A.moment_id, 7], [MOMENT_B.moment_id, 8]]);
    type Slot = {kind: string; id: string};
    const feed: Slot[] = postIds(20).map((id) => ({kind: "post", id}));
    const placed = placeArkMoments<Slot>(feed, planFeedArkMoments(postIds(20), both, null), (m) => ({kind: "moment", id: m.id}));
    for (let i = 1; i < placed.length; i += 1) assert.ok(!(placed[i].kind === "moment" && placed[i - 1].kind === "moment"), "no two moments side by side");
    // The poll sits after post 7: the moment goes after post 8.
    assert.deepEqual(slotsOf(planFeedArkMoments(postIds(20), feedMoments({row: MOMENT_A, afterPostId: "capture-p7"}), 7)), [[MOMENT_A.moment_id, 8]]);
    // Three moments on one place spread over three posts.
    const three = feedMoments({row: MOMENT_A, afterPostId: "capture-p9"}, {row: MOMENT_B, afterPostId: "capture-p9"}, {row: MOMENT_C, afterPostId: "capture-p9"});
    assert.deepEqual(slotsOf(planFeedArkMoments(postIds(20), three, 10)).map((x) => x[1]), [9, 11, 12]);
});

test("feed placement: a later page never moves an earlier moment's place", () => {
    const first = feedMoments({row: MOMENT_A, afterPostId: "capture-p5"});
    const before = planFeedArkMoments(postIds(8), first, null);
    const later = [...first, ...feedMoments({row: MOMENT_B, afterPostId: "capture-p15"})];
    const after = planFeedArkMoments(postIds(24), later, null);
    assert.deepEqual(slotsOf(before), [[MOMENT_A.moment_id, 5]]);
    assert.deepEqual(slotsOf(after), [[MOMENT_A.moment_id, 5], [MOMENT_B.moment_id, 15]]);
    assert.deepEqual(planFeedArkMoments([], later, null), []);
    assert.deepEqual(planFeedArkMoments(postIds(8), [], null), []);
});

test("FRIENDS-TOGETHER: a cooperation moment reads one clause per fact of the engine's chain, and never names anyone", () => {
    const row = {
        moment_id: "0b6d7a51-3c1e-4f0a-9d2b-0000000000f1",
        kind: "friends_together",
        ark_day: 1040,
        species_name: "Ostrich",
        credit: {display_name: "Ada", handle: "ada"},
        facts: {type: "warned", how: "lookout", sense: "sight", vantage: "air", signal: "call", outcome: "abandoned", helper_name: "Southern Lapwing", helped_name: "Ostrich", hunter_name: "Spotted Hyena", helper_id: ANIMAL}
    };
    const m = parseArkMoment(row)!;
    assert.equal(m.tier, "public");
    const c = arkMomentCaption(m, ARK_MOMENT_ENGLISH, "en");
    assert.equal(c.title, "The Southern Lapwing warned its friend the Ostrich");
    assert.equal(c.facts, "It saw the danger first. · It was watching from the air. · It called out. · The Spotted Hyena gave up. · Ark day 1,040");
    assert.equal(c.credit, null);
    // An unknown word is no word; no chain, no card.
    const odd = arkMomentCaption(parseArkMoment({...row, facts: {...row.facts, signal: "sing", outcome: "eaten"}})!, ARK_MOMENT_ENGLISH, "en");
    assert.equal(odd.facts, "It saw the danger first. · It was watching from the air. · Ark day 1,040");
    assert.equal(parseArkMoment({...row, facts: {type: "warned"}}), null);
    const own = parseArkMoment({...row, kind: "your_friends_together", facts: {type: "fled_together", helper_name: "Grey Heron", helped_name: "Red Deer"}})!;
    assert.equal(own.tier, "own");
    assert.equal(arkMomentCaption(own, ARK_MOMENT_ENGLISH, "en").title, "The Red Deer and its friend the Grey Heron fled together");
});

test("battle: a filmed fight reads its two animals; without them it is skipped", () => {
    const row = {moment_id: "0b2c8e5a-31f4-4c8e-8f3d-6a1d9a7c2e44", kind: "battle", ark_day: 4, species_name: "Lion", facts: {type: "escape", a_name: "Lion", b_name: "Zebra"}};
    assert.equal(caption(row).title, "The Zebra got away from the Lion");
    assert.equal(parseArkMoment({...row, facts: {type: "escape", a_name: "Lion"}}), null);
});

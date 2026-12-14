import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

// ARK-SNAPS on the web (owner, 2026-12-14): the animal may send a real still of itself from the shared Ark, as
// ```animaldex-snap {"snap":"<uuid>"}```. The chat reads it (`ark_snap_v1`, public), shows the 4:5 still with
// "On the Ark · 40 min. ago" under it, and a tap opens the Ark on the animal; a snap the server does not know draws
// nothing. The RPC is not in production yet: every read here is a mock.
import {
    ARK_SNAP_CAPTION_EN,
    ARK_SNAP_MISSING_MS,
    ARK_SNAP_RPC,
    arkSnapAge,
    arkSnapCaption,
    arkSnapHref,
    arkSnapLabel,
    createArkSnapReader,
    decodeArkSnap,
    decodeSnapFence,
    isArkSnapId,
    type ArkSnap
} from "@/lib/ark-snap";
import {askVisualIdentity, askVisualSpokenSummary, decodeAskVisual} from "@/lib/ask-animaldex/visuals";
import {askCopyText, askTurnVisuals} from "@/lib/ask-animaldex/rich";
import {askReplyPieces} from "@/lib/ask-animaldex/thread-layout";
import {askMarkdownPlainText, parseAskMarkdown} from "@/lib/ask-animaldex/markdown";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import ArkSnapFrame from "@/components/ask-animaldex/ark-snap-frame";

const SNAP = "5a5a5a5a-1111-4111-8111-5a5a5a5a5a5a";
const ANIMAL = "0b3c9a52-7c1d-4f0e-9a42-1d6f5e8b7c20";
const NOW = Date.parse("2026-12-14T12:00:00Z");

function row(overrides: Record<string, unknown> = {}) {
    return {
        id: SNAP,
        capture_id: "7d1c4a2e-1b2c-4d3e-8f90-a1b2c3d4e5f6",
        voyage_animal_id: ANIMAL,
        image_url: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        width: 1080,
        height: 1350,
        taken_at: "2026-12-14T11:20:00Z",
        state: {activity: "asleep", place_words: "under the log", near: [], hour: 18},
        ...overrides
    };
}

// MARK: - The fence

test("the fence names one snap by uuid, and anything else is no snap", () => {
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap":"${SNAP}"}`), {kind: "snap", spec: {snap: SNAP}});
    // Lower-cased and trimmed, and the spellings a model might write.
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap":" ${SNAP.toUpperCase()} "}`), {kind: "snap", spec: {snap: SNAP}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snap_id":"${SNAP}"}`), {kind: "snap", spec: {snap: SNAP}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"snapId":"${SNAP}"}`), {kind: "snap", spec: {snap: SNAP}});
    assert.deepEqual(decodeAskVisual("animaldex-snap", `{"id":"${SNAP}"}`), {kind: "snap", spec: {snap: SNAP}});
    // Not a uuid, not a string, nothing named, not an object, not JSON: no snap (never raw JSON in the chat).
    assert.equal(decodeAskVisual("animaldex-snap", '{"snap":"my-selfie"}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", '{"snap":12}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", '{"snap":null}'), null);
    assert.equal(decodeAskVisual("animaldex-snap", "{}"), null);
    assert.equal(decodeAskVisual("animaldex-snap", `["${SNAP}"]`), null);
    assert.equal(decodeAskVisual("animaldex-snap", "not json"), null);
    assert.equal(decodeSnapFence({snap: SNAP}), SNAP);
    assert.equal(isArkSnapId(SNAP), true);
    assert.equal(isArkSnapId("5a5a5a5a-1111-4111-8111-5a5a5a5a5a5"), false);
    assert.equal(isArkSnapId(undefined), false);
});

test("an unknown animaldex fence is dropped by a client that does not know it, as before", () => {
    // What a build before this one does with the same words: the language is not one it draws, so the block is dropped.
    assert.equal(decodeAskVisual("animaldex-selfie", `{"snap":"${SNAP}"}`), null);
    assert.equal(decodeAskVisual("animaldex-snapshot", `{"snap":"${SNAP}"}`), null);
});

test("the thread lays a snap out as its own drawing between the animal's words, and drops an undecodable one", () => {
    const reply = `Hey, sorry, I'm still half asleep.\n\n\`\`\`animaldex-snap\n{"snap":"${SNAP}"}\n\`\`\`\n\nWhat's up?`;
    assert.deepEqual(askReplyPieces(reply, true).map((piece) => piece.kind), ["bubble", "visual", "bubble"]);
    const broken = "Hey.\n\n```animaldex-snap\n{\"snap\":\"nope\"}\n```";
    assert.deepEqual(askReplyPieces(broken, true).map((piece) => piece.kind), ["bubble"]);
    // Still arriving: the placeholder holds its place, never the JSON.
    assert.deepEqual(askReplyPieces("Hey.\n\n```animaldex-snap\n{\"snap\":\"5a5a", false).map((piece) => piece.kind), ["bubble", "visual"]);
    const blocks = parseAskMarkdown(reply);
    assert.deepEqual(blocks.map((block) => block.kind), ["paragraph", "visual", "paragraph"]);
});

test("copied, spoken and keyed: the still is looked at, never read out or copied as JSON", () => {
    const reply = `Hey, sorry, I'm still half asleep.\n\n\`\`\`animaldex-snap\n{"snap":"${SNAP}"}\n\`\`\`\n\nWhat's up?`;
    assert.equal(askCopyText(reply), "Hey, sorry, I'm still half asleep.\n\nWhat's up?");
    assert.equal(askMarkdownPlainText(reply), "Hey, sorry, I'm still half asleep. What's up?");
    const snap = decodeAskVisual("animaldex-snap", `{"snap":"${SNAP}"}`);
    assert.ok(snap);
    assert.equal(askVisualSpokenSummary(snap), "");
    assert.equal(askVisualIdentity(snap), `snap-${SNAP}`);
});

// MARK: - What a turn says it draws

test("a chat that draws its blocks says snap, before rich; never on a call, never in a chat that draws none", () => {
    const owner = {ownerVisuals: ["step", "card", "debate"], richColumns: 44};
    const drawn = askTurnVisuals({...owner, chatBlocks: true}).supported_visuals ?? [];
    assert.ok(drawn.includes("snap"));
    assert.ok(drawn.indexOf("snap") < drawn.indexOf("rich"));
    assert.equal(drawn[drawn.length - 1], "rich");
    assert.equal(drawn.filter((name) => name === "snap").length, 1);
    // Said once, even when the owner list already carried it.
    assert.equal((askTurnVisuals({ownerVisuals: ["snap"], richColumns: null, chatBlocks: true}).supported_visuals ?? []).filter((name) => name === "snap").length, 1);
    assert.equal((askTurnVisuals(owner).supported_visuals ?? []).includes("snap"), false);
    assert.equal((askTurnVisuals({...owner, chatBlocks: false}).supported_visuals ?? []).includes("snap"), false);
    assert.equal((askTurnVisuals({...owner, chatBlocks: true, call: true}).supported_visuals ?? []).includes("snap"), false);
    // Every other medium it said before is still there, in its place.
    assert.deepEqual(drawn, ["step", "card", "debate", "loop", "image", "snap", "rich"]);
});

// MARK: - The read, checked

test("ark_snap_v1's row is read as the contract writes it", () => {
    const snap = decodeArkSnap(row(), SNAP);
    assert.deepEqual(snap, {
        id: SNAP,
        captureId: "7d1c4a2e-1b2c-4d3e-8f90-a1b2c3d4e5f6",
        animalId: ANIMAL,
        imageUrl: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        width: 1080,
        height: 1350,
        takenAt: "2026-12-14T11:20:00Z",
        activity: "asleep"
    });
    // A function's single row can come back as a one-row list; the id may come back in capitals.
    assert.equal(decodeArkSnap([row({id: SNAP.toUpperCase()})], SNAP)?.id, SNAP);
});

test("a snap that is missing, another one, unpicturable or undated draws nothing", () => {
    // The server's null: no such snap.
    assert.equal(decodeArkSnap(null, SNAP), null);
    assert.equal(decodeArkSnap(undefined, SNAP), null);
    assert.equal(decodeArkSnap([], SNAP), null);
    assert.equal(decodeArkSnap("snap", SNAP), null);
    // Another snap than the one asked, or no id at all.
    assert.equal(decodeArkSnap(row({id: "11111111-1111-4111-8111-111111111111"}), SNAP), null);
    assert.equal(decodeArkSnap(row({id: undefined}), SNAP), null);
    // A picture that is not an http(s) address is never loaded.
    for (const bad of ["javascript:alert(1)", "data:image/svg+xml;base64,AAAA", "file:///etc/passwd", "ark-snaps/a/b.jpg", "", null, 7]) {
        assert.equal(decodeArkSnap(row({image_url: bad}), SNAP), null, String(bad));
    }
    // No honest age, no snap.
    assert.equal(decodeArkSnap(row({taken_at: null}), SNAP), null);
    assert.equal(decodeArkSnap(row({taken_at: "yesterday-ish"}), SNAP), null);
});

test("what the server leaves out falls back, and nothing odd is trusted", () => {
    const sparse = decodeArkSnap({id: SNAP, image_url: "https://x.test/a.jpg", taken_at: "2026-12-14T11:20:00Z"}, SNAP);
    assert.deepEqual(sparse, {id: SNAP, captureId: null, animalId: null, imageUrl: "https://x.test/a.jpg", width: 1080, height: 1350, takenAt: "2026-12-14T11:20:00Z", activity: null});
    // Silly sizes and a capture id that is no uuid are dropped to the defaults.
    const odd = decodeArkSnap(row({width: -4, height: "tall", capture_id: "x", state: "asleep"}), SNAP);
    assert.equal(odd?.width, 1080);
    assert.equal(odd?.height, 1350);
    assert.equal(odd?.captureId, null);
    assert.equal(odd?.activity, null);
});

// MARK: - The honest age

test("the age is read from taken_at in the reader's language", () => {
    assert.equal(arkSnapAge("2026-12-14T11:20:00Z", "en", NOW), "40 min. ago");
    assert.equal(arkSnapAge("2026-12-14T11:20:00Z", "id", NOW), "40 mnt lalu");
    assert.equal(arkSnapAge("2026-12-14T11:59:50Z", "en", NOW), "1 min. ago");
    assert.equal(arkSnapAge("2026-12-14T09:00:00Z", "en", NOW), "3 hr. ago");
    assert.equal(arkSnapAge("2026-12-13T09:00:00Z", "en", NOW), "yesterday");
    assert.equal(arkSnapAge("2026-12-11T12:00:00Z", "en", NOW), "3 days ago");
    // A clock a little ahead reads as the latest minute, never a negative age.
    assert.equal(arkSnapAge("2026-12-14T12:05:00Z", "en", NOW), "1 min. ago");
    // No time, or one that cannot be read: no age (and so no caption).
    assert.equal(arkSnapAge(null, "en", NOW), null);
    assert.equal(arkSnapAge(undefined, "en", NOW), null);
    assert.equal(arkSnapAge("soon", "en", NOW), null);
    // A language the runtime does not know reads English; none reads English.
    assert.equal(arkSnapAge("2026-12-14T11:20:00Z", "zz-not-a-locale", NOW), "40 min. ago");
    assert.equal(arkSnapAge("2026-12-14T11:20:00Z", "", NOW), "40 min. ago");
});

test("the caption is On the Ark, then the age, in the language's own words", () => {
    assert.equal(ARK_SNAP_CAPTION_EN, "On the Ark · {age}");
    assert.equal(arkSnapCaption(ARK_SNAP_CAPTION_EN, "40 min. ago"), "On the Ark · 40 min. ago");
    assert.equal(arkSnapCaption("Di Ark · {age}", "40 mnt lalu"), "Di Ark · 40 mnt lalu");
    // No words given, or words without a place for the age: the English ones.
    assert.equal(arkSnapCaption(null, "2 hr. ago"), "On the Ark · 2 hr. ago");
    assert.equal(arkSnapCaption("On the Ark", "2 hr. ago"), "On the Ark · 2 hr. ago");
    // No age, no caption: a made-up one is worse than none.
    assert.equal(arkSnapCaption(ARK_SNAP_CAPTION_EN, null), null);
    assert.equal(arkSnapLabel("Luna", "On the Ark · 40 min. ago", "asleep"), "Luna. On the Ark · 40 min. ago. asleep");
    assert.equal(arkSnapLabel(null, "On the Ark · 40 min. ago", null), "On the Ark · 40 min. ago");
});

test("every language has the caption, and English is the file's own", () => {
    const files = ["src/data/locales/en.json", "src/data/locales/id.json"];
    for (const name of readdirSync("src/data/locales/ark")) files.push(`src/data/locales/ark/${name}`);
    assert.equal(files.length, 45);
    for (const file of files) {
        const caption = JSON.parse(readFileSync(file, "utf8")).companions.ark.snap?.caption;
        assert.ok(typeof caption === "string" && caption.includes("{age}") && caption.trim().length > 8, `${file}: ${caption}`);
    }
    assert.equal(JSON.parse(readFileSync("src/data/locales/en.json", "utf8")).companions.ark.snap.caption, COMPANION_WORDS_EN.ark.snap.caption);
    assert.equal(COMPANION_WORDS_EN.ark.snap.caption, ARK_SNAP_CAPTION_EN);
});

// MARK: - A tap

test("a tap opens the Ark on the animal and follows it; without an animal, the Ark", () => {
    assert.equal(arkSnapHref({animalId: ANIMAL}), `/ark?focus=${ANIMAL}&follow=1`);
    assert.equal(arkSnapHref({animalId: ANIMAL.toUpperCase()}), `/ark?focus=${ANIMAL}&follow=1`);
    assert.equal(arkSnapHref({animalId: null}), "/ark");
    // Not an animal id the Ark knows: never put in a link.
    assert.equal(arkSnapHref({animalId: "../../admin"}), "/ark");
});

// MARK: - The reader (the RPC is mocked: it is not in production yet)

test("the read goes to the public ark_snap_v1 with the snap's uuid, once, and a good answer is kept", async () => {
    assert.equal(ARK_SNAP_RPC, "ark_snap_v1");
    const calls: string[] = [];
    const reader = createArkSnapReader(async (id) => {
        calls.push(id);
        return {data: row(), error: null};
    });
    assert.equal(reader.peek(SNAP), undefined);
    // Two blocks for one snap share one call.
    const [a, b] = await Promise.all([reader.read(SNAP), reader.read(SNAP.toUpperCase())]);
    assert.equal(a?.id, SNAP);
    assert.equal(b?.id, SNAP);
    assert.deepEqual(calls, [SNAP]);
    // Later looks (a remount, the next render) ask nothing.
    assert.equal((await reader.read(SNAP))?.activity, "asleep");
    assert.equal(reader.peek(SNAP)?.id, SNAP);
    assert.equal(calls.length, 1);
});

test("a missing snap is nothing, remembered for a minute; an id that is no uuid is never asked", async () => {
    let clock = NOW;
    const calls: string[] = [];
    const reader = createArkSnapReader(async (id) => {
        calls.push(id);
        return {data: null, error: null};
    }, () => clock);
    assert.equal(await reader.read(SNAP), null);
    assert.equal(await reader.read(SNAP), null);
    assert.equal(calls.length, 1);
    assert.equal(reader.peek(SNAP), null);
    clock += ARK_SNAP_MISSING_MS + 1;
    assert.equal(reader.peek(SNAP), undefined);
    assert.equal(await reader.read(SNAP), null);
    assert.equal(calls.length, 2);
    // Nothing that is not a uuid is sent to the server.
    assert.equal(await reader.read("my-selfie"), null);
    assert.equal(await reader.read(""), null);
    assert.equal(calls.length, 2);
});

test("a failed read is nothing and is asked again next time; a snap for another id or a bad row is nothing", async () => {
    let fail = true;
    const calls: string[] = [];
    const reader = createArkSnapReader(async (id) => {
        calls.push(id);
        if (fail) return {data: null, error: {message: "function ark_snap_v1 does not exist"}};
        return {data: row(), error: null};
    });
    // The function is not in production yet: its error draws nothing, never throws.
    assert.equal(await reader.read(SNAP), null);
    assert.equal(reader.peek(SNAP), undefined);
    fail = false;
    assert.equal((await reader.read(SNAP))?.id, SNAP);
    assert.equal(calls.length, 2);

    // A thrown call (network down) is nothing too.
    const down = createArkSnapReader(async () => {
        throw new Error("offline");
    });
    assert.equal(await down.read(SNAP), null);

    // A row for a different snap, or one with a picture that is no address, is nothing and is not kept as a snap.
    const wrong = createArkSnapReader(async () => ({data: row({id: "11111111-1111-4111-8111-111111111111"}), error: null}));
    assert.equal(await wrong.read(SNAP), null);
    const bad = createArkSnapReader(async () => ({data: row({image_url: "javascript:alert(1)"}), error: null}));
    assert.equal(await bad.read(SNAP), null);
});

// MARK: - The block as drawn

const PANEL: React.CSSProperties = {borderRadius: "var(--r-panel)", padding: 14};

function anchor(props: {href: string; "aria-label": string; className: string; style: React.CSSProperties; children: React.ReactNode}) {
    return createElement("a", {href: props.href, "aria-label": props["aria-label"], className: props.className, style: props.style, "data-testid": "chat-snap"}, props.children);
}

test("the frame draws the 4:5 still with its caption under it, the whole of it one link into the Ark", () => {
    const snap = decodeArkSnap(row(), SNAP) as ArkSnap;
    const caption = arkSnapCaption(ARK_SNAP_CAPTION_EN, arkSnapAge(snap.takenAt, "en", NOW));
    assert.equal(caption, "On the Ark · 40 min. ago");
    const html = renderToStaticMarkup(createElement(ArkSnapFrame, {
        snap,
        caption,
        label: arkSnapLabel("Luna", caption, snap.activity),
        href: arkSnapHref(snap),
        link: anchor,
        panelStyle: PANEL
    }));
    assert.match(html, /<a href="\/ark\?focus=0b3c9a52-7c1d-4f0e-9a42-1d6f5e8b7c20&(amp;)?follow=1"/);
    assert.match(html, /aria-label="Luna\. On the Ark · 40 min\. ago\. asleep"/);
    // The still itself, at 4:5, for its own address; no alt text of its own (the link's label speaks for it).
    assert.match(html, /aspect-ratio:0\.8/);
    assert.match(html, /src="https:\/\/example\.supabase\.co\/storage\/v1\/object\/public\/ark-snaps\/a\/b\.jpg"/);
    assert.match(html, /alt=""/);
    // The caption, in the language's words.
    assert.ok(html.includes(">On the Ark · 40 min. ago<"));
    // The picture and its caption are the label's, not read twice.
    assert.equal((html.match(/aria-hidden="true"/g) ?? []).length, 2);
    // No raw JSON, no id shown to the reader.
    assert.equal(html.includes("{"), false);
});

test("the frame in another language, and a snap that has no age to caption", () => {
    const snap = decodeArkSnap(row(), SNAP) as ArkSnap;
    const caption = arkSnapCaption("Di Ark · {age}", arkSnapAge(snap.takenAt, "id", NOW));
    const html = renderToStaticMarkup(createElement(ArkSnapFrame, {snap, caption, label: arkSnapLabel("Luna", caption, null), href: arkSnapHref(snap), link: anchor, panelStyle: PANEL}));
    assert.ok(html.includes(">Di Ark · 40 mnt lalu<"));
    const bare = renderToStaticMarkup(createElement(ArkSnapFrame, {snap, caption: null, label: "Luna", href: "/ark", link: anchor, panelStyle: PANEL}));
    assert.equal(bare.includes("Ark ·"), false);
    assert.match(bare, /href="\/ark"/);
});

test("the chat wires the block in: the drawing view draws it, the conversation gives it the reader's words and language, the gallery shows it", () => {
    const view = readFileSync("src/components/ask-animaldex/ask-visual.tsx", "utf8");
    assert.match(view, /case "snap":\s*return <AnimalChatSnapBlock spec=\{visual\.spec\} \/>/);
    const conversation = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.match(conversation, /AnimalChatBlockContext\.Provider value=\{\{[^}]*locale, snapCaption: words\.ark\.snap\?\.caption \?\? null\}\}/);
    const blocks = readFileSync("src/components/ask-animaldex/animal-chat-blocks.tsx", "utf8");
    // The public read, through the public client, and nothing else.
    assert.match(blocks, /createSupabaseBrowserClient\(\)/);
    assert.match(blocks, /supabase\.rpc\(ARK_SNAP_RPC, \{p_snap: snapId\}\)/);
    const gallery = readFileSync("src/app/[locale]/(composited)/dev/speak-to-animal/gallery/blocks/blocks-client.tsx", "utf8");
    assert.match(gallery, /"chatsnap"/);
});

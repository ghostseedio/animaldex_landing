import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {
    SNAP_DOUBLE_TAP_ZOOM,
    SNAP_PULL_CLOSE_PX,
    SNAP_ZOOM_MAX,
    arkSnapFileName,
    snapClampZoom,
    snapDoubleTapZoom,
    snapIsZoomed,
    snapPinchZoom,
    snapPullCloses,
    snapPullOffset,
    snapPullScale
} from "@/lib/ark-snap-view";
import {firstSnapSpecInReply} from "@/lib/ark-snap-call";
import {decodeAskVisual, askVisualIdentity, askVisualSpokenSummary} from "@/lib/ask-animaldex/visuals";
import {parseAskMarkdown} from "@/lib/ask-animaldex/markdown";
import {decodeArkSnap, type ArkSnap} from "@/lib/ark-snap";
import ArkSnapPhoto from "@/components/ask-animaldex/ark-snap-photo";

// SNAP-FIX, ARK-CLIPS, SHOWCASE and AROUND-ME on the web (the web-match-2 pass, 2026-12-19): the full-screen picture's numbers, a photo on a
// call, the two new fences, the photo component's four states, and where the chat wires each of them in.

const read = (path: string) => readFileSync(path, "utf8");
const SNAP = "5a5a5a5a-1111-4111-8111-5a5a5a5a5a5a";
const REQ = "6b6b6b6b-2222-4222-8222-6b6b6b6b6b6b";
const NOW = Date.parse("2026-12-14T12:00:00Z");

function snap(overrides: Record<string, unknown> = {}): ArkSnap {
    return decodeArkSnap({
        id: SNAP,
        capture_id: "7d1c4a2e-1b2c-4d3e-8f90-a1b2c3d4e5f6",
        voyage_animal_id: "0b3c9a52-7c1d-4f0e-9a42-1d6f5e8b7c20",
        image_url: "https://example.supabase.co/storage/v1/object/public/ark-snaps/a/b.jpg",
        width: 1080,
        height: 1350,
        taken_at: "2026-12-14T11:20:00Z",
        state: {activity: "asleep"},
        ...overrides
    }, SNAP) as ArkSnap;
}

test("the full-screen picture: zoom 1 to 5, a double tap goes to 2.5 and back, a pull down past 120 closes it", () => {
    assert.equal(SNAP_ZOOM_MAX, 5);
    assert.equal(SNAP_DOUBLE_TAP_ZOOM, 2.5);
    assert.equal(snapClampZoom(0.4), 1);
    assert.equal(snapClampZoom(9), 5);
    assert.equal(snapClampZoom(Number.NaN), 1);
    assert.equal(snapPinchZoom(2, 1.5), 3);
    assert.equal(snapPinchZoom(4, 3), 5);
    assert.equal(snapIsZoomed(1.01), false);
    assert.equal(snapIsZoomed(1.2), true);
    assert.equal(snapDoubleTapZoom(1), 2.5);
    assert.equal(snapDoubleTapZoom(2.5), 1);
    assert.equal(snapPullOffset(-30), 0);
    assert.equal(snapPullOffset(80), 80);
    assert.equal(SNAP_PULL_CLOSE_PX, 120);
    assert.equal(snapPullCloses(120), false);
    assert.equal(snapPullCloses(121), true);
    assert.equal(snapPullScale(0), 1);
    assert.equal(snapPullScale(300), 1 - 300 / 1800);
    assert.equal(snapPullScale(900), 1 - 300 / 1800);
    assert.equal(arkSnapFileName(SNAP, false), "AnimalDex-Ark-5a5a5a5a.jpg");
    assert.equal(arkSnapFileName(SNAP, true), "AnimalDex-Ark-5a5a5a5a.mp4");
});

test("a call's answer may carry one photo, view or film: the first block in the reply, or none", () => {
    const fence = (body: string) => `\`\`\`animaldex-snap\n${body}\n\`\`\``;
    assert.deepEqual(firstSnapSpecInReply(`Here you go.\n\n${fence(`{"snap":"${SNAP}"}`)}\n\nAnd more.`), {snap: SNAP, request: null, kind: null, event: null});
    assert.deepEqual(firstSnapSpecInReply(fence(`{"request":"${REQ}","kind":"clip"}`)), {snap: null, request: REQ, kind: "clip", event: null});
    // The first one when there are two; one that is cut off, made up or not an object is none.
    assert.equal(firstSnapSpecInReply(`${fence(`{"snap":"${SNAP}"}`)}\n${fence(`{"request":"${REQ}"}`)}`)?.snap, SNAP);
    assert.equal(firstSnapSpecInReply("```animaldex-snap\n{\"snap\":\"" + SNAP), null);
    assert.equal(firstSnapSpecInReply(fence('{"snap":"my-selfie"}')), null);
    assert.equal(firstSnapSpecInReply("No picture here."), null);
    assert.equal(firstSnapSpecInReply(null), null);
});

test("the call keeps the photo: the controller reads it out of the answer, the screen draws it top right over the call, the cross puts it away", () => {
    const controller = read("src/components/ask-animaldex/voice-call/voice-call-controller.ts");
    assert.match(controller, /const media = firstSnapSpecInReply\(reply\);\n\s+if \(media\) this\.set\(\{media\}\);/);
    assert.match(controller, /dismissMedia\(\) \{\n\s+if \(this\.state\.media\) this\.set\(\{media: null\}\);/);
    const screen = read("src/components/ask-animaldex/voice-call/voice-call-screen.tsx");
    // VOICE-PARITY (owner 2026-12-22, "return photos and videos etc like normal chat"): every picture of the reply is drawn in the
    // strip of cards beside the call (voice-call-cards.tsx), each with its own close; the top-right card is no longer drawn there.
    assert.match(screen, /<VoiceCallCards\n\s+finished=\{state\.finished\}/);
    const cards = read("src/components/ask-animaldex/voice-call/voice-call-cards.tsx");
    assert.match(cards, /<AnimalChatSnapBlock spec=\{card\.spec\} compactWidth=\{168\} soundAllowed=\{false\} \/>/);
    const media = read("src/components/ask-animaldex/voice-call/call-snap-media.tsx");
    assert.match(media, /compactWidth=\{CALL_SNAP_WIDTH\} soundAllowed=\{false\}/);
    assert.equal(media.includes("CALL_SNAP_WIDTH = 168"), true);
    assert.match(media, /top: "calc\(env\(safe-area-inset-top\) \+ 64px\)"/);
    // The thread's two request sites pass the showcase and around flags (the call says "snap" through rich.ts).
    const hook = read("src/components/ask-animaldex/use-ask-thread.ts");
    assert.equal((hook.match(/showcase: callbacks\.current\.chatBlocks,/g) ?? []).length, 2);
    assert.equal((hook.match(/around: callbacks\.current\.chatBlocks && callbacks\.current\.ownerChat,/g) ?? []).length, 2);
});

test("the call header has the small i, where the AI tag was: the lesson's sheet, or the AI notice alone", () => {
    const screen = read("src/components/ask-animaldex/voice-call/voice-call-screen.tsx");
    assert.match(screen, /\{info\}/);
    assert.equal(screen.includes("AiTag"), false);
    const conversation = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(conversation, /topic=\{lessonTopic \? \{\.\.\.lessonTopic, fullHref: null\} : null\}/);
    assert.match(conversation, /label=\{fillWords\(words\.ark\.match\.aboutLesson, \{name: lessonTopic\?\.name \?\? animalName\}\)\}/);
    // The sheet with no lesson is the notice alone.
    const info = read("src/components/ask-animaldex/chat-lesson-info.tsx");
    assert.match(info, /topic: ChatLessonTopic \| null;/);
    assert.match(info, /data-testid="chat-lesson-notice-only"/);
});

test("the needs strip no longer draws over the thread: its rows live in the Ark drawer only", () => {
    const conversation = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.equal(conversation.includes('data-testid="chat-needs"'), false);
    assert.equal(conversation.includes("<BondNeeds"), false);
    assert.equal(conversation.includes("ark-needs-strip"), false);
});

test("the datachart fence decodes to the chart the chat draws; a block with no title or no point is dropped; it is not read out", () => {
    const body = JSON.stringify({of: "stats", kind: "bar", title: "Me against the middle animal", y_max: 100, series: [{name: "Me", points: [{x: "Speed", y: 71, note: "faster than 87% of animals"}]}], summary: "Fast for its size."});
    const visual = decodeAskVisual("animaldex-datachart", body);
    assert.equal(visual?.kind, "datachart");
    assert.equal(visual?.kind === "datachart" ? visual.chart.series[0].points[0].y : null, 71);
    assert.equal(askVisualIdentity(visual!), "datachart-stats-Me against the middle animal");
    assert.equal(askVisualSpokenSummary(visual!), "Me against the middle animal: Fast for its size.");
    assert.equal(decodeAskVisual("animaldex-datachart", JSON.stringify({kind: "bar", series: [{name: "", points: [{x: "a", y: 1}]}]})), null);
    assert.equal(decodeAskVisual("animaldex-datachart", JSON.stringify({kind: "bar", title: "t", series: []})), null);
    assert.equal(decodeAskVisual("animaldex-datachart", "not json"), null);
    // In a reply it is its own drawing between the words, and a half-arrived one holds its place.
    const blocks = parseAskMarkdown(`Look.\n\n\`\`\`animaldex-datachart\n${body}\n\`\`\`\n\nThat is me.`);
    assert.deepEqual(blocks.map((block) => block.kind), ["paragraph", "visual", "paragraph"]);
    assert.deepEqual(parseAskMarkdown("```animaldex-datachart\n{\"kind\":\"bar\"").map((block) => block.kind), ["pendingVisual"]);
    const view = read("src/components/ask-animaldex/ask-visual.tsx");
    assert.match(view, /case "datachart":\s*return <AnimalChatDataChart chart=\{visual\.chart\} \/>;/);
});

test("the around fence names the picture: the day, or (anything else) who is around it; the facts are never in it", () => {
    assert.deepEqual(decodeAskVisual("animaldex-around", '{"show":"day"}'), {kind: "around", spec: {show: "day"}});
    assert.deepEqual(decodeAskVisual("animaldex-around", '{"show":"around"}'), {kind: "around", spec: {show: "around"}});
    assert.deepEqual(decodeAskVisual("animaldex-around", '{"view":" DAY "}'), {kind: "around", spec: {show: "day"}});
    assert.deepEqual(decodeAskVisual("animaldex-around", '{"of":"radar"}'), {kind: "around", spec: {show: "around"}});
    assert.equal(decodeAskVisual("animaldex-around", "{}"), null);
    assert.equal(decodeAskVisual("animaldex-around", '{"show":""}'), null);
    assert.equal(decodeAskVisual("animaldex-around", "[]"), null);
    assert.equal(askVisualIdentity({kind: "around", spec: {show: "day"}}), "around-day");
    assert.equal(askVisualSpokenSummary({kind: "around", spec: {show: "day"}}), "");
    const blocks = read("src/components/ask-animaldex/animal-chat-blocks.tsx");
    // Only in the owner's own card chat (the context's card); a radar dot's button puts the @mention in the message bar.
    assert.match(blocks, /if \(!context \|\| !captureId\) return null;/);
    assert.match(blocks, /onMention=\{context\.attachMention \?\? undefined\}/);
    const conversation = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(conversation, /attachMention: ownerChat \? attachAroundMention : null/);
    assert.match(conversation, /if \(!ownerChat \|\| composer\.trim\(\) !== ""\) return;/);
    assert.match(conversation, /aroundAskWords\(request\.action, token, request\.kindName, words\.ark\.match\)/);
    // The order the words are goes with them only while they stand as the button put them.
    assert.match(conversation, /if \(source === "form" && mapOrder && question\.trim\(\) === mapOrder\.words\) noteAwareOrder\(mapOrder\.act\);/);
});

test("the choices under a bare @mention: drawn under the newest finished reply, a tap sends the words WITH the mention and the row goes", () => {
    const conversation = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(conversation, /mentionChoices=\{message\.id === mentionChoicesId \? message\.mentionChoices \?\? null : null\}/);
    assert.match(conversation, /updateMessage\(message\.id, \{mentionChoices: undefined\}\);/);
    assert.match(conversation, /submit\(text, "chip", false, \[mentionChoicesMention\(choices\)\]\)/);
    assert.match(conversation, /const tagged = mentionsToSend\(\[\.\.\.mentions, \.\.\.extraMentions\], question\);/);
    const hook = read("src/components/ask-animaldex/use-ask-thread.ts");
    assert.match(hook, /options\.onCallEvent \? null : decodeMentionChoices\(event\.mention_choices\)/);
    assert.match(read("src/lib/ask-animaldex/thread.ts"), /mentionChoices\?: MentionChoices;/);
});

test("the next chip draws its kind's small symbol, the see offer's too", () => {
    const icon = read("src/components/ask-animaldex/next-chip-icon.tsx");
    for (const type of ["ask", "ark", "training", "trial", "catch", "see", "lesson", "domain", "chart"]) assert.match(icon, new RegExp(`\\b${type}: <path`), type);
    assert.match(read("src/components/ask-animaldex/ask-conversation.tsx"), /<NextChipIcon type=\{next\.type\} \/>/);
});

// MARK: - ArkSnapPhoto, the one photo component (the order card's result photo reuses it)

test("ArkSnapPhoto: pending is the developing slot, none is nothing, missed is the honest line, ready is the photo", () => {
    const pending = renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: null, state: "pending"}));
    assert.match(pending, /data-testid="chat-snap-pending"/);
    assert.ok(pending.includes(">Taking a photo…<"));
    assert.equal(renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: null, state: "none"})), "");
    const missed = renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: null, state: "missed", onRetry: async () => undefined}));
    assert.ok(missed.includes("Couldn’t get a clear shot. Try again in a bit."));
    assert.match(missed, /data-testid="chat-snap-try-again"/);
    const film = renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: null, state: "missed", film: true}));
    assert.ok(film.includes("Couldn’t film it this time. Try again in a bit."));
    assert.equal(film.includes("<button"), false);
    const filming = renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: null, state: "pending", film: true, tall: true}));
    assert.ok(filming.includes(">Filming…<"));
    assert.match(filming, /aspect-ratio:0\.5625/);

    const ready = renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: snap(), state: "ready", animalName: "Luna", locale: "en", now: NOW}));
    assert.match(ready, /data-testid="chat-snap"/);
    assert.match(ready, /aria-label="A real photo of Luna on the Ark\. On the Ark · 40 minutes ago"/);
    assert.ok(ready.includes(">On the Ark · 40 minutes ago<"));
    assert.match(ready, /<a href="\/ark\?focus=0b3c9a52-7c1d-4f0e-9a42-1d6f5e8b7c20&(amp;)?follow=1"/);
    // "Ready" with no snap read yet is the missed line, never an empty frame.
    assert.ok(renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: null, state: "ready"})).includes("Try again in a bit."));
    // Where the animal's place is the picture, the caption says so; a portrait says what it is.
    const place = renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: snap({state: {sight: {shown: "den"}}}), state: "ready", animalName: "Luna", locale: "en", now: NOW}));
    assert.ok(place.includes(">Where I am · 40 minutes ago<"));
    assert.match(place, /aria-label="A real photo of where Luna is on the Ark\. Where I am · 40 minutes ago"/);
    const portrait = renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: snap({state: {shown: "portrait"}}), state: "ready", now: NOW}));
    assert.ok(portrait.includes(">A portrait of my kind<"));
    // The caller's own caption words win over the reader's; the caption opens the Ark by a handler when the caller has one.
    const own = renderToStaticMarkup(createElement(ArkSnapPhoto, {snap: snap(), state: "ready", words: {caption: "Di Ark · {age}"}, onOpenArk: () => undefined, now: NOW}));
    assert.ok(own.includes(">Di Ark · 40 minutes ago<"));
    assert.match(own, /<button type="button" aria-label="Di Ark · 40 minutes ago" title="Opens the Ark"/);
    assert.equal(own.includes("<a "), false);
});

test("the photo's pieces are the app's: the photo fades in, a pull down closes the viewer, Try again is the owner's chat only", () => {
    const frame = read("src/components/ask-animaldex/ark-snap-frame.tsx");
    assert.match(frame, /var\(--r-inline\)/);
    assert.match(frame, /duration-\[450ms\]/);
    assert.match(frame, /onError=\{onPictureFailed\}/);
    const viewer = read("src/components/ask-animaldex/ark-snap-viewer.tsx");
    assert.match(viewer, /if \(snapPullCloses\(offsetRef\.current\.y\)\) \{\n\s+onClose\(\);/);
    assert.match(viewer, /sharer\.share/);
    assert.match(viewer, /event\.key === "Escape"/);
    const blocks = read("src/components/ask-animaldex/animal-chat-blocks.tsx");
    assert.match(blocks, /const retry = useMemo\(\(\) => \{\n\s+if \(!captureId\) return null;/);
    assert.match(blocks, /key=\{retriedId \?\? "reply"\}/);
});

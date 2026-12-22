import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {isDiscoverShellRoute} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";

const APP = "src/app/[locale]/(authenticated)/app";
const read = (path: string) => readFileSync(path, "utf8");

test("3.4 C1: the web app opens on Discover; Talk is /app/companions", () => {
    assert.match(read(`${APP}/page.tsx`), /import ExplorePage from "@\/app\/\[locale\]\/\(authenticated\)\/app\/explore\/page";\s+[\s\S]*export default ExplorePage;/);
    const talk = read(`${APP}/companions/page.tsx`);
    assert.match(talk, /<CompanionsPage /);
    assert.doesNotMatch(talk, /redirect\(/);
    assert.equal(isDiscoverShellRoute("/app"), true);
    assert.equal(isDiscoverShellRoute("/app/companions"), false);
    // Old links to the Daily Companion and the journal land on Talk.
    assert.match(read(`${APP}/journal/page.tsx`), /\/app\/companions`\)/);
    assert.match(read(`${APP}/train/daily-companion/page.tsx`), /\/app\/companions`\)/);
});

test("3.4 D1: the menu's places in the tab order, Capture the big one", () => {
    const menu = read(`${APP}/_components/side-menu.tsx`);
    const order = ["\"discover\"", "\"talk\"", "\"capture\", big: true", "\"collection\"", "\"profile-tab\""].map((id) => menu.indexOf(`testId: ${id}`));
    assert.ok(order.every((at) => at > 0), String(order));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
    // An animal picked in the menu opens its chat on Talk.
    assert.match(menu, /router\.push\(`\$\{localePrefix\}\/app\/companions`\)/);
});

test("3.4 S4 on the web: the lock is checked before the turn is taken", () => {
    const route = read("src/app/api/ask/stream/route.ts");
    const lock = route.indexOf("await arkTurnRefused(");
    const take = route.indexOf("takeAskTurn(request, viewer");
    assert.ok(lock > 0 && take > lock, "arkTurnRefused before takeAskTurn");
    // The server's own body (arkAnimalGoneBody), its switch (app_feature_flags), never an emergency.
    assert.match(route, /return askJson\(arkAnimalGoneBody\(subject\.captureId\.toLowerCase\(\)\), 409\)/);
    assert.match(route, /isAppFeatureOn\(await loadAppFeatureFlags\(\), ARK_CHAT_DEATH_LOCK_FLAG\)/);
    assert.match(route, /isEmergency: ASK_CRISIS_PATTERN\.test\(question \?\? ""\)/);
    assert.doesNotMatch(read("src/lib/ark-chat-death-lock.ts"), /voyage_config/);
});

test("3.4 C3-C5: the tag, the dead chat and the Ark messages are in the chat", () => {
    const chat = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(chat, /<ArkDeadChatBar/);
    assert.match(chat, /<ArkLifeTagView\b/);
    assert.match(chat, /<ArkMessageLabel /);
    assert.match(read("src/components/ask-animaldex/use-ask-thread.ts"), /throw new AskAnimalGoneError\(\)/);
    for (const file of [`${APP}/collection/collection-catalog.tsx`, `${APP}/capture/[id]/capture-detail-client.tsx`, `${APP}/collection/species/[slug]/species-view-client.tsx`]) {
        assert.match(read(file), /<ArkLifeTag captureId=/, file);
    }
    // Round 2: the chat header's tag is the short form (tap for the full line), never cut off. Cards polish (2026-12-18): it is the
    // Ark glyph and the hearts alone (`pill`); the level and the zoo / upkeep line are rows of its sheet.
    assert.match(chat, /<ArkLifeTagView\s+life=\{arkLife\}\s+words=\{lifeWords\}\s+locale=\{locale\}\s+className="ml-0\.5"\s+compact\s+pill\b[^>]*released=\{arkIsReleased\(chatPlace\)\}/);
    assert.doesNotMatch(chat, /<ArkPlaceLine[^>]*variant="header"/, "the zoo / upkeep line is a row of the pill's sheet, not under the bar");
    assert.doesNotMatch(chat, /<LevelChip\b/, "the level chip is a row of the pill's sheet, not in the bar");
    // The Profile history grid: the short form on the owner's own tiles in the app.
    const profile = read("src/app/[locale]/(composited)/u/[handle]/profile-content.tsx");
    assert.match(profile, /<ArkLifeTag captureId=\{capture\.id\} compact interactive=\{false\}/);
    assert.match(profile, /arkLife=\{surface === "app" && viewer\.isOwner\}/);
    // C5: the stat chips from ark_story_meta_v1, by the message's own id.
    assert.match(chat, /<ArkMessageLabel kind=\{message\.arkMessage\.kind\} messageId=\{message\.animalMessageId \?\? null\}/);
    assert.match(read("src/app/api/app/ark/story-meta/route.ts"), /rpc\("ark_story_meta_v1", \{p_message_ids: ids\}\)/);
    assert.match(read("src/app/api/app/ark/lives/route.ts"), /rpc\("ark_capture_lives_v1", \{p_capture_ids: ids\}\)/);
    assert.match(read("src/app/api/app/ark/revive/route.ts"), /rpc\("ark_revive_with_heart_v1", \{p_capture_id: captureId\}\)/);
});

test("3.4 D2: the embed's phone rule and its host messages are documented and wired", () => {
    const embed = read("public/ark/embed.html");
    assert.match(embed, /var appAskedLite = params\.get\("view"\) === "lite";/);
    assert.match(embed, /tell\(\{type: "ark:share-link", url: url\}\)/);
    assert.match(embed, /message\.type === "ark:view" && message\.view === "3d"/);
    assert.match(embed, /\?view=lite\|3d \(3\.4 Companions D2/);
    const view = read("src/app/[locale]/(composited)/ark/ark-view.tsx");
    assert.match(view, /arkChooseView\(\{asked: new URLSearchParams\(window\.location\.search\)\.get\("view"\), stored, memoryGB, phone\}\)/);
    assert.match(view, /phone=\{isPhone\}/);
    // The warning's code and words load with Lite, never with /ark's first JavaScript (the page-weight budget).
    assert.doesNotMatch(read("src/lib/ark-lite.ts"), /from "@\/lib\/ark-lite-warning"|from "\.\/ark-lite-warning"|warnTitle/);
    assert.doesNotMatch(view, /from "@\/lib\/ark-lite-warning"/);
    assert.match(read("src/ark-scene/lite/lite-view.ts"), /from "@\/lib\/ark-lite-warning"/);
});

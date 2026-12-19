import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import path from "node:path";
import test from "node:test";

import {
    ANIMAL_POST_NOTE_MAX,
    animalPostActions,
    animalPostFriendLabel,
    animalPostLeftToday,
    animalPostNoteState,
    animalPostSendProblem,
    decodeAnimalPostDirect,
    decodeAnimalPostFriends,
    decodeAnimalPostMeta,
    decodeAnimalPostSend,
    decodeAnimalPostSettings
} from "@/lib/ark-animal-post";
import {ARK_POST_WORDS_EN} from "@/lib/ark-animal-post-words";
import {COMPANION_WORDS_EN, companionWords} from "@/lib/companion-bond";
import {deliverableAskAnimalMessages, parseAskAnimalMessages} from "@/lib/ask-animaldex/animal-messages";
import {createAskMessage, loadAskThreads, saveAskThreads} from "@/lib/ask-animaldex/thread";

// ANIMAL-POST on the web (lane ANIMAL-POST-WEB, 2026-12-19; contract `animal-post/CONTRACT.md`): the decoders for the server's answers,
// what is offered under a carried message, the words each refusal code gets, and the words in all 45 languages.

const MSG = "8c7d2f0e-1a2b-4c3d-9e8f-0a1b2c3d4e5f";
const POST = "11111111-2222-4333-8444-555555555555";
const FRIEND = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const SPECIES = "99999999-8888-4777-8666-555555555555";
const OWNER = "01234567-89ab-4cde-8f01-23456789abcd";

const friend = (extra: Record<string, unknown> = {}) => ({
    animal_id: FRIEND, kind: "Great Egret", species_profile_id: SPECIES, icon_url: "https://cdn.example/egret.png", ...extra
});

const metaRow = (extra: Record<string, unknown> = {}) => ({
    message_id: MSG, post_id: POST, friend: friend({owner_name: "Lenny"}), is_reply: false, reported: false, can_reply: true, direct: "open", ...extra
});

// MARK: - Meta

test("a carried message's meta: the friend, whether it can be answered, and the direct state", () => {
    const meta = decodeAnimalPostMeta([metaRow()]);
    assert.deepEqual(Object.keys(meta), [MSG]);
    const row = meta[MSG];
    assert.equal(row.postId, POST);
    assert.equal(row.friend.animalId, FRIEND);
    assert.equal(row.friend.kind, "Great Egret");
    assert.equal(row.friend.ownerName, "Lenny");
    assert.equal(row.friend.iconUrl, "https://cdn.example/egret.png");
    assert.equal(row.friend.nickname, null);
    assert.equal(row.canReply, true);
    assert.equal(row.direct, "open");
    assert.equal(row.isReply, false);
    assert.equal(row.reported, false);
});

test("the web route's {meta: [...]} wrapper reads the same, and ids are kept in lower case", () => {
    const wrapped = decodeAnimalPostMeta({meta: [metaRow({message_id: MSG.toUpperCase()})]});
    assert.deepEqual(Object.keys(wrapped), [MSG]);
});

test("a row that is not whole is left out, and an unknown direct state hides the button", () => {
    assert.deepEqual(decodeAnimalPostMeta(null), {});
    assert.deepEqual(decodeAnimalPostMeta("x"), {});
    assert.deepEqual(decodeAnimalPostMeta([metaRow({post_id: "nope"})]), {});
    assert.deepEqual(decodeAnimalPostMeta([metaRow({friend: {kind: "Great Egret"}})]), {});
    assert.deepEqual(decodeAnimalPostMeta([metaRow({message_id: undefined})]), {});
    assert.equal(decodeAnimalPostMeta([metaRow({direct: "weird"})])[MSG].direct, "off");
    assert.equal(decodeAnimalPostMeta([metaRow({can_reply: "yes"})])[MSG].canReply, false);
    const noIcon = decodeAnimalPostMeta([metaRow({friend: friend({icon_url: "javascript:alert(1)"})})])[MSG];
    assert.equal(noIcon.friend.iconUrl, null, "only web addresses are drawn as icons");
});

test("the friend is named by its person when they share a name, else by its kind", () => {
    const words = ARK_POST_WORDS_EN;
    assert.equal(animalPostFriendLabel({kind: "Great Egret", ownerName: "Lenny"}, words), "Lenny's Great Egret");
    assert.equal(animalPostFriendLabel({kind: "Great Egret", ownerName: null}, words), "a Great Egret friend");
});

test("what is offered under a carried message", () => {
    assert.deepEqual(animalPostActions({canReply: true, direct: "open", reported: false}), {reply: true, direct: "go", report: true});
    assert.deepEqual(animalPostActions({canReply: false, direct: "ask", reported: false}), {reply: false, direct: "consent", report: true});
    assert.equal(animalPostActions({canReply: true, direct: "mine_off", reported: false}).direct, "consent");
    assert.equal(animalPostActions({canReply: true, direct: "theirs_off", reported: false}).direct, "explain");
    assert.equal(animalPostActions({canReply: true, direct: "off", reported: false}).direct, null);
    assert.deepEqual(animalPostActions({canReply: true, direct: "open", reported: true}), {reply: false, direct: null, report: false});
});

// MARK: - Settings and friends

test("the settings: off, or not available, draws nothing", () => {
    assert.equal(decodeAnimalPostSettings(null), null);
    assert.equal(decodeAnimalPostSettings({ok: false, code: "off"}), null);
    assert.equal(decodeAnimalPostSettings({ok: true, available: false, enabled: true}), null);
    const settings = decodeAnimalPostSettings({ok: true, available: true, enabled: true, direct_ok: false, direct_asked: true, interests: true, sent_today: 2, daily_limit: 5});
    assert.deepEqual(settings, {available: true, enabled: true, directOk: false, directAsked: true, interests: true, sentToday: 2, dailyLimit: 5});
    assert.equal(animalPostLeftToday(settings!), 3);
    assert.equal(animalPostLeftToday({sentToday: 9, dailyLimit: 5}), 0);
});

test("the friends a note can go to: best first, a waiting friend marked, the entry only when the server said ok", () => {
    const base = {ok: true, available: true, enabled: false, direct_ok: false, direct_asked: false, interests: false, sent_today: 0, daily_limit: 5, animal_id: "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff"};
    const friends = decodeAnimalPostFriends({
        ...base,
        friends: [friend({owner_name: "Lenny", waiting: false}), friend({animal_id: "cccccccc-dddd-4eee-8fff-000000000000", waiting: true}), {kind: "no id"}]
    });
    assert.ok(friends);
    assert.equal(friends.friends.length, 2, "a friend without an id is left out");
    assert.equal(friends.friends[0].waiting, false);
    assert.equal(friends.friends[1].waiting, true);
    assert.equal(friends.settings.enabled, false);
    assert.equal(friends.animalId, "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff");
    assert.equal(decodeAnimalPostFriends({ok: false, code: "not_aboard", available: true}), null);
    assert.equal(decodeAnimalPostFriends({ok: false, code: "off"}), null);
    assert.equal(decodeAnimalPostFriends({...base, available: false, friends: []}), null);
    assert.equal(decodeAnimalPostFriends(undefined), null);
    const many = decodeAnimalPostFriends({...base, friends: Array.from({length: 20}, (_, i) => friend({animal_id: `aaaaaaaa-bbbb-4ccc-8ddd-${String(i).padStart(12, "0")}`}))});
    assert.equal(many?.friends.length, 12, "at most 12");
});

// MARK: - Reply yourself

test("Reply yourself: open, the first-time question, their person's no, or gone", () => {
    assert.deepEqual(decodeAnimalPostDirect({ok: true, user_id: OWNER.toUpperCase(), display_name: " Lenny "}), {kind: "open", userId: OWNER, displayName: "Lenny"});
    assert.deepEqual(decodeAnimalPostDirect({ok: true, user_id: OWNER}), {kind: "open", userId: OWNER, displayName: null});
    assert.deepEqual(decodeAnimalPostDirect({ok: false, code: "ask"}), {kind: "consent"});
    assert.deepEqual(decodeAnimalPostDirect({ok: false, code: "mine_off"}), {kind: "consent"});
    assert.deepEqual(decodeAnimalPostDirect({ok: false, code: "theirs_off"}), {kind: "theirs_off"});
    assert.deepEqual(decodeAnimalPostDirect({ok: false, code: "off"}), {kind: "gone"});
    assert.deepEqual(decodeAnimalPostDirect({ok: false, code: "not_found"}), {kind: "gone"});
    assert.deepEqual(decodeAnimalPostDirect({ok: true, user_id: "x"}), {kind: "gone"});
    assert.deepEqual(decodeAnimalPostDirect(null), {kind: "gone"});
});

// MARK: - Sending

test("the edge function's answer", () => {
    assert.deepEqual(decodeAnimalPostSend({ok: true, delivered: true, post_id: POST.toUpperCase()}), {ok: true, postId: POST});
    assert.deepEqual(decodeAnimalPostSend({ok: false, code: "personal", refusal: " Keep it kind. "}), {ok: false, code: "personal", refusal: "Keep it kind."});
    assert.deepEqual(decodeAnimalPostSend({ok: false}), {ok: false, code: "failed", refusal: null});
    assert.deepEqual(decodeAnimalPostSend(null), {ok: false, code: "failed", refusal: null});
});

test("every code in the contract has a kind sentence; off draws nothing; not_enabled offers the switch", () => {
    const words = ARK_POST_WORDS_EN;
    const text = (code: string, refusal?: string | null) => {
        const problem = animalPostSendProblem({code, refusal}, words, "Luna");
        assert.ok(problem.kind !== "off", code);
        assert.ok(problem.text.trim().length > 0, code);
        return problem.text;
    };
    assert.deepEqual(animalPostSendProblem({code: "off"}, words, "Luna"), {kind: "off"});
    const enable = animalPostSendProblem({code: "not_enabled"}, words, "Luna");
    assert.equal(enable.kind, "enable");
    assert.ok(enable.kind === "enable" && enable.text.includes(words.enableTitle), "it names the switch");
    assert.equal(text("not_aboard"), "Luna needs to be on the Ark to carry messages.");
    for (const code of ["not_friends", "friend_unavailable", "own_animal", "not_found"]) assert.equal(text(code), words.friendUnavailable);
    assert.equal(text("empty"), words.empty);
    assert.equal(text("too_long"), words.tooLong);
    assert.equal(text("daily_limit"), words.dailyLimit);
    assert.equal(text("waiting"), words.waitingNote);
    assert.equal(text("friend_busy"), words.busy);
    assert.equal(text("busy"), words.busy);
    assert.equal(text("unsafe"), words.refused);
    assert.equal(text("spam"), words.refused);
    assert.equal(text("personal"), words.personal);
    assert.equal(text("care"), words.care);
    assert.equal(text("failed"), words.failed);
    assert.equal(text("something_new"), words.failed, "a code the web does not know is a plain 'try again'");
});

test("the server's own sentence wins whatever the code (as iOS), except where the switch is offered or the feature is off", () => {
    const words = ARK_POST_WORDS_EN;
    for (const code of ["unsafe", "personal", "spam", "care", "waiting", "daily_limit", "failed"]) {
        const problem = animalPostSendProblem({code, refusal: "  Luna would rather not carry that one.  "}, words, "Luna");
        assert.deepEqual(problem, {kind: "text", text: "Luna would rather not carry that one."}, code);
    }
    assert.deepEqual(animalPostSendProblem({code: "off", refusal: "x"}, words, "Luna"), {kind: "off"});
    const enable = animalPostSendProblem({code: "not_enabled", refusal: "Turn it on first."}, words, "Luna");
    assert.deepEqual(enable, {kind: "enable", text: "Turn it on first."});
    assert.deepEqual(animalPostSendProblem({code: "care", refusal: "   "}, words, "Luna"), {kind: "text", text: words.care}, "a blank sentence is no sentence");
});

test("a note: something in it, and within 280 characters", () => {
    assert.equal(ANIMAL_POST_NOTE_MAX, 280);
    assert.equal(animalPostNoteState("   ").canSend, false);
    assert.deepEqual(animalPostNoteState("  Hello  "), {text: "Hello", length: 5, canSend: true, over: false});
    assert.equal(animalPostNoteState("a".repeat(280)).canSend, true);
    const over = animalPostNoteState("a".repeat(281));
    assert.equal(over.canSend, false);
    assert.equal(over.over, true);
});

// MARK: - In the chat

test("an ark_post message joins the thread as one, with its kind kept for the thread's own copy", () => {
    const incoming = parseAskAnimalMessages([
        {id: MSG, body: "Lenny's Great Egret came by. It says hello.", created_at: "2026-12-19T10:00:00Z", read_at: null, kind: "ark_post"},
        {id: POST, body: "A story.", created_at: "2026-12-19T09:00:00Z", read_at: null, kind: "ark_story"},
        {id: FRIEND, body: "Plain.", created_at: "2026-12-19T08:00:00Z", read_at: null, kind: "thought"}
    ]);
    assert.deepEqual(incoming.map((message) => message.arkKind ?? null), ["ark_post", "ark_story", null]);
    assert.equal(deliverableAskAnimalMessages(incoming, []).length, 3);
    const message = createAskMessage("assistant", incoming[0].body, {animalMessageId: MSG, arkMessage: {kind: "ark_post"}});
    assert.deepEqual(message.arkMessage, {kind: "ark_post"});
    const kept = new Map<string, string>();
    const storage = {getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k)};
    saveAskThreads(storage, {t: [createAskMessage("user", "hi"), message]});
    const back = loadAskThreads(storage).t?.find((m) => m.animalMessageId === MSG);
    assert.deepEqual(back?.arkMessage, {kind: "ark_post"}, "a reload keeps it");
});

test("the chat draws a carried message with its label and actions, hides a reported one, and offers the entry from the server's list only", () => {
    const source = readFileSync(path.join(process.cwd(), "src/components/ask-animaldex/ask-conversation.tsx"), "utf8");
    assert.match(source, /message\.arkMessage\.kind === "ark_post"/);
    assert.match(source, /<AnimalPostLabel messageId=/);
    assert.match(source, /<AnimalPostActions/);
    assert.match(source, /animalPostHidden\.has\(message\.animalMessageId\)/);
    assert.match(source, /animalPost\.friends && lifeCaptureId/);
    assert.match(source, /<AnimalPostSettingsRows/);
    assert.match(source, /<AnimalPostSheet/);
});

// MARK: - The words, in every language

const LOCALE_DIR = path.join(process.cwd(), "src/data/locales");
const flat = (value: unknown, prefix = ""): Record<string, string> => Object.fromEntries(Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) =>
    typeof entry === "string" ? [[`${prefix}${key}`, entry]] : Object.entries(flat(entry, `${prefix}${key}.`))));
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");
/** Words that really are the same in a language as in English. */
const SAME_AS_ENGLISH = new Set(["da.send", "nb.send"]);

test("the words exist in all 45 languages, with the English's placeholders, and none is left in English", () => {
    const files = ["en.json", "id.json", ...readdirSync(path.join(LOCALE_DIR, "ark")).map((name) => `ark/${name}`)];
    assert.equal(files.length, 45);
    const english = flat(ARK_POST_WORDS_EN);
    assert.equal(Object.keys(english).length, 47);
    for (const file of files) {
        const code = file.replace(/^ark\//, "").replace(/\.json$/, "");
        const post = JSON.parse(readFileSync(path.join(LOCALE_DIR, file), "utf8")).companions?.ark?.post;
        assert.ok(post, `${file} has companions.ark.post`);
        const words = flat(post);
        assert.deepEqual(Object.keys(words).sort(), Object.keys(english).sort(), `${file}: the same keys`);
        for (const [key, value] of Object.entries(words)) {
            assert.ok(value.trim().length > 0, `${file} ${key} is empty`);
            assert.equal(placeholders(value), placeholders(english[key]!), `${file} ${key}: placeholders`);
            if (code !== "en" && !SAME_AS_ENGLISH.has(`${code}.${key}`)) assert.notEqual(value, english[key], `${file} ${key} is still English`);
        }
    }
});

test("the English file says what the code says", () => {
    const en = JSON.parse(readFileSync(path.join(LOCALE_DIR, "en.json"), "utf8")).companions.ark.post;
    assert.deepEqual(en, ARK_POST_WORDS_EN);
    assert.deepEqual(COMPANION_WORDS_EN.ark.post, ARK_POST_WORDS_EN);
});

test("the words overlay: a language's own words win, the English fills any that are missing", () => {
    const de = JSON.parse(readFileSync(path.join(LOCALE_DIR, "ark/de.json"), "utf8")).companions;
    const german = companionWords(de);
    assert.equal(german.ark.post.replyYourself, "Selbst antworten");
    const partial = companionWords({ark: {post: {report: "Zu"}}});
    assert.equal(partial.ark.post.report, "Zu");
    assert.equal(partial.ark.post.replyYourself, ARK_POST_WORDS_EN.replyYourself);
});

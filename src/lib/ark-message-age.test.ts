import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {arkMessageAge} from "@/lib/ark-snap";

// "FROM THE ARK · 2 hours ago" (owner 2026-12-21; iOS AnimalArkNoteLabel / ArkAnimalPostLabel, `Date.relativeTimestamp`): when the message came,
// from its own created time, in the reader's language.

const NOW = Date.parse("2026-12-21T12:00:00Z");
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

test("a message under 45 seconds old says 'a moment ago' in the reader's words; after that, the browser's own relative words", () => {
    assert.equal(arkMessageAge("2026-12-21T11:59:30Z", "en", NOW), "a moment ago");
    assert.equal(arkMessageAge("2026-12-21T11:59:30Z", "id", NOW, "baru saja"), "baru saja");
    assert.equal(arkMessageAge("2026-12-21T12:00:30Z", "en", NOW), "a moment ago", "a clock a little ahead is not a negative age");
    assert.equal(arkMessageAge("2026-12-21T11:20:00Z", "en", NOW), "40 minutes ago");
    assert.equal(arkMessageAge("2026-12-21T10:00:00Z", "en", NOW), "2 hours ago");
    assert.equal(arkMessageAge("2026-12-21T10:00:00Z", "id", NOW), "2 jam yang lalu");
    assert.equal(arkMessageAge("2026-12-20T12:00:00Z", "en", NOW), "yesterday");
    assert.equal(arkMessageAge("2026-12-18T12:00:00Z", "en", NOW), "3 days ago");
});

test("a message a week or more old is said in weeks, months or years; no readable time says nothing", () => {
    assert.equal(arkMessageAge("2026-12-07T12:00:00Z", "en", NOW), "2 weeks ago");
    assert.equal(arkMessageAge("2026-10-21T12:00:00Z", "en", NOW), "2 months ago");
    assert.equal(arkMessageAge("2024-12-21T12:00:00Z", "en", NOW), "2 years ago");
    assert.equal(arkMessageAge(null, "en", NOW), null);
    assert.equal(arkMessageAge("not a date", "en", NOW), null);
});

test("the chat gives both 'From the Ark' labels the message's own created time", () => {
    const chat = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(chat, /<AnimalPostLabel [^>]*createdAt=\{message\.createdAt\}/);
    assert.match(chat, /<ArkMessageLabel [^>]*createdAt=\{message\.createdAt\}/);
    assert.match(read("src/components/ark/ark-dead-chat-bar.tsx"), /arkMessageAge\(createdAt/);
    assert.match(read("src/components/ask-animaldex/animal-post-block.tsx"), /arkMessageAge\(createdAt/);
});

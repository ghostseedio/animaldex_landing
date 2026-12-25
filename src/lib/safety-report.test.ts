import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {safetyPageText, type YearOfReplies} from "@/lib/safety-report";

const page = readFileSync("src/data/ai-and-safety.md", "utf8");
const numbers = (text: string) => text.split("\n").filter((line) => /^- (\*\*In \d|The number for)/.test(line));

test("a year's number comes when the year is over, and stays", async () => {
    const asked: number[] = [];
    const read = async (year: number): Promise<YearOfReplies | null> => {
        asked.push(year);
        return {2026: {count: 7, counted_from: "2026-11-06"}, 2027: {count: 1, counted_from: "2027-01-01"}, 2028: {count: 1234, counted_from: "2028-01-01"}}[year] ?? null;
    };
    assert.deepEqual(numbers(await safetyPageText(page, new Date("2026-12-31T23:59:59Z"), read)), ["- The number for 2026 comes here on January 1, 2027."]);
    assert.deepEqual(asked, []);
    assert.deepEqual(numbers(await safetyPageText(page, new Date("2027-01-01T00:00:00Z"), read)), [
        "- **In 2026:** 7 times. We have counted since November 6, 2026, when this reply started."
    ]);
    assert.deepEqual(numbers(await safetyPageText(page, new Date("2030-02-01T00:00:00Z"), read)), [
        "- **In 2029:** we can't show the number right now. Please come back in an hour.",
        "- **In 2028:** 1,234 times.",
        "- **In 2027:** once.",
        "- **In 2026:** 7 times. We have counted since November 6, 2026, when this reply started."
    ]);
});

test("both addresses of the page show it, and are read again every hour", async () => {
    assert.ok(!(await safetyPageText(page, new Date("2027-06-01T00:00:00Z"), async () => null)).includes("{{"));
    for (const file of ["src/app/legal/ai-and-safety/page.tsx", "src/app/[locale]/legal/ai-and-safety/page.tsx"]) {
        const source = readFileSync(file, "utf8");
        assert.ok(source.includes("await safetyPageText(policy)") && source.includes("export const revalidate = 3600;"), file);
    }
});

test("both documents say what an AI notes about a chat", () => {
    const policy = readFileSync("src/data/privacy-policy.md", "utf8").split("\n").find((line) => line.startsWith("7. **One word about a chat**")) ?? "";
    const safety = page.split("\n").find((line) => line.startsWith("- To learn what people use the chats for")) ?? "";
    // What is stored: the columns of `animal_chat_use_labels` in the apps' database.
    const stored: Record<string, RegExp> = {
        use_label: /notes one word/,
        wants_follow_through: /asked for something to happen later/,
        user_id: /with the user's account/,
        thread_key: /which chat/,
        species_profile_id: /chat and animal/,
        first_message_id: /the message it began with/,
        started_at: /when it began/,
        last_message_at: /began and ended/,
        user_message_count: /how many messages the user wrote/,
        surface: /in the app or on the website/,
        origin: /how the user came to the chat/,
        model: /which AI read it/,
        labelled_at: /read it and when/
    };
    for (const [column, words] of Object.entries(stored)) assert.match(policy, words, column);
    // What it is for, who is left out, and how it ends.
    for (const words of [/only at (the )?totals/, /talk the way/, /under 18/, /whose age we do(n't| not) know/, /within three hours of a crisis reply/, /"Personalise conversations"/, /[Dd]eleted? (the chat|with its conversation)/]) {
        assert.match(policy, words);
        assert.match(safety, words);
    }
});

test("both documents name everything a safety record holds", () => {
    const said: Record<string, RegExp> = {
        user_id: /your account if you are signed in/,
        species_profile_id: /in the app also the animal/,
        surface: /whether it was in the app or on the website/,
        action: /which reply was given/,
        category: /a short category/,
        source: /what led to it \(.*list of words.*age check\)/,
        age_band: /your age group/
    };
    const insert = readFileSync("src/lib/ask-animaldex/crisis.ts", "utf8").match(/from\("safety_events"\)\.insert\(\{([\s\S]*?)\}\)/)?.[1] ?? "";
    assert.deepEqual([...insert.matchAll(/^\s*(\w+):/gm)].map((match) => match[1]).sort(), Object.keys(said).sort());
    for (const file of ["ai-and-safety", "privacy-policy"]) {
        const text = readFileSync(`src/data/${file}.md`, "utf8");
        for (const [column, words] of Object.entries({...said, created_at: /the date and time/})) assert.match(text, words, `${file}: ${column}`);
    }
});

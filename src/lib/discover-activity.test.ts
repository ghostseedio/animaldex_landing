import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {createClient} from "@supabase/supabase-js";
import {readUnseenActivity} from "@/lib/discover-activity";

/** The real client against a pretend server: which lists it is asked for, in order. */
async function asked(signedIn: boolean, refused: string[] = []) {
    const lists: string[] = [];
    const client = createClient("https://db.invalid", "anon", {
        auth: {persistSession: false, autoRefreshToken: false},
        global: {
            fetch: async (input) => {
                const list = new URL(String(input)).pathname.split("/").pop() ?? "";
                lists.push(list);
                const no = refused.some((part) => list.includes(part));
                return new Response(JSON.stringify(no ? {code: "42501", message: "permission denied"} : [{id: list}]), {status: no ? 401 : 200, headers: {"content-type": "application/json"}});
            }
        }
    });
    const result = await readUnseenActivity(client as unknown as Parameters<typeof readUnseenActivity>[0], "discover_trade_history_unseen_v1", "discover_trade_history_v1", "id", "completed_at", 12, signedIn);
    return {lists, rows: result.data as unknown as Array<{id: string}>};
}

test("a signed-out visitor never asks for the ranked list, and gets the normal one with the first request", async () => {
    const {lists, rows} = await asked(false, ["_ranked_"]);
    assert.deepEqual(lists, ["discover_trade_history_unseen_v1"]);
    assert.deepEqual(rows, [{id: "discover_trade_history_unseen_v1"}]);
});

test("a signed-in reader gets the ranked list, and the normal ones where it fails", async () => {
    assert.deepEqual((await asked(true)).lists, ["discover_trade_history_ranked_v1"]);
    const {lists, rows} = await asked(true, ["_ranked_", "_unseen_"]);
    assert.deepEqual(lists, ["discover_trade_history_ranked_v1", "discover_trade_history_unseen_v1", "discover_trade_history_v1"]);
    assert.deepEqual(rows, [{id: "discover_trade_history_v1"}]);
});

test("the Discover page passes on whether somebody is signed in, for every activity list", () => {
    const source = fs.readFileSync("src/data/discover-timeline.ts", "utf8");
    assert.match(source, /const signedIn = Boolean\(viewerId\);/);
    const calls = source.split("\n").filter((line) => line.includes("readUnseenActivity(supabase"));
    assert.equal(calls.length, 4);
    for (const call of calls) assert.match(call, /, activityLimit, signedIn\),$/);
});

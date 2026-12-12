// Animal Bond: the chat's ack publisher mirrors bond-live's (kept separate so the chat bundle never loads ark-scene).
// This pins the two to one wire: same storage key, channel and event, and a mirrored write decodes as a real ack.
import assert from "node:assert/strict";
import test from "node:test";
import {ACK_CHANNEL, ACK_EVENT, ACK_KEEP_MS, ACK_STORAGE_KEY, decodeAck} from "@/ark-scene/intent-ack";
import {ASK_ACK_CHANNEL, ASK_ACK_EVENT, ASK_ACK_STORAGE_KEY, publishAskIntentAck} from "@/lib/ask-animaldex/intent-ack-publish";

test("ack parity: the chat publishes on bond-live's storage key, channel and event", () => {
    assert.equal(ASK_ACK_STORAGE_KEY, ACK_STORAGE_KEY);
    assert.equal(ASK_ACK_CHANNEL, ACK_CHANNEL);
    assert.equal(ASK_ACK_EVENT, ACK_EVENT);
    assert.equal(ACK_KEEP_MS, 10 * 60_000);
});

test("ack parity: what the chat writes, the Ark decodes", () => {
    let stored: string | null = null;
    const posted: unknown[] = [];
    const id = "0f8e3c2a-1b2c-4d5e-8f90-1234567890ab";
    publishAskIntentAck(id.toUpperCase(), "go_to_water", 1_000, {read: () => stored, write: (v) => { stored = v; }, post: (a) => posted.push(a)});
    const list = JSON.parse(stored ?? "[]") as unknown[];
    assert.deepEqual(decodeAck(list[0]), {animalId: id, intent: "go_to_water", at: 1_000});
    assert.deepEqual(decodeAck(posted[0]), {animalId: id, intent: "go_to_water", at: 1_000});
});

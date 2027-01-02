/**
 * Animal Bond byte-identity on the web (CONTRACT "Switches": with every switch off the chat prompts, including the
 * uncached user turn, are byte-identical to main). Hashes from `__fixtures__/ark-bond-identity.ts` on landing
 * origin/main bba3d4ca6, before any Bond code existed (bond-chat decisions D1). The two cached-block hashes were re-taken
 * 2026-12-15 on origin/main 05beefb7c (a clean checkout with no Bond code): main's chat drawings moved them; `ark` and
 * `user` did not. Re-taken 2026-12-18 (lane SHOWCASE: the reply-length rules in the two cached blocks were cut once).
 * Re-taken 2026-12-19 (web-match, prompt-copy: the apps' CALL-QUALITY rules, 714c95ba1: the lesson only when it fits, no pity filler, health sized to what it is):
 * the shared rules in block 1 changed; block 2, `ark` and `user` did not move.
 * 2026-12-31: block 2 changed on purpose: follow-ups are drawn as buttons, so they are 2 to 4 words long (the owner).
 * 2027-01-02: block 1 changed on purpose: how a lesson is explained (the owner, talking with a robin).
 * 2027-01-02, 20:04: block 1 again, one rule: asked what its lesson means, the animal says first what it means for the person (the owner).
 */
import nodeAssert from "node:assert/strict";
import test from "node:test";
import {identityArkLines, identitySystemBlocks, identityUserPrompt, sha256} from "@/lib/ask-animaldex/__fixtures__/ark-bond-identity";

export const MAIN_HASHES = {
    block1: "25886d64772aa1faee7eec1b536e9429d4274c6ca3bf6134386e261ac1fdca76",
    block2: "59c0a8a6448e9bd131b4f6586f033b2a73321408e1dfee9b8e1258cb545e32dc",
    ark: "3bee88b263a901837531fefd7b375a55c6131a4653f3dc70872b07227a0d1d21",
    user: "a85ce35a215527209fdc9a1d5ed1d565cf6a66e6f095d24de454208e1a5cc91c"
};

test("identity: the cached system blocks are main's, byte for byte", () => {
    const [one, two] = identitySystemBlocks();
    nodeAssert.equal(sha256(one), MAIN_HASHES.block1);
    nodeAssert.equal(sha256(two), MAIN_HASHES.block2);
});

test("identity: with no Bond the ark lines and the full user turn are main's", () => {
    const lines = identityArkLines();
    nodeAssert.equal(sha256(lines.join("\n")), MAIN_HASHES.ark);
    nodeAssert.equal(sha256(identityUserPrompt(lines)), MAIN_HASHES.user);
});

// Step 2: the diary and needs change only the uncached user turn; switches off, nothing changes at all.
import {BOND_FLAGS_OFF, decodeBondFlags, parseBondDiary} from "@/lib/ask-animaldex/ark-bond";
import {arkSelfBondFor, arkSelfPromptLines, parseArkSelfFacts} from "@/lib/ask-animaldex/ark-chat-self";
import {IDENTITY_NOW, identitySelfFactsRaw} from "@/lib/ask-animaldex/__fixtures__/ark-bond-identity";
import {POISON} from "./ask-animaldex-ark-bond.test";

const ALL_ON = decodeBondFlags(Object.fromEntries(["bond_diary", "bond_needs_v2", "bond_chat_intents", "bond_hunt_intent", "bond_guard", "bond_profile", "bond_push"].map((k) => [k, true])));
const diaryRows = () => parseBondDiary([{
    at: "2026-12-13T09:00:00Z", ark_day: 412, role: "actor", kind: "courting", outcome: "declined", reason: "owner_wish",
    other_kind: "Gray Wolf", other_sex: "female", place: "forest", source: "recorded",
    other_animal_id: POISON.otherAnimalId, other_owner: POISON.ownerName, owner_handle: POISON.username, user_id: POISON.otherUserId
}]);

test("identity: every switch off gives no Bond turn, so the user turn is main's", () => {
    const facts = parseArkSelfFacts(identitySelfFactsRaw());
    nodeAssert.equal(arkSelfBondFor(BOND_FLAGS_OFF, diaryRows(), facts, IDENTITY_NOW), null);
    const withNeeds = parseArkSelfFacts({...identitySelfFactsRaw(), needs2: {social: "alone_of_kind", energy: "tired"}});
    const off = arkSelfPromptLines(withNeeds, {mode: "self", greeting: false, asked: true, quiet: false, now: IDENTITY_NOW});
    nodeAssert.equal(sha256(off.join("\n")), MAIN_HASHES.ark);
    nodeAssert.equal(sha256(identityUserPrompt(off)), MAIN_HASHES.user);
});

test("identity: switches on change only the user turn; both cached blocks stay main's; nothing identifying leaks", () => {
    const facts = parseArkSelfFacts({...identitySelfFactsRaw(), needs2: {social: "alone_of_kind", energy: "tired"}});
    const bond = arkSelfBondFor(ALL_ON, diaryRows(), facts, IDENTITY_NOW);
    nodeAssert.ok(bond);
    const user = identityUserPrompt(arkSelfPromptLines(facts, {mode: "self", greeting: false, asked: true, quiet: false, now: IDENTITY_NOW, bond}));
    nodeAssert.notEqual(sha256(user), MAIN_HASHES.user);
    const [one, two] = identitySystemBlocks();
    nodeAssert.equal(sha256(one), MAIN_HASHES.block1);
    nodeAssert.equal(sha256(two), MAIN_HASHES.block2);
    nodeAssert.ok(user.includes("ark_my_diary — "));
    nodeAssert.equal(user.includes("ark_my_history — "), false);
    nodeAssert.equal(user.includes("never that you are lonely"), false);
    nodeAssert.ok(user.includes('"way_out":"others_of_my_kind_live_elsewhere_on_the_ark"'));
    for (const bad of Object.values(POISON)) nodeAssert.equal(user.includes(bad), false, bad);
});

import {bondTonePromptLines} from "@/lib/ask-animaldex/ark-bond-profile";

test("identity: the tone line lives in the user turn only; no tone adds not one byte", () => {
    const user = identityUserPrompt([...identityArkLines(), ...bondTonePromptLines({playful: 0.2, calm: -0.1})]);
    nodeAssert.ok(user.includes("bond_tone — "));
    for (const bad of Object.values(POISON)) nodeAssert.equal(user.includes(bad), false);
    const [one, two] = identitySystemBlocks();
    nodeAssert.equal(sha256(one), MAIN_HASHES.block1);
    nodeAssert.equal(sha256(two), MAIN_HASHES.block2);
    nodeAssert.equal(sha256(identityUserPrompt([...identityArkLines(), ...bondTonePromptLines(null)])), MAIN_HASHES.user);
    nodeAssert.equal(sha256(identityUserPrompt([...identityArkLines(), ...bondTonePromptLines({playful: 0.01})])), MAIN_HASHES.user);
});

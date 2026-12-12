/**
 * Animal Bond byte-identity on the web (CONTRACT "Switches": with every switch off the chat prompts, including the
 * uncached user turn, are byte-identical to main). Hashes from `__fixtures__/ark-bond-identity.ts` on landing
 * origin/main bba3d4ca6, before any Bond code existed (bond-chat decisions D1).
 */
import nodeAssert from "node:assert/strict";
import test from "node:test";
import {identityArkLines, identitySystemBlocks, identityUserPrompt, sha256} from "@/lib/ask-animaldex/__fixtures__/ark-bond-identity";

export const MAIN_HASHES = {
    block1: "429c75e8123312b9320e5c1c551c384833ad81b22bc84f7bfe9c47afbe88d3d0",
    block2: "64a1ce1e2de8b896c9412e86275cb056198501b6644c2e87796fd860dea82d55",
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

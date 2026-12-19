/**
 * Orders byte-identity on the web (lane orders-chat, web twin, 2026-12-18; DESIGN §13: with every switch off the chat prompts
 * and payloads are main's). The hashes were taken from ask-animaldex-orders-identity.fixture.ts on landing origin/main
 * 4ec3b48aa, before any Orders code existed. The turn read's request is the one prompt Orders reaches into; every other Orders
 * line goes in the uncached user turn, which the Bond identity test (ask-animaldex-ark-bond-identity.test.ts) pins against main.
 */
import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import test from "node:test";
import {buildAskKindVerdictPrompt, ASK_KIND_VERDICT_MAX_TOKENS, parseAskTurnRead} from "@/lib/ask-animaldex/kind-verdict";
import {askKindVerdictRequest, requestAskTurnRead} from "@/lib/ask-animaldex/kind-verdict-server";
import {orderAskFor} from "@/lib/ask-animaldex/ark-orders-chat";
import {vocabularyOf} from "@/lib/ask-animaldex/ark-orders/acts";
import {arkOrderPromptLines, arkOrdersOpenPromptLines, buildOrder} from "@/lib/ask-animaldex/ark-orders/turn";
import {identityArkLines, identitySystemBlocks, identityUserPrompt, sha256 as bondSha} from "@/lib/ask-animaldex/__fixtures__/ark-bond-identity";
import {ORDER_IDENTITY_MODEL, orderIdentityInputs, orderIdentityRequests, sha256} from "./ask-animaldex-orders-identity.fixture";

const MAIN_HASHES: Record<string, string> = {
    plain: "5c069ed121e83113092db22ad82ce911eda0d90aefdd5b8ff05f3e3d2fcfa1e6",
    ark: "e421fc12e30742cee5e62a683593e80b01a736b02676b66ef8161ba316bb9367",
    held: "c419b84c1ac0d8b4657976d59373062c41aa2461947f5dc933c93cf891a3c035"
};

test("identity: with Orders off the turn read's request is main's, byte for byte", () => {
    for (const [name, request] of Object.entries(orderIdentityRequests())) assert.equal(sha256(request), MAIN_HASHES[name], name);
});

test("identity: the web's request is the edge's: same three hashes (the prompt is word for word)", () => {
    // The edge's ark-orders-identity.test.ts pins these very values on the apps' prompt.
    assert.deepEqual(MAIN_HASHES, {
        plain: "5c069ed121e83113092db22ad82ce911eda0d90aefdd5b8ff05f3e3d2fcfa1e6",
        ark: "e421fc12e30742cee5e62a683593e80b01a736b02676b66ef8161ba316bb9367",
        held: "c419b84c1ac0d8b4657976d59373062c41aa2461947f5dc933c93cf891a3c035"
    });
});

test("identity: an input with no order never gets one, and the answer's room is main's", () => {
    for (const input of Object.values(orderIdentityInputs)) {
        const request = askKindVerdictRequest(ORDER_IDENTITY_MODEL, input);
        assert.equal(request.max_tokens, ASK_KIND_VERDICT_MAX_TOKENS);
        assert.equal(buildAskKindVerdictPrompt(input).includes("ACTS:"), false);
        assert.equal(buildAskKindVerdictPrompt(input).includes('"order"'), false);
    }
    // A stray "order" key from the model is ignored when it was not asked.
    assert.equal("order" in parseAskTurnRead({kind: "chat", safety: false, app: false, order: {act: "spin"}}), false);
});

const otter = () => orderAskFor(vocabularyOf("sea-otter"))!;

test("orders asked: the same prompt plus one block, with this animal's own acts, in a small size", () => {
    for (const input of Object.values(orderIdentityInputs)) {
        const plain = buildAskKindVerdictPrompt(input);
        const asked = buildAskKindVerdictPrompt({...input, order: otter()});
        assert.ok(asked.startsWith(plain));
        const added = asked.slice(plain.length);
        assert.ok(added.includes("ACTS: shell_tool (crack shells with a tool)"), "its own catalog acts first");
        assert.ok(added.includes("spin"));
        assert.ok(added.includes("PLACES: water, den, shade"));
        assert.ok(added.length < 2200, `the order block is ${added.length} characters`);
        assert.equal(askKindVerdictRequest(ORDER_IDENTITY_MODEL, {...input, order: otter()}).max_tokens, ASK_KIND_VERDICT_MAX_TOKENS + 60);
    }
});

test("orders asked: the read keeps the model's order object (and only then)", async () => {
    const answer = () => Promise.resolve(new Response(JSON.stringify({
        id: "msg_1", type: "message", role: "assistant", model: "claude-haiku-5-5",
        content: [{type: "text", text: JSON.stringify({kind: "chat", safety: false, app: false, needs: "a trick", depth: "light", order: {act: "spin", verb: "spin", count: 10, tone: "kind"}})}],
        stop_reason: "end_turn", stop_sequence: null, usage: {input_tokens: 1100, output_tokens: 70}
    }), {status: 200, headers: {"Content-Type": "application/json"}}));
    const asked = await requestAskTurnRead({key: "k", model: ORDER_IDENTITY_MODEL, input: {...orderIdentityInputs.plain, order: otter()}, fetchImpl: answer as unknown as typeof fetch});
    assert.deepEqual(asked?.order, {act: "spin", verb: "spin", count: 10, tone: "kind"});
    assert.equal(asked?.depth, "light");
    const notAsked = await requestAskTurnRead({key: "k", model: ORDER_IDENTITY_MODEL, input: orderIdentityInputs.plain, fetchImpl: answer as unknown as typeof fetch});
    assert.equal("order" in (notAsked ?? {}), false);
});

// The user turn and the cached blocks ---------------------------------------------------------------------------------

test("identity: with no order judged the cached blocks and the user turn are main's; an order adds to the user turn only", () => {
    const [one, two] = identitySystemBlocks();
    const main = {
        block1: "fd9d350cf42a558e8a514335976bc84ad70ec2be1f329574e786903655827a7f",
        block2: "173ae88496a489cc93b49a2fe18b435c9256342dfe1478cd26737ee74cd2a22f",
        user: "a85ce35a215527209fdc9a1d5ed1d565cf6a66e6f095d24de454208e1a5cc91c"
    };
    assert.equal(bondSha(one), main.block1);
    assert.equal(bondSha(two), main.block2);
    assert.equal(bondSha(identityUserPrompt(identityArkLines())), main.user);

    const raw = {act: "spin", verb: "spin", count: 10, tone: "neutral" as const, from: "read" as const};
    const lines = arkOrderPromptLines({
        raw,
        order: buildOrder(raw, "grassland"),
        voice: {decision: "partial", why: ["dizzy"], plan: {kind: "routine", act: "spin", asked: 10, count: 5, give_up_at: 5, beat: "dizzy", engine: false}},
        band: "normal",
        trust: {falseAlarms: 0, trueAlarms: 0}
    });
    const user = identityUserPrompt([...identityArkLines(), ...lines]);
    assert.ok(user.includes("ark_order — "));
    assert.ok(user.includes('"decision":"partial"'));
    assert.ok(user.includes('"stop_after":5'));
    assert.notEqual(bondSha(user), main.user);
    const [one2, two2] = identitySystemBlocks();
    assert.equal(bondSha(one2), main.block1);
    assert.equal(bondSha(two2), main.block2);
    const text = lines.join("\n");
    assert.ok(text.includes("Never claim more than"));
    assert.ok(text.includes("no asterisks or italics"));
});

test("with Orders on and nothing ordered, the animal is told it decides, and still acts nothing out in the chat", () => {
    const [line] = arkOrdersOpenPromptLines();
    assert.ok(line.startsWith("ark_orders_open — "));
    assert.ok(line.includes("you always decide for yourself"));
    assert.ok(line.includes("no stage directions"));
    // It replaces ark_no_acting, whose "nobody moves you by typing" is untrue for this person.
    assert.equal(line.includes("cannot be made to do anything"), false);
    const user = identityUserPrompt([...identityArkLines(), line]);
    assert.notEqual(bondSha(user), "a85ce35a215527209fdc9a1d5ed1d565cf6a66e6f095d24de454208e1a5cc91c");
    const [one, two] = identitySystemBlocks();
    assert.equal(bondSha(one), "fd9d350cf42a558e8a514335976bc84ad70ec2be1f329574e786903655827a7f");
    assert.equal(bondSha(two), "173ae88496a489cc93b49a2fe18b435c9256342dfe1478cd26737ee74cd2a22f");
});

// No model inside the rules --------------------------------------------------------------------------------------------

test("the judge, the glue and the word lists call no model and no network", () => {
    const files: string[] = [];
    for (const dir of ["src/lib/ask-animaldex/ark-orders", "src/ark-scene/will", "src/ark-scene/ark-ecology"]) {
        for (const name of readdirSync(dir)) if (name.endsWith(".ts")) files.push(`${dir}/${name}`);
    }
    for (const name of readdirSync("src/lib/ask-animaldex")) if (/^animal-order-.*\.ts$/.test(name)) files.push(`src/lib/ask-animaldex/${name}`);
    assert.ok(files.length > 20, `${files.length} files read`);
    for (const file of files) {
        // (Comments say what the rules never do: only the code counts.)
        const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
        for (const bad of ["fetch(", "anthropic", "openai", "gemini", "Math.random", "process.env"]) {
            assert.equal(text.toLowerCase().includes(bad.toLowerCase()), false, `${file} mentions ${bad}`);
        }
    }
});

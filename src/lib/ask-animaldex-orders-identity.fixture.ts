/**
 * Orders (lane orders-chat, web twin, 2026-12-18): the fixture behind the byte-identity tests. With the switch `ark_orders`
 * off for an account the web turn read's request is the one it was before Orders, byte for byte. The hashes in
 * ask-animaldex-orders-identity.test.ts were taken from this fixture on origin/main 4ec3b48aa, BEFORE any Orders code
 * existed. Public builders only; the same three inputs as the edge's ark-orders-identity.fixture.ts.
 */

import {createHash} from "node:crypto";
import {askKindVerdictRequest} from "@/lib/ask-animaldex/kind-verdict-server";
import type {AskKindVerdictInput} from "@/lib/ask-animaldex/kind-verdict";

export const ORDER_IDENTITY_MODEL = "claude-haiku-5-5";

const base: AskKindVerdictInput = {
    animalName: "Sea Otter",
    scientificName: "Enhydra lutris",
    powerName: "Tool Use",
    coreLesson: "Keep one good stone and use it for everything.",
    principleExpression: "Stone on the chest",
    shortMotto: "Bring your own tool.",
    biologicalBasis: "Sea otters carry a favourite stone and crack shellfish on it.",
    applicationExample: "A cook who sharpens one knife.",
    adviceStyle: "Practical, playful, hands first.",
    stance: "floats on its back and works with what it carries",
    firstQuestion: "What are you already carrying that you have not used?",
    message: "What did you do on the Ark today?"
};

/** Three real shapes of the turn read: plain, with the Ark question, with held stances and an earlier conversation. */
export const orderIdentityInputs: Record<string, AskKindVerdictInput> = {
    plain: base,
    ark: {...base, askArk: true},
    held: {
        ...base,
        message: "My manager offered me a promotion over my two closest friends. Should I take it?",
        held: [{id: "s1", problem: "Promotion over close friends at work", power_says: "Keep your own hours.", verdict: "Decline it.", angle: "Their clock."}],
        history: [{role: "user", content: "hi"}, {role: "assistant", content: "Hello."}],
        heard: ["floats on its back"]
    }
};

export function orderIdentityRequests(): Record<string, string> {
    return Object.fromEntries(Object.entries(orderIdentityInputs).map(([name, input]) => [name, JSON.stringify(askKindVerdictRequest(ORDER_IDENTITY_MODEL, input))]));
}

export function sha256(text: string): string {
    return createHash("sha256").update(text).digest("hex");
}

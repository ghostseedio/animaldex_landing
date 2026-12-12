/**
 * Animal Bond (bond-chat lane): the fixture behind the web's byte-identity tests (the edge's
 * `_shared/ark-bond-identity.fixture.ts`, on the web's own builders). The hashes in
 * `ask-animaldex-ark-bond-identity.test.ts` were taken from this fixture on landing origin/main bba3d4ca6 BEFORE any
 * Bond code existed, so "every Bond switch off" is proven byte-identical to main.
 */

import {createHash} from "node:crypto";
import {buildAskUserPrompt} from "@/lib/ask-animaldex/grounding";
import {buildAskStreamingSystemBlocks} from "@/lib/ask-animaldex/prompt";
import {arkSelfPromptLines, parseArkSelfFacts} from "@/lib/ask-animaldex/ark-chat-self";

export const IDENTITY_NOW = new Date("2026-12-13T12:00:00Z");

const species = {
    slug: "gray-wolf",
    name: "Gray Wolf",
    scientificName: "Canis lupus",
    category: null,
    summary: "A family hunter.",
    identification: [],
    habitat: null,
    nativeRange: null,
    diet: "Large prey.",
    predators: null,
    sleepPattern: null,
    lifespan: null,
    reproduction: null,
    sexDifference: null,
    interestingFacts: [],
    behaviorTraits: [],
    spottingTips: [],
    power: null,
    systemDynamics: null,
    relatedSpecies: [],
    relatedLocations: []
};

/** voyage_chat_self_facts_v1's documented shape, for a living wolf with a short record (the edge fixture's). */
export function identitySelfFactsRaw(): Record<string, unknown> {
    return {
        enabled: true,
        aboard: true,
        animal_id: "aaaaaaaa-0000-4000-8000-000000000001",
        species: "Gray Wolf",
        kind_species_profile_id: "bbbbbbbb-0000-4000-8000-000000000001",
        status: "alive",
        aboard_since: "2026-12-01T09:00:00Z",
        from_photo: "2026-11-30",
        hearts: 3,
        revives: 0,
        age: {ark_days: 30, stage: "adult"},
        activity: "crepuscular",
        place: {island: "wild", zone: "forest", region: "temperate", kept: false},
        state: {
            hunger: "fed",
            health: "well",
            young_recent: 0,
            eggs_waiting: 0,
            safety: "safe_for_now",
            hunters_here: [],
            hunter_kinds_here: 0,
            caught_here_lately: 0,
            hunting_has_started: false,
            thrive: "good"
        },
        family: {young: 0, living_young: 0},
        kind: {aboard: 4, near_me: 2},
        history: {
            entries: [
                {event_id: "501", at: "2026-12-13T06:00:00Z", what: "caught", prey: "Mule Deer"},
                {event_id: "400", at: "2026-12-12T10:00:00Z", what: "paired", with: "Gray Wolf", same_kind: true, count: 3, eggs: false},
                {event_id: "100", at: "2026-12-01T09:00:00Z", what: "came_aboard"}
            ],
            more: 0,
            not_recorded: ["moves", "fights"]
        }
    };
}

export function identitySystemBlocks(): string[] {
    return buildAskStreamingSystemBlocks({scope: "species", supportedVisuals: [], animalName: "Gray Wolf", mode: "chat"} as Parameters<typeof buildAskStreamingSystemBlocks>[0]);
}

/** The ark_self lines as ark-chat.ts builds them for an asked Ark turn (`extra` is what a caller adds to the turn). */
export function identityArkLines(extra: Record<string, unknown> = {}): string[] {
    const facts = parseArkSelfFacts(identitySelfFactsRaw());
    return arkSelfPromptLines(facts, {mode: "self", greeting: false, asked: true, quiet: false, now: IDENTITY_NOW, ...extra} as Parameters<typeof arkSelfPromptLines>[1]);
}

export function identityUserPrompt(companionLines: string[]): string {
    return buildAskUserPrompt({
        userQuestion: "What did you do on the Ark today?",
        packet: {
            scope: "species",
            species,
            candidateSpecies: [],
            pageContext: null,
            hasReaderPhoto: false,
            wildProfile: {summary: null},
            memory: [],
            companionLines: ["companion_loop — a fixed line standing in for the loop's own.", ...companionLines]
        } as Parameters<typeof buildAskUserPrompt>[0]["packet"],
        conversationHistory: [{role: "user", content: "hi"}, {role: "assistant", content: "Hello."}],
        recordInSystem: true,
        historyAsTurns: true,
        turnGuide: ["turn_guide — a fixed line."]
    });
}

export function sha256(text: string): string {
    return createHash("sha256").update(text).digest("hex");
}

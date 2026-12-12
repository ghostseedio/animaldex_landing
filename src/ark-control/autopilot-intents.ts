/**
 * Animal Bond live intents (CONTRACT "Live intents and autopilot"; lane bond-live): the physical-goal intents an animal
 * can be walked to on its own (an autopilot session) and that its owner's page acknowledges at once (the instant
 * reaction). Shared by ark-control (the room's autopilot, the wire's `goal`) and the scene (the acknowledgement, the
 * card's "Heading to water"). Pure.
 */

export const AUTOPILOT_INTENTS = ["rest", "hide", "go_to_water", "join_group", "build_nest"] as const;
export type AutopilotIntent = (typeof AUTOPILOT_INTENTS)[number];

export function isAutopilotIntent(value: unknown): value is AutopilotIntent {
    return typeof value === "string" && (AUTOPILOT_INTENTS as readonly string[]).includes(value);
}

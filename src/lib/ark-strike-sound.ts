/**
 * A CATCH heard (lane CALLS for PC-FEEL, coordinator 70, 12-05: "when a predator takes a prey, play the prey's distress
 * cry and the hunter's own call or a short strike sound"). Pure: which calls a catch gives; the scene plays them
 * (`ArkLiveliness.strikeSound`), the prey's from its own bank even though it is held from the catch on.
 *
 * - The prey: one call, its bank's shortest, sharpest and loudest (the aerial alarm's shape in `contextBout`), as the
 *   distress scream many caught vertebrates give (Högstedt 1983, Am. Nat. 121:562; Conover 1994, the distress calls of
 *   rodents, birds and frogs). Its own bank only (a kind with none, or held back, is silent: nothing synthesised).
 *   Invertebrates and fish: silent (no distress call; a caught cricket does not chirp).
 * - The strike: the synthesised snap the swats already make (`ark-footsteps.ts`, credited as synthesised), at the
 *   hunter's size.
 * - The hunter: its own growl or hiss as it takes the prey, only where its repertoire cites a warning call
 *   (`call-repertoire.json`: a crocodilian, a rabbit's kin); raptors, herons and owls strike silently.
 */
import type {ArkContextCall} from "@/lib/ark-call-context";

type Body = "b" | "t" | "m" | "r" | "a" | "f" | "i" | null;

export type StrikeSounds = {prey: ArkContextCall | null; hunter: ArkContextCall | null; snap: boolean};

/** The distress cry: the shortest call, at once, loud. */
export const DISTRESS_CALL: ArkContextCall = {type: "alarm", urgency: 1, aerial: true};
/** The hunter's growl or hiss: one longer call, low. */
export const STRIKE_GROWL: ArkContextCall = {type: "warning", urgency: 0.3};

export function strikeSounds(prey: {body: Body}, hunter: {body: Body; warning: boolean}): StrikeSounds {
    const preyCries = prey.body !== "i" && prey.body !== "f";
    const hunterGrowls = hunter.warning && (hunter.body === "m" || hunter.body === "r");
    return {prey: preyCries ? DISTRESS_CALL : null, hunter: hunterGrowls ? STRIKE_GROWL : null, snap: true};
}

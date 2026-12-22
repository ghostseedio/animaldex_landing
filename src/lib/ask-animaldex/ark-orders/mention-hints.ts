// Web twin of AnimalDex supabase/functions/_shared/ark-orders/mention-hints.ts (verbatim; the imports are the web's will engine). Keep the two in step.
// @mention hints (lane SERVER-MENTIONS, 2026-12-18; CONTRACT-MENTIONS.md "Amendments"): the 3-6 example orders the app shows under the chat
// box after "@Mention", for ONE pair (the asker's animal, the animal it mentions). From the two kinds' own data (ark-will species rows: who
// eats whom, sociality, play) and the Orders vocabulary, never a fixed list for everyone (owner 11-30, no hardcoded control buttons):
//
//   the asker eats the other's kind      chase, hunt, follow                 (a predator and its prey)
//   the other eats the asker's kind      run away from, warn the others about, keep an eye on
//   neither                              make friends with (or "go say hello to" while befriend is off), play with (a kind whose
//                                        grown ones play), follow, warn about danger (when the other is something's prey), go up to
//   the same kind                        as neither (its own kind first)
//
// Each hint is an act id and a server_strings key `mention.hint.<act>` ("make friends with {1}", {1} = the @tag), so every language reads
// the same order; what the parse makes of the words is the turn read's (the hint is only a suggestion the person can edit). A pair that
// could never meet (another realm, another region, the other pole) gets no hints and a reason instead. Pure.

import { eatsMe, meets } from "@/ark-scene/will/judge";
import { speciesRow } from "@/ark-scene/will/species";
import type { SpeciesRow, Zone } from "@/ark-scene/will/types";

export type MentionHintAct =
  | "befriend"
  | "hello"
  | "play"
  | "follow"
  | "approach"
  | "chase"
  | "hunt"
  | "flee"
  | "warn"
  | "warn_about"
  | "watch";

/** The order act each hint's words are meant to read as (ark-will act ids; the scene / engine side of CONTRACT-MENTIONS). */
export const HINT_ORDER_ACT: Readonly<Record<MentionHintAct, string>> = {
  befriend: "befriend",
  hello: "approach",
  play: "play",
  follow: "follow",
  approach: "approach",
  chase: "hunt",
  hunt: "hunt",
  flee: "flee",
  warn: "warn_group",
  warn_about: "warn_group",
  watch: "look_out",
};

export const HINTS_LEAST = 3;
export const HINTS_MOST = 6;

export type MentionHints = { acts: MentionHintAct[]; why: null } | { acts: []; why: "no_contact" | "far" | "unknown_kind" };

/** The hints for a pair of kinds (will slugs). `befriend`: the chat offers the act (ark-orders/befriend.ts). */
export function mentionHints(
  actorSlug: string | null | undefined,
  targetSlug: string | null | undefined,
  options: { befriend: boolean; zone?: Zone | null },
): MentionHints {
  const me = actorSlug ? speciesRow(actorSlug) : null;
  const it = targetSlug ? speciesRow(targetSlug) : null;
  if (!me || !it) return { acts: [], why: "unknown_kind" };
  const m = meets(me, it, options.zone ?? me.zone);
  if (m === "realm") return { acts: [], why: "no_contact" };
  if (m === "far") return { acts: [], why: "far" };
  return { acts: pairActs(me, it, options.befriend), why: null };
}

function pairActs(me: SpeciesRow, it: SpeciesRow, befriend: boolean): MentionHintAct[] {
  const same = me.slug === it.slug;
  const iEatIt = !same && eatsMe(me, it);
  const itEatsMe = !same && eatsMe(it, me);
  const out: MentionHintAct[] = [];
  const add = (...acts: MentionHintAct[]) => {
    for (const a of acts) if (!out.includes(a) && out.length < HINTS_MOST) out.push(a);
  };
  if (itEatsMe) {
    // Prey and its predator (both ways at once, two hunters that eat each other's young: the danger first).
    add("flee", "warn_about", "watch");
    if (iEatIt) add("chase");
    return out;
  }
  if (iEatIt) {
    add("chase", "hunt", "follow", "watch");
    return out;
  }
  // Neither eats the other: a hello, play where its grown ones play, following, a warning to a kind that something hunts.
  add(befriend ? "befriend" : "hello");
  if (me.play === "a") add("play");
  add("follow");
  if (it.foodOf.length > 0) add("warn");
  add("approach");
  if (out.length < HINTS_LEAST) add("watch");
  return out;
}

/** English words (server_strings `mention.*` holds every language; supabase/i18n/mentions/en.json is the source, pinned by a test). */
export const MENTION_TEXT_EN: Readonly<Record<string, string>> = {
  "mention.title": "Try asking",
  "mention.hint.befriend": "make friends with {1}",
  "mention.hint.hello": "go say hello to {1}",
  "mention.hint.play": "play with {1}",
  "mention.hint.follow": "follow {1}",
  "mention.hint.approach": "go up to {1}",
  "mention.hint.chase": "chase {1}",
  "mention.hint.hunt": "hunt {1}",
  "mention.hint.flee": "run away from {1}",
  "mention.hint.warn": "warn {1} about danger",
  "mention.hint.warn_about": "warn the others about {1}",
  "mention.hint.watch": "keep an eye on {1}",
  "mention.why.not_aboard": "{1} isn't on the Ark.",
  "mention.why.gone": "{1} is no longer on the Ark.",
  "mention.why.resting": "{1} is resting and being cared for.",
  "mention.why.other_island": "{1} lives on the other island.",
  "mention.why.kept": "A fence is between them and {1}.",
  "mention.why.far": "{1} lives too far away to meet.",
  "mention.why.no_contact": "These two could never meet.",
  "mention.why.self": "That's the same animal.",
  "mention.why.unknown": "{1} can't be found on the Ark.",
};

/** {k} -> args[k-1], one pass (server_t's rule). */
export function fillMentionText(template: string, ...args: string[]): string {
  return template.replace(/\{(\d{1,2})\}/g, (whole, n: string) => args[Number(n) - 1] ?? whole);
}

/** The display token for a name ("King the Lion" -> "@KingTheLion"), when the app sent none. Letters and digits of any script. */
export function tokenFor(name: string | null | undefined): string | null {
  const words = (name ?? "").normalize("NFKC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const camel = words.map((w) => w.charAt(0).toLocaleUpperCase() + w.slice(1)).join("").slice(0, 40);
  return camel ? `@${camel}` : null;
}

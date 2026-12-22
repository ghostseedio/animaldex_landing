// Web twin of AnimalDex supabase/functions/_shared/ark-orders/mention-choices.ts (verbatim: only the imports are the web's). The wire shape `done.mention_choices` is in src/lib/ark-mention-choices.ts. Keep the two in step.
// A bare @mention (lane SHOWCASE, owner 2026-12-19, his crab chat: he sent only "@GreatEgret" and got a story line and the generic
// chips). When the message is nothing but mentions, the animal gives its own one-line take on that animal (what it is to it, how far
// it is), then asks what they want it to do about it; the choices come as chips under its reply:
//
//   "Tell me about it" (first, always: no order; the animal describes it from its own point of view)
//   then the pair's real orders: mention-hints.ts (who eats whom, play, befriend), the same acts and words as the mention-suggestions
//   function, filtered by the measured reach (lane ORDER-DISTANCE): too far, the acts that need reaching it are not offered
//
// A tap sends the chip's words with the mention (the normal order path: judge, reach, order card). "Bare" is structural (the text
// with the tokens taken out has no letter or digit left), never a word list. The distance is the chat's own measure on the Ark's
// atlas (ark-orders/reach.ts): `about` metres and minutes, rounded, absent when not measured. Pure.

import { eatsMe } from "@/ark-scene/will/judge";
import { speciesRow } from "@/ark-scene/will/species";
import type { Zone } from "@/ark-scene/will/types";
import type { MentionRead, MentionTarget } from "@/lib/ask-animaldex/ark-orders/mentions";
import { fillMentionText, HINT_ORDER_ACT, type MentionHintAct, mentionHints, MENTION_TEXT_EN } from "@/lib/ask-animaldex/ark-orders/mention-hints";
import type { MentionReach } from "@/lib/ask-animaldex/ark-orders/reach";


/** The message is only @mentions (and spaces or punctuation): the person named an animal and asked nothing yet. */
export function isBareMention(message: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) return false;
  let rest = message.normalize("NFKC");
  // Longest first, so "@Duck_4f2a" goes before "@Duck".
  for (const token of [...tokens].sort((a, b) => b.length - a.length)) {
    rest = rest.split(token.normalize("NFKC")).join(" ");
    const lower = token.normalize("NFKC").toLowerCase();
    rest = rest.replace(new RegExp(lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), " ");
  }
  return !/[\p{L}\p{N}]/u.test(rest);
}

/** The acts that need it to get to the other animal (hidden when it is measured too far). */
const NEEDS_REACH = new Set<MentionHintAct>(["befriend", "hello", "play", "follow", "approach", "chase", "hunt"]);

export type MentionRelation = "eats_me" | "i_eat_it" | "both_eat" | "same_kind" | "neither" | "unknown";

/** What the other animal is to this one, from the two kinds' own rows (ark-will): food, danger, its own kind or neither. */
export function mentionRelation(actorSlug: string | null | undefined, targetSlug: string | null | undefined): MentionRelation {
  const me = actorSlug ? speciesRow(actorSlug) : null;
  const it = targetSlug ? speciesRow(targetSlug) : null;
  if (!me || !it) return "unknown";
  if (me.slug === it.slug) return "same_kind";
  const iEat = eatsMe(me, it);
  const itEats = eatsMe(it, me);
  return iEat && itEats ? "both_eat" : itEats ? "eats_me" : iEat ? "i_eat_it" : "neither";
}

/** Metres, as people say them: 10 m steps under 1 km, else 100 m. */
export function roundMetres(m: number): number {
  if (!Number.isFinite(m) || m <= 0) return 0;
  return m < 1000 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 100) * 100;
}

export type MentionChoice =
  | { kind: "tell" }
  | { kind: "order"; act: MentionHintAct; order_act: string; text: string };

/** `done.mention_choices`: the chips under the reply to a bare mention. */
export type MentionChoices = {
  token: string;
  capture_id: string;
  name: string | null;
  /** The chat's measure (absent: not measured): about how far, how long its walk takes (real seconds), within its reach now. */
  reach?: { distance_m: number; walk_s: number | null; ok: boolean };
  choices: MentionChoice[];
};

/**
 * The choices for a bare mention of `target` (the first one the message names), or null when there is nothing to choose (no target).
 * `texts`: the person's words for `mention.hint.<act>` (server_texts; English for anything missing).
 */
export function mentionChoices(input: {
  read: MentionRead;
  target: MentionTarget;
  befriend: boolean;
  reach: MentionReach | null;
  texts?: Readonly<Record<string, string>>;
}): MentionChoices {
  const { read, target } = input;
  const out: MentionChoice[] = [{ kind: "tell" }];
  if (target.state === "here") {
    const hints = mentionHints(read.actor.slug, target.slug, { befriend: input.befriend, zone: (read.actor.zone as Zone | null) ?? null });
    for (const act of hints.acts) {
      if (input.reach && !input.reach.ok && NEEDS_REACH.has(act)) continue;
      const key = `mention.hint.${act}`;
      const template = input.texts?.[key] ?? MENTION_TEXT_EN[key];
      if (!template) continue;
      out.push({ kind: "order", act, order_act: HINT_ORDER_ACT[act], text: fillMentionText(template, target.token) });
      if (out.length >= 5) break;
    }
  }
  const reach = input.reach && input.reach.distance_m > 0
    ? {
      distance_m: roundMetres(input.reach.distance_m),
      walk_s: input.reach.walk_s >= 0 ? Math.round(input.reach.walk_s) : null,
      ok: input.reach.ok,
    }
    : null;
  return {
    token: target.token,
    capture_id: target.captureId,
    name: target.name ?? target.kindName,
    ...(reach ? { reach } : {}),
    choices: out,
  };
}

const RELATION_SAYS: Readonly<Record<MentionRelation, string>> = {
  eats_me: "its kind eats your kind: it is a danger to you",
  i_eat_it: "your kind eats its kind: it could be food for you",
  both_eat: "each of your kinds can eat the other's (mostly the young): you are wary of each other",
  same_kind: "it is one of your own kind",
  neither: "neither of you eats the other: a neighbour",
  unknown: "you know it only as another animal on the Ark",
};

/**
 * The animal's lines for a bare mention: its own take on that animal in a line, where it is and how far, then what should it do
 * about it, naming two or three of the choices in its own words (the chips carry them; it never lists them all).
 */
export function mentionChoiceLines(input: { target: MentionTarget; relation: MentionRelation; choices: MentionChoices }): string[] {
  const { target, relation, choices } = input;
  const orders = choices.choices.flatMap((c) => (c.kind === "order" ? [c.text] : []));
  const where = choices.reach
    ? {
      about_metres: choices.reach.distance_m,
      ...(choices.reach.walk_s !== null && choices.reach.walk_s > 0 ? { about_minutes_to_get_there: Math.max(1, Math.round(choices.reach.walk_s / 60)) } : {}),
      within_your_reach_now: choices.reach.ok,
    }
    : null;
  const data = {
    who: { name: target.name ?? undefined, kind: target.kindName ?? undefined, theirs: target.own },
    what_it_is_to_you: RELATION_SAYS[relation],
    on_the_ark_near_you: target.state === "here",
    ...(where ? { how_far: where } : {}),
    choices_under_your_reply: ["tell them about it, from your point of view", ...orders],
  };
  return [
    `ark_mention_only — they sent only another animal's tag, with no question or order yet. As data: ${JSON.stringify(data)}.`,
    "Answer in two short lines: first your own take on it in a few words, as your kind sees it (what it is to you" +
      (where ? ", and where it is: about how far and, if within your reach, about how long it would take you to get there; too far, say so" : "") +
      "); then ask what they want you to do about it, naming two or three of the choices in your own words, the way a friend asks " +
      "(\"Want me to hide from it, keep still, or tell you more about it?\"). The choices show as buttons under your reply: never list them all, " +
      "never promise to do one before they choose, never act it out. Numbers only as given here, said as \"about\". Call it by its name as given; never a person, a username or an id.",
  ];
}

/** The person's words for the pair's hint acts (server_texts in their app language; English for anything missing or on error). */
export async function mentionHintTexts(
  admin: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> },
  userId: string,
  acts: readonly MentionHintAct[],
): Promise<Record<string, string>> {
  const keys = acts.map((a) => `mention.hint.${a}`);
  const out: Record<string, string> = {};
  for (const k of keys) if (MENTION_TEXT_EN[k]) out[k] = MENTION_TEXT_EN[k];
  if (keys.length === 0) return out;
  try {
    const { data, error } = await admin.rpc("server_texts", { p_user: userId, p_keys: keys });
    const texts = !error && data && typeof data === "object" ? (data as { texts?: unknown }).texts : null;
    if (texts && typeof texts === "object") {
      for (const k of keys) {
        const t = (texts as Record<string, unknown>)[k];
        if (typeof t === "string" && t.includes("{1}")) out[k] = t;
      }
    }
  } catch {
    // English
  }
  return out;
}

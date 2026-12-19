// Web twin of AnimalDex supabase/functions/_shared/ark-around-prompt.ts (verbatim, AROUND-ME 2026-12-19; the stream route declares `around` from the request's supported_visuals). Keep the two in step.
// "Around me" and "My day" in the chat (lane AROUND-ME, owner 2026-12-19: "might be good to see visually like a diagram or something of
// nearby animals, e.g. prey, predators, potential mates" and "a visual of their plan today"). The reply decides, with no extra model call:
// on a turn where it may, the animal is told it can put one block in its reply, and the app draws it from the Ark's own read
// (ark-around-me: the real animals near its home and what each is to it; its usual hours, today's events and its orders). The block names
// nothing but which drawing: every fact in it comes from the app's read, never from the words, so nothing in it can be made up.
//
//   ```animaldex-around
//   {"show":"around"}        or {"show":"day"}
//   ```
//
// Offered only to a build that draws it (`around` in supported_visuals), in the owner's own card chat while its animal is on the Ark, never
// on a call (nothing to see there) or a quiet turn. An older build never says `around`, so it is never offered one.

export const ARK_AROUND_VISUAL = "around";
export const ARK_AROUND_FENCE = "animaldex-around";

export function arkAroundOffered(turn: {
  supportedVisuals: readonly string[];
  ownerCardChat: boolean;
  aboard: boolean;
  call: boolean;
  quiet: boolean;
  streaming: boolean;
}): boolean {
  return turn.supportedVisuals.includes(ARK_AROUND_VISUAL) && turn.ownerCardChat && turn.aboard && !turn.call && !turn.quiet && turn.streaming;
}

export function arkAroundLines(): string[] {
  const block = (show: "around" | "day") => ["```" + ARK_AROUND_FENCE, JSON.stringify({ show }), "```"];
  return [
    "ark_around — the app can draw two live pictures from the Ark's own record (real, never made up): who is around you right now (the real animals living near you on the Ark, each with what it is to you: a hunter of yours, your food, a possible mate, family, a friend or a rival, and how far), and your day (when you usually sleep and wake, when you are due to hunt, what you did today and the orders you were given).",
    "- If they ask who is around you, what is near you, about your neighbours, or about hunters, food, friends or mates near you, in any words or language: put this block on its own lines, after your words:",
    ...block("around"),
    "- If they ask about your day, what you are doing today, your plans or your routine: put this block instead:",
    ...block("day"),
    "- The picture says who and how far: never name, count or place animals yourself, and never promise what it will show. A short line in your own voice before it is enough (e.g. \"Here's who lives around me right now.\"). At most one such block a reply, and only when they asked.",
  ];
}

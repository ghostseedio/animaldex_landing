// Ark snaps (lane snap-srv, owner 2026-12-14): now and then the animal sends
// its owner a real still of itself on the Ark ("sorry, still half asleep,
// look"). The still is the shared Ark itself, shot by the Mac's headless
// shooter (AnimalDex-landing scripts/ark-snaps/shoot.mjs) at the animal's real
// spot and hour; its words (asleep, where, with its young, who is near) are the
// scene's own state at that moment (public.ark_snaps.state). No AI image.
//
// The web's copy of AnimalDex supabase/functions/_shared/ark-snap.ts, word for
// word (the chat: generate-applied-insight there, src/app/api/ask/stream here):
//   1. ark_snap_offer_v1(user, capture): in the owner's own card thread, when
//      the switch ark_snaps is on or they are on ark_talk_testers, and the
//      card's Ark animal has a still at most 3 h old. Asked only of a client
//      that lists "snap" in its supported visuals (3.5 apps, the web).
//   2. arkSnapPromptLines: the live lines, in the user turn after the two
//      cached system blocks (and after the cached history), so the 1-hour cache
//      and the history cache keep hitting. The model decides whether a snap
//      fits (rare, once a conversation); nothing is hard-coded.
//   3. arkSnapFilteredSource: the stream filter. An `animaldex-snap` fence is
//      passed only if its id is the one offered this turn, once; any other
//      (a made-up id, an old one, a second one, or none offered) is taken out
//      before the client sees it. Old builds are never offered one, and the
//      filter strips any that slips through, so they never see the block.

export type ArkSnapAdmin = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type ArkSnapState = {
  activity: string;
  placeWords: string | null;
  near: string[];
  hour: number | null;
  withYoung: number;
  keptIn: string | null;
  dark: boolean;
};

export type ArkSnapOffer = {
  id: string;
  takenAt: string;
  minutes: number;
  state: ArkSnapState;
};

/// The language of the fence, as the clients read it.
export const ARK_SNAP_FENCE = "animaldex-snap";
/// The client capability name (supported_visuals).
export const ARK_SNAP_VISUAL = "snap";
/// Older than this, a still is never offered (the SQL read holds it too).
export const ARK_SNAP_FRESH_MINUTES = 180;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value: unknown, max = 120): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/// The offer RPC's answer, or null when there is none or it is not the documented shape.
export function parseArkSnapOffer(data: unknown): ArkSnapOffer | null {
  const row = obj(data);
  const id = text(row.id, 40);
  const takenAt = text(row.taken_at, 40);
  const minutes = typeof row.minutes === "number" ? row.minutes : Number(row.minutes);
  if (!id || !UUID.test(id) || !takenAt || !Number.isFinite(minutes) || minutes < 0 || minutes > ARK_SNAP_FRESH_MINUTES) {
    return null;
  }
  const state = obj(row.state);
  const activity = text(state.activity, 24);
  if (!activity || !/^[a-z_]+$/.test(activity)) return null;
  const hour = typeof state.hour === "number" && Number.isFinite(state.hour) ? state.hour : null;
  const young = typeof state.with_young === "number" && state.with_young > 0 ? Math.min(Math.floor(state.with_young), 12) : 0;
  return {
    id: id.toLowerCase(),
    takenAt,
    minutes: Math.floor(minutes),
    state: {
      activity,
      placeWords: text(state.place_words, 160),
      near: (Array.isArray(state.near) ? state.near : []).flatMap((name) => text(name, 60) ? [text(name, 60)!] : []).slice(0, 3),
      hour,
      withYoung: young,
      keptIn: text(state.kept_in, 40),
      dark: state.dark === true,
    },
  };
}

/// The card's own Ark animal's fresh still, or null (gate off, no fresh still,
/// not their card, or any failure: then nothing is offered).
export async function loadArkSnapOffer(
  admin: ArkSnapAdmin,
  params: { userId: string; captureId: string },
): Promise<ArkSnapOffer | null> {
  try {
    const { data, error } = await admin.rpc("ark_snap_offer_v1", {
      p_user: params.userId,
      p_capture: params.captureId,
      p_fresh_minutes: ARK_SNAP_FRESH_MINUTES,
    });
    if (error) {
      console.warn("ark_snap_offer_v1 failed", error.message);
      return null;
    }
    return parseArkSnapOffer(data);
  } catch (error) {
    console.warn("ark snap offer unavailable", error instanceof Error ? error.message : String(error));
    return null;
  }
}

/// Whether the animal already sent a snap in this conversation (at most one).
export function arkSnapSentInConversation(history: Array<{ role: string; content: unknown }> | null | undefined): boolean {
  return (history ?? []).some((turn) => turn.role === "assistant" && String(turn.content ?? "").includes(ARK_SNAP_FENCE));
}

/// Roughly when, as a fact for the prompt.
export function arkSnapAgo(minutes: number): string {
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 30) / 2;
  return hours === 1 ? "about an hour ago" : `about ${hours} hours ago`;
}

function ark_time(hour: number | null): string | null {
  if (hour == null) return null;
  if (hour >= 5 && hour < 8) return "early_morning";
  if (hour >= 8 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 20) return "evening";
  return "night";
}

/// The live lines for this turn (facts and principles, never words to say).
/// `sent`: a snap is already in this conversation; then only the state is
/// given. [] with no offer, so every other turn is unchanged.
export function arkSnapPromptLines(offer: ArkSnapOffer | null, turn: { greeting: boolean; sent: boolean }): string[] {
  if (!offer) return [];
  const shows = JSON.stringify({
    taken: arkSnapAgo(offer.minutes),
    you_were: offer.state.activity,
    ...(offer.state.placeWords ? { where: offer.state.placeWords } : {}),
    ...(offer.state.withYoung > 0 ? { your_young_in_it: offer.state.withYoung } : {}),
    ...(offer.state.near.length > 0 ? { near_you: offer.state.near } : {}),
    ...(ark_time(offer.state.hour) ? { ark_time: ark_time(offer.state.hour) } : {}),
    ...(offer.state.dark ? { dark: true } : {}),
  });
  if (turn.sent) {
    return [
      `ark_snap — how you were on the Ark ${arkSnapAgo(offer.minutes)}, from the Ark's own camera:\n${shows}\nYou already sent them a photo of yourself in this conversation: never send another, and do not bring it up again. This is only so what you say of your Ark life is true.`,
    ];
  }
  return [
    `ark_snap — the Ark's own camera took a real photo of you where you are on the Ark (never made up, never AI). What it shows, and nothing more:\n${shows}`,
    `You may send it to them in this reply, the way a friend sends a selfie, if it fits: say it in a few words of your own, in their language, then put this block on its own lines, exactly as written:`,
    "```" + ARK_SNAP_FENCE,
    JSON.stringify({ snap: offer.id }),
    "```",
    [
      "- It is rare: at most once in a whole conversation, and only when there is something worth seeing (you were asleep, somewhere",
      "  special, with your young, eating, near another animal) and it fits the moment.",
      turn.greeting
        ? "- A first hello of the day is the most natural moment for it (\"still half asleep, look\"), and this is one."
        : "- A first hello of the day is the most natural moment for it; most replies send none.",
      "- Never when they are sad, worried, in trouble, or asking for help with something real: then it waits.",
      "- What you say about the photo comes only from what it shows above: never add a place, an animal, a deed or a feeling it",
      "  does not show. It is from a little while ago: say so if it matters, never that it is live. The app shows how long ago.",
      "- Copy the block exactly as it is above: never change the id, never make one up, never send it twice. No other text in the",
      "  block. Never say 'here is a photo' or describe the block; your words and the picture say it.",
    ].join("\n"),
  ];
}

// ---------------------------------------------------------------------------
// The stream filter
// ---------------------------------------------------------------------------

const SNAP_OPENER = "```" + ARK_SNAP_FENCE;

function snapIdOf(payload: string): string | null {
  try {
    const parsed = JSON.parse(payload.trim());
    const id = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>).snap : null;
    return typeof id === "string" && UUID.test(id.trim()) ? id.trim().toLowerCase() : null;
  } catch {
    return null;
  }
}

/// The reply as it may be shown, for the text received so far: a snap fence
/// is kept only when it is closed and carries the offered id (the first such);
/// every other snap fence is removed. While a snap fence is still open, or the
/// last line could still become one ("```anim…"), that part is held back.
/// Text inside any other fence is passed as it is. Each answer for a longer
/// `raw` starts with the answer for a shorter one, so it can be streamed.
/// `final`: the reply is complete; an unclosed snap fence is dropped and a held
/// last line is let go.
export function filterArkSnapFences(raw: string, allowed: string | null, final: boolean): string {
  const lines = raw.split("\n");
  const out: string[] = [];
  let inOther = false;
  let kept = false;
  const want = allowed ? allowed.toLowerCase() : null;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const last = index === lines.length - 1;
    const trimmed = line.trim();
    if (inOther) {
      out.push(line);
      if (trimmed === "```" && (!last || final)) inOther = false;
      continue;
    }
    if (!final && last && trimmed.startsWith("`") && SNAP_OPENER.startsWith(trimmed)) {
      // Could still become a snap fence: hold it (the line break before it stays).
      out.push("");
      break;
    }
    if (trimmed.startsWith("```")) {
      const language = trimmed.slice(3).trim().toLowerCase();
      if (language === ARK_SNAP_FENCE && (!last || final)) {
        let close = -1;
        for (let j = index + 1; j < lines.length; j++) {
          const done = j < lines.length - 1 || final;
          if (lines[j].trim() === "```" && done) {
            close = j;
            break;
          }
        }
        if (close < 0) {
          if (final) break; // never closed: dropped
          out.push("");
          break; // still arriving: held
        }
        const id = snapIdOf(lines.slice(index + 1, close).join("\n"));
        if (!kept && want && id === want) {
          out.push(...lines.slice(index, close + 1).map((item) => item.trim()));
          kept = true;
        }
        index = close;
        continue;
      }
      if (language === ARK_SNAP_FENCE) {
        // The opener's own line is complete only once a line break follows it.
        out.push("");
        break;
      }
      inOther = true;
    }
    out.push(line);
  }
  return out.join("\n");
}

type DeltaSource = (emit: (delta: string) => void) => Promise<void>;

/// The model's stream with its snap fences checked (filterArkSnapFences):
/// `allowed` is the id offered this turn, or null (none offered: every snap
/// fence is taken out).
export function arkSnapFilteredSource(source: DeltaSource, allowed: string | null): DeltaSource {
  return async (emit) => {
    let raw = "";
    let sent = "";
    const push = (final: boolean) => {
      const shown = filterArkSnapFences(raw, allowed, final);
      if (shown.length > sent.length && shown.startsWith(sent)) {
        emit(shown.slice(sent.length));
        sent = shown;
      }
    };
    await source((delta) => {
      if (!delta) return;
      raw += delta;
      push(false);
    });
    push(true);
  };
}

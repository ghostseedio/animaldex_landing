// Ark snaps (lane snap-srv, owner 2026-12-14): the animal can send its owner a
// real still of itself on the Ark ("sorry, still half asleep, look"), and
// "can you show me?" always works. The still is the shared Ark itself, shot on
// demand by the Mac's headless shooter (AnimalDex-landing
// scripts/ark-snaps/shoot.mjs --watch) at the animal's real spot and hour; its
// words (asleep, where, with its young, who is near) are the scene's own state
// at that moment (public.ark_snaps.state). No AI image.
//
// The web's copy of AnimalDex supabase/functions/_shared/ark-snap.ts, word for
// word (the chat: generate-applied-insight there, src/app/api/ask/stream here):
//   1. ark_snap_offer_v1(user, capture): in the owner's own card thread, when
//      the switch ark_snaps is on or they are on ark_talk_testers, and the
//      card's Ark animal is alive aboard: {on, snap} (its still if ≤ 3 h old).
//      Asked only of a client that lists "snap" in its supported visuals.
//   2. A fresh still is asked for at the chat's start (arkSnapAutoRequest: a
//      hello, or the first reply), when the newest is over 30 min old; the SQL
//      keeps it to one per animal per 30 min. Never waited on.
//   3. arkSnapPromptLines: the live lines, in the user turn after the two
//      cached system blocks (and after the cached history), so the 1-hour cache
//      and the history cache keep hitting. Each turn they hold the still (if
//      any) and a request id made for this turn: if they ask to see the animal
//      and no still is from the last 10 min, the model sends the request fence;
//      the server writes the request when that fence goes out
//      (arkSnapFilteredSource's onRequest). The model decides; nothing is
//      hard-coded and no word list reads their message.
//   4. arkSnapFilteredSource: the stream filter. One `animaldex-snap` fence a
//      reply, and only with an id offered this turn; any other (a made-up id,
//      an old one, a second one, none offered) is taken out before the client
//      sees it. Old builds are never offered one, and the filter strips any
//      that slips through, so they never see the block.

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

export type ArkSnap = {
  id: string;
  takenAt: string;
  minutes: number;
  state: ArkSnapState;
};

/// The chat's read: let in and aboard, with its newest still (≤ 3 h) if any.
export type ArkSnapOffer = { on: true; snap: ArkSnap | null };

/// The ids the stream lets through this turn.
export type ArkSnapAllowed = { snap: string | null; request: string | null };

/// The language of the fence, as the clients read it.
export const ARK_SNAP_FENCE = "animaldex-snap";
/// The client capability name (supported_visuals).
export const ARK_SNAP_VISUAL = "snap";
/// Older than this, a still is never offered (the SQL read holds it too).
export const ARK_SNAP_FRESH_MINUTES = 180;
/// Asked to see it, a still older than this is retaken.
export const ARK_SNAP_RETAKE_MINUTES = 10;
/// At a chat's start, a still older than this is retaken (the SQL holds it too).
export const ARK_SNAP_AUTO_MINUTES = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value: unknown, max = 120): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;
const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/// One still as the offer RPC gives it, or null when it is not the documented shape or too old.
export function parseArkSnap(data: unknown): ArkSnap | null {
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

/// The offer RPC's answer: null when not let in or not aboard.
export function parseArkSnapOffer(data: unknown): ArkSnapOffer | null {
  const row = obj(data);
  if (row.on !== true) return null;
  return { on: true, snap: row.snap ? parseArkSnap(row.snap) : null };
}

/// The card's own Ark animal's offer, or null (gate off, not aboard, not their
/// card, or any failure: then nothing is offered).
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

/// Asks the shooter for a still: `request` set for a "show me" fence that went
/// out (its id), unset at a chat's start. Never throws; nothing waits on it.
export async function requestArkSnap(
  admin: ArkSnapAdmin,
  params: { userId: string; captureId: string; request?: string | null; source: "chat" | "fence" },
): Promise<string | null> {
  try {
    const { data, error } = await admin.rpc("ark_snap_request_for_v1", {
      p_user: params.userId,
      p_capture: params.captureId,
      p_request: params.request ?? null,
      p_source: params.source,
    });
    if (error) {
      console.warn("ark_snap_request_for_v1 failed", error.message);
      return null;
    }
    return text(obj(data).status, 20);
  } catch (error) {
    console.warn("ark snap request unavailable", error instanceof Error ? error.message : String(error));
    return null;
  }
}

/// Whether a chat's start should ask for a fresh still: a hello, or the first
/// reply of a conversation (at most one earlier animal turn), when the newest
/// still is over 30 minutes old or there is none.
export function arkSnapAutoRequest(
  offer: ArkSnapOffer | null,
  turn: { greeting: boolean; history: Array<{ role: string }> | null | undefined },
): boolean {
  if (!offer?.on) return false;
  const animalTurns = (turn.history ?? []).filter((item) => item.role === "assistant").length;
  if (!turn.greeting && animalTurns > 1) return false;
  return !offer.snap || offer.snap.minutes > ARK_SNAP_AUTO_MINUTES;
}

/// Whether the animal already sent a photo of itself in this conversation.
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

function arkTime(hour: number | null): string | null {
  if (hour == null) return null;
  if (hour >= 5 && hour < 8) return "early_morning";
  if (hour >= 8 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 20) return "evening";
  return "night";
}

const block = (body: Record<string, string>) => ["```" + ARK_SNAP_FENCE, JSON.stringify(body), "```"];

/// The live lines for this turn (facts and principles, never words to say),
/// and the ids the stream may let through. `requestId`: made for this turn by
/// the server. `sent`: a photo is already in this conversation (then none is
/// volunteered again; asked, one still is). Nothing with no offer, so every
/// other turn is unchanged.
export function arkSnapPrompt(
  offer: ArkSnapOffer | null,
  turn: { greeting: boolean; sent: boolean; requestId: string },
): { lines: string[]; allowed: ArkSnapAllowed } {
  if (!offer?.on) return { lines: [], allowed: { snap: null, request: null } };
  const snap = offer.snap;
  const recent = snap != null && snap.minutes <= ARK_SNAP_RETAKE_MINUTES;
  const lines: string[] = [
    "ark_snap — the Ark's own camera can show them where you really are on the Ark: a real photo (never made up, never AI).",
  ];
  if (snap) {
    lines.push(
      `Your latest photo, taken ${arkSnapAgo(snap.minutes)}. What it shows, and nothing more:\n${
        JSON.stringify({
          you_were: snap.state.activity,
          ...(snap.state.placeWords ? { where: snap.state.placeWords } : {}),
          ...(snap.state.withYoung > 0 ? { your_young_in_it: snap.state.withYoung } : {}),
          ...(snap.state.near.length > 0 ? { near_you: snap.state.near } : {}),
          ...(arkTime(snap.state.hour) ? { ark_time: arkTime(snap.state.hour) } : {}),
          ...(snap.state.dark ? { dark: true } : {}),
        })
      }`,
      "To send it, put this block on its own lines, exactly as written:",
      ...block({ snap: snap.id }),
    );
  }
  if (!recent) {
    lines.push(
      `${snap ? "To" : "There is no recent photo of you. To"} take a new one right now (the app shows it in a few seconds), put this block on its own lines instead, exactly as written:`,
      ...block({ request: turn.requestId }),
    );
  }
  lines.push([
    "- If they ask to see you, where you are, what you look like now or for a photo, in any words or language: send one, always.",
    recent
      ? "  Send the latest photo above."
      : snap
      ? "  Take a new one (the request block): the latest is not from the last few minutes. Say you will take one now."
      : "  Take one (the request block), and say you will take one now.",
    turn.sent
      ? "- Otherwise: you already sent a photo in this conversation, so do not offer another unless they ask."
      : snap
      ? `- Otherwise it is rare: at most once in a whole conversation, only the latest photo, only when there is something worth seeing in it (you were asleep, somewhere special, with your young, eating, near another animal) and it fits the moment; a first hello of the day is the most natural time${
        turn.greeting ? ", and this is one" : ""
      }. Most replies send none, and never the request block unasked.`
      : "- Otherwise send nothing: never the request block unasked.",
    "- Never when they are sad, worried, in trouble, or asking for help with something real, unless they ask to see you.",
    "- Say it in a few words of your own, in their language, the way a friend sends a selfie. About the latest photo, say only what",
    "  it shows above: never add a place, an animal, a deed or a feeling it does not show; it is from a little while ago, so never",
    "  say it is live. About a new one you cannot know what it will show: say only that you will take it.",
    "- At most ONE block per reply. Copy it exactly as above: never change an id, never make one up. Never describe the block or say",
    "  'here is a photo' as a report; your words and the picture say it.",
  ].join("\n"));
  return {
    lines,
    allowed: { snap: snap ? snap.id : null, request: recent ? null : turn.requestId.toLowerCase() },
  };
}

// ---------------------------------------------------------------------------
// The stream filter
// ---------------------------------------------------------------------------

const SNAP_OPENER = "```" + ARK_SNAP_FENCE;

function fenceIdOf(payload: string): { kind: "snap" | "request"; id: string } | null {
  try {
    const parsed = obj(JSON.parse(payload.trim()));
    for (const kind of ["snap", "request"] as const) {
      const id = parsed[kind];
      if (typeof id === "string" && UUID.test(id.trim()) && Object.keys(parsed).length === 1) {
        return { kind, id: id.trim().toLowerCase() };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/// The reply as it may be shown, for the text received so far: one snap fence
/// (either form) is kept, the first that is closed and carries an id in
/// `allowed`; every other snap fence is removed. While a snap fence is still
/// open, or the last line could still become one ("```anim…"), that part is
/// held back. Text inside any other fence passes as it is. Each answer for a
/// longer `raw` starts with the answer for a shorter one, so it can be
/// streamed. `final`: the reply is complete; an unclosed snap fence is dropped
/// and a held last line is let go. `kept`: told which fence was kept.
export function filterArkSnapFences(
  raw: string,
  allowed: ArkSnapAllowed | null,
  final: boolean,
  kept?: (fence: { kind: "snap" | "request"; id: string }) => void,
): string {
  const lines = raw.split("\n");
  const out: string[] = [];
  let inOther = false;
  let done = false;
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
      if (language === ARK_SNAP_FENCE) {
        let close = -1;
        for (let j = index + 1; j < lines.length; j++) {
          if (lines[j].trim() === "```" && (j < lines.length - 1 || final)) {
            close = j;
            break;
          }
        }
        if (close < 0) {
          if (!final) out.push(""); // still arriving: held
          break; // final: never closed, dropped
        }
        const fence = fenceIdOf(lines.slice(index + 1, close).join("\n"));
        if (!done && fence && allowed && allowed[fence.kind] === fence.id) {
          out.push(...lines.slice(index, close + 1).map((item) => item.trim()));
          done = true;
          kept?.(fence);
        }
        index = close;
        continue;
      }
      inOther = true;
    }
    out.push(line);
  }
  return out.join("\n");
}

type DeltaSource = (emit: (delta: string) => void) => Promise<void>;

/// The model's stream with its snap fences checked (filterArkSnapFences).
/// `onRequest`: called once when the request fence goes out (the server then
/// writes the request, so the client's poll finds it).
export function arkSnapFilteredSource(
  source: DeltaSource,
  allowed: ArkSnapAllowed | null,
  onRequest?: (id: string) => void,
): DeltaSource {
  return async (emit) => {
    let raw = "";
    let sent = "";
    let told = false;
    const kept = (fence: { kind: "snap" | "request"; id: string }) => {
      if (fence.kind === "request" && !told) {
        told = true;
        onRequest?.(fence.id);
      }
    };
    const push = (final: boolean) => {
      const shown = filterArkSnapFences(raw, allowed, final, kept);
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

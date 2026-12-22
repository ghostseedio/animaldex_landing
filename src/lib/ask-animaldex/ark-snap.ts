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
//   4. A photo from its own eyes ("pov", any animal): a second request id each
//      turn, with what was in its sight at its latest still (the scene's own
//      facts: who and what was near, water, its eye height). The model decides
//      when it is worth showing; asked what it sees, it sends it.
//   5. A short film of it ("clip"): a third request id each turn; the model
//      picks a film when something is happening or they ask to see it move.
//   6. arkSnapFilteredSource: the stream filter. One `animaldex-snap` fence a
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
  /// How high its eyes were above the ground under it (m), when the scene said.
  heightM: number | null;
  /// What was in its sight when the still was taken (the scene's own facts, `sight` in the stored state).
  sight: Record<string, unknown> | null;
  /// False when the drawn pose does not read as its state (asleep by its day, drawn on its feet).
  poseReads: boolean;
  /// SNAP-ROBUST (owner 2026-12-19): what the picture shows when it is not a plain photo of the animal (the shooter's
  /// ladder; `sight.shown` in the stored state): burrow (it, down in its burrow, through the Ark's cutaway), den (the
  /// way into its burrow or den: it is inside), water (the surface over it), spot (its spot: it is there, hidden),
  /// portrait (a portrait of its kind: not where it is now). Null: a photo of it.
  shown: ArkSnapShown | null;
};

export type ArkSnapShown = "burrow" | "den" | "water" | "spot" | "portrait";
const SHOWN: readonly ArkSnapShown[] = ["burrow", "den", "water", "spot", "portrait"];

/// What a picture that is not a plain photo of it shows, as a fact for the prompt.
const SHOWN_FACT: Record<ArkSnapShown, string> = {
  burrow: "you, down in your burrow (the Ark's cutaway view)",
  den: "the way into your burrow or den: you are inside it, out of sight",
  water: "the water's surface where you are: you are under it, out of sight",
  spot: "your spot: you are there, hidden from view",
  portrait: "a portrait of your kind, not where you are now",
};

export type ArkSnap = {
  id: string;
  takenAt: string;
  minutes: number;
  state: ArkSnapState;
};

/// A recorded Ark event a clip can replay (private.ark_snap_events): its own or its kind's, ≤ 7 days old.
export type ArkSnapEvent = {
  id: string;
  kind: "meal" | "escaped" | "mated" | "birth";
  whose: "you" | "your_kind";
  hoursAgo: number;
  how: string | null;
  other: string | null;
};

/// LEVEL-PERKS (owner 2026-12-19; migration 20270241100000, app flag level_perks_media): the films and new photos its card's level
/// lets the animal send in the chat today, and how many are left. Absent with the flag off: no daily count, as before.
export type ArkSnapMedia = { level: number; filmsDay: number; photosDay: number; filmsLeft: number; photosLeft: number };

/// The chat's read: let in and aboard, with its newest still (≤ 3 h) if any, and the events a clip can replay.
export type ArkSnapOffer = { on: true; snap: ArkSnap | null; events?: ArkSnapEvent[]; media?: ArkSnapMedia };

/// The ids the stream lets through this turn: the still, a new still of it, a new photo from its eyes.
export type ArkSnapAllowed = {
  snap: string | null;
  request: string | null;
  pov?: string | null;
  clip?: string | null;
  /// The recorded events a clip may replay this turn (their ids).
  events?: string[];
};
export type ArkSnapFenceKind = "snap" | "request" | "pov" | "clip";
/// A fence the stream puts in when the model left it out (SHOWCASE: a hello always carries the photo): the ready still, or the request for a new one.
export type ArkSnapEnsure = { kind: "snap" | "request"; id: string };
/// What a request fence asks the shooter for.
export type ArkSnapRequestKind = "self" | "pov" | "clip";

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
/// A hello carries the photo of the animal unless the chat already sent one in the last 3 hours (lane SHOWCASE, owner 2026-12-18).
export const ARK_SNAP_SENT_MINUTES = 180;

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
      heightM: typeof state.height_m === "number" && Number.isFinite(state.height_m) ? Math.round(state.height_m * 10) / 10 : null,
      sight: sightOf(state.sight),
      poseReads: state.pose_reads !== false,
      shown: shownOf(state),
    },
  };
}

/// `sight.shown` (or a top-level `shown`), when it is one of the known kinds.
function shownOf(state: Record<string, unknown>): ArkSnapShown | null {
  const raw = obj(state.sight).shown ?? state.shown;
  return SHOWN.find((kind) => kind === raw) ?? null;
}

/// The sight facts as stored (bounded: a few named things, short words only).
/** FRIENDS-TOGETHER: the kind of a friend framed with it in the photo (`in_sight` relation "your friend, in the photo"), else null. */
function friendInPhoto(sight: Record<string, unknown> | null | undefined): string | null {
  const things = Array.isArray(sight?.in_sight) ? sight!.in_sight as Array<{ name?: unknown; relation?: unknown }> : [];
  const name = things.find((thing) => thing.relation === "your friend, in the photo")?.name;
  return typeof name === "string" && name ? name : null;
}

function sightOf(value: unknown): Record<string, unknown> | null {
  const row = obj(value);
  if (!Object.keys(row).length) return null;
  const things = (Array.isArray(row.in_sight) ? row.in_sight : []).slice(0, 5).flatMap((item) => {
    const thing = obj(item);
    const name = text(thing.name, 60);
    if (!name) return [];
    const distance = typeof thing.distance_m === "number" && Number.isFinite(thing.distance_m) ? Math.round(thing.distance_m) : null;
    const relation = text(thing.relation, 30);
    return [{ name, ...(distance != null ? { distance_m: distance } : {}), ...(relation ? { relation } : {}) }];
  });
  const out: Record<string, unknown> = {};
  if (things.length) out.in_sight = things;
  for (const key of ["facing", "ground", "light"]) if (text(row[key], 60)) out[key] = text(row[key], 60);
  if (row.water === true) out.water_in_sight = true;
  return Object.keys(out).length ? out : null;
}

const EVENT_KINDS = ["meal", "escaped", "mated", "birth"] as const;

function parseEvents(value: unknown): ArkSnapEvent[] {
  return (Array.isArray(value) ? value : []).slice(0, 5).flatMap((item) => {
    const row = obj(item);
    const id = text(row.id, 20);
    const kind = EVENT_KINDS.find((k) => k === row.kind);
    const hours = typeof row.hours_ago === "number" ? row.hours_ago : Number(row.hours_ago);
    if (!id || !/^[0-9]+$/.test(id) || !kind || !Number.isFinite(hours)) return [];
    return [{
      id,
      kind,
      whose: row.whose === "you" ? "you" as const : "your_kind" as const,
      hoursAgo: Math.max(0, Math.round(hours)),
      how: text(row.how, 20),
      other: text(row.other, 60),
    }];
  });
}

/// The offer RPC's answer: null when not let in or not aboard.
export function parseArkSnapOffer(data: unknown): ArkSnapOffer | null {
  const row = obj(data);
  if (row.on !== true) return null;
  const events = parseEvents(row.events);
  const media = parseMedia(row.media);
  return { on: true, snap: row.snap ? parseArkSnap(row.snap) : null, ...(events.length ? { events } : {}), ...(media ? { media } : {}) };
}

/// LEVEL-PERKS: the offer's `media`, or null when absent or not the documented shape (then nothing is counted).
function parseMedia(value: unknown): ArkSnapMedia | null {
  const row = obj(value);
  const n = (key: string) => {
    const v = typeof row[key] === "number" ? row[key] as number : Number(row[key]);
    return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
  };
  const level = n("level"), filmsDay = n("films_day"), photosDay = n("photos_day"), filmsLeft = n("films_left"), photosLeft = n("photos_left");
  if (level === null || filmsDay === null || photosDay === null || filmsLeft === null || photosLeft === null) return null;
  return { level, filmsDay, photosDay, filmsLeft, photosLeft };
}

/// One plain line for a recorded event (the facts only).
export function arkSnapEventLine(event: ArkSnapEvent): string {
  const when = event.hoursAgo < 2 ? "just now" : event.hoursAgo < 36 ? `${event.hoursAgo} hours ago` : `${Math.round(event.hoursAgo / 24)} days ago`;
  const who = event.whose === "you" ? "you" : "one of your kind";
  const what = event.kind === "meal"
    ? event.how === "carrion"
      ? `${who} ate from ${event.other ? `a ${event.other}'s` : "a"} carcass`
      : `${who} caught and ate ${event.other ? `a ${event.other}` : "something"}`
    : event.kind === "escaped"
    ? `${who} escaped ${event.other ? `a ${event.other}` : "a hunter"}`
    : event.kind === "mated"
    ? `${who} mated`
    : `${event.whose === "you" ? "your" : "their"} young were born`;
  return `${event.id}: ${what}, ${when}`;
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
  params: { userId: string; captureId: string; request?: string | null; source: "chat" | "fence"; kind?: ArkSnapRequestKind; event?: string | null },
): Promise<string | null> {
  try {
    const { data, error } = await admin.rpc("ark_snap_request_for_v1", {
      p_user: params.userId,
      p_capture: params.captureId,
      p_request: params.request ?? null,
      p_source: params.source,
      p_kind: params.kind ?? "self",
      p_event: params.event ? Number(params.event) : null,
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
  turn: {
    greeting: boolean;
    sent: boolean;
    requestId: string;
    /// A second id made for this turn: a new photo from its own eyes (pov).
    povId?: string | null;
    /// A third: a short film of it (clip).
    clipId?: string | null;
    /// The conversation's opening (the app's hello, or the first reply: at most one earlier animal turn).
    opening?: boolean;
    /// SHOWCASE: their message is a hello (the app's, or one a reader of the words confirmed) and no photo of the animal went out
    /// in this chat in the last 3 hours: the photo goes with this reply every time. The server puts the block in when the
    /// model leaves it out (the `ensure` it returns). Never when the pose does not read (napping drawn on its feet).
    selfie?: boolean;
    /// SHOWCASE: a reader of the words said this message is NOT a hello: the hello rules are left out.
    notGreeting?: boolean;
    /// SNAP-FIX (owner 2026-12-19): a voice call. The words are spoken; the block is not: the call screen shows the
    /// picture over the call as it arrives, and it lands in the chat after.
    call?: boolean;
    /// SNAP-ROBUST (owner 2026-12-19, "sometimes it should just send a snap, other times ask for approval"): the
    /// "see" chip is in this turn's next_options (animal-next.ts): a picture they did not ask for is offered with it.
    offerChip?: boolean;
    /// Their last 3 picture offers in a day went by untapped: none offered now (one still comes whenever they ask).
    offersMuted?: boolean;
    /// They tap the picture offers often: the latest photo may go unasked when it is worth seeing (once a conversation).
    likesPictures?: boolean;
  },
): { lines: string[]; allowed: ArkSnapAllowed; ensure: ArkSnapEnsure | null } {
  if (!offer?.on) return { lines: [], allowed: { snap: null, request: null, pov: null, clip: null }, ensure: null };
  // LEVEL-PERKS: today's films and new photos used up (level_perks_media on): no film or new photo is offered (the SQL refuses one
  // anyway); a ready still is still theirs to see. With no `media`: everything as before.
  const media = offer.media ?? null;
  const shoot = !media || media.photosLeft > 0;
  if (media && media.filmsLeft <= 0) turn = { ...turn, clipId: null };
  if (!shoot) turn = { ...turn, povId: null };
  // A still whose pose does not read as its state (asleep, but drawn on its feet) is never sent as a photo of it:
  // its facts still inform the words, and its view (pov) shows where it is napping.
  const napping = offer.snap != null && !offer.snap.state.poseReads && offer.snap.state.shown == null;
  // SNAP-ROBUST: a portrait is never "your latest photo" (it is not where you are); it is retaken when they ask.
  const snap = napping || offer.snap?.state.shown === "portrait" ? null : offer.snap;
  const recent = snap != null && snap.minutes <= ARK_SNAP_RETAKE_MINUTES;
  const lines: string[] = [
    "ark_snap — the Ark's own camera can show them where you really are on the Ark: a real photo (never made up, never AI).",
  ];
  if (napping) {
    lines.push(
      `You are napping now, but a photo of you would not show it (the Ark draws you on your feet). So never send a photo of yourself now, and do not take a new one: if they ask to see you, show them your napping spot from your own eyes (the view block below) and say so, or answer in words.${
        offer.snap!.state.placeWords ? ` You are in ${offer.snap!.state.placeWords}.` : ""
      }`,
    );
  }
  if (snap) {
    lines.push(
      `Your latest photo, taken ${arkSnapAgo(snap.minutes)}. What it shows, and nothing more:\n${
        JSON.stringify({
          ...(snap.state.shown ? { it_shows: SHOWN_FACT[snap.state.shown] } : {}),
          you_were: snap.state.activity,
          ...(snap.state.placeWords ? { where: snap.state.placeWords } : {}),
          ...(snap.state.withYoung > 0 ? { your_young_in_it: snap.state.withYoung } : {}),
          // (FRIENDS-TOGETHER: a friend of yours framed with you: "me and my friend the heron", its kind only.)
          ...(friendInPhoto(snap.state.sight) ? { your_friend_in_it: friendInPhoto(snap.state.sight) } : {}),
          ...(snap.state.near.length > 0 ? { near_you: snap.state.near } : {}),
          ...(arkTime(snap.state.hour) ? { ark_time: arkTime(snap.state.hour) } : {}),
          ...(snap.state.dark ? { dark: true } : {}),
        })
      }`,
      "To send it, put this block on its own lines, exactly as written:",
      ...block({ snap: snap.id }),
    );
  }
  if (!shoot) {
    // LEVEL-PERKS: the day's new photos are used up (its card's level sets how many).
    lines.push(
      `ark_media_today — you have sent all the new photos${media!.filmsLeft <= 0 ? " and films" : ""} you can today (${media!.photosDay}${
        media!.filmsLeft <= 0 ? ` photos, ${media!.filmsDay} films` : ""
      }). No new one until tomorrow; as your card levels up you can send more each day.`,
    );
  } else if (media && media.filmsLeft <= 0) {
    lines.push(`ark_media_today — you have sent all the films you can today (${media.filmsDay}); photos are still fine. As your card levels up you can send more each day.`);
  }
  if (!recent && !napping && shoot) {
    lines.push(
      `${snap ? "To" : "There is no recent photo of you. To"} take a new one right now (the app shows it in a few seconds: you if you can be seen, else where you are, e.g. the way into your burrow), put this block on its own lines instead, exactly as written:`,
      ...block({ request: turn.requestId }),
    );
  }
  if (turn.povId) {
    const seen = offer.snap;
    const facts = {
      ...(seen?.state.heightM != null ? { your_eyes_above_ground_m: seen.state.heightM } : {}),
      ...(seen?.state.sight ?? {}),
    };
    lines.push(
      Object.keys(facts).length
        ? `What was in your sight ${arkSnapAgo(seen!.minutes)}, from the Ark's own record (nothing more):\n${JSON.stringify(facts)}`
        : "What is in your sight right now is not known.",
      "To show them what you see, from your own eyes and height, right now (a new photo, in a few seconds), put this block on its own lines, exactly as written:",
      ...block({ request: turn.povId, kind: "pov" }),
    );
  }
  const events = turn.clipId ? offer.events ?? [] : [];
  if (turn.clipId) {
    lines.push(
      "To show them a short film of you as you are right now (a few seconds, with the sound of where you are; it takes the app a little longer), put this block on its own lines, exactly as written:",
      ...block({ request: turn.clipId, kind: "clip" }),
    );
    if (events.length) {
      lines.push(
        `What the Ark recorded lately that a film can show again (its own replay, exactly as it happened), newest first:\n${events.map(arkSnapEventLine).join("\n")}`,
        `To show one of these, put this block instead, with that line's number as "event": ${JSON.stringify({ request: turn.clipId, kind: "clip", event: events[0].id })}`,
      );
    }
  }
  const fresh = snap != null && snap.minutes <= ARK_SNAP_AUTO_MINUTES;
  // SHOWCASE: a hello always carries the photo (the server attaches it when the words leave it out), unless the chat sent one
  // in the last 3 hours or the pose does not read. `sent` is then true: the hello rules below stay out.
  const must = turn.selfie === true && !napping && !turn.sent && (shoot || fresh);
  const opening = (turn.opening ?? turn.greeting) && !turn.sent && !turn.notGreeting && !must;
  lines.push([
    "- If they ask to see you, where you are, what you look like now or for a photo, in any words or language: send one, always.",
    napping
      ? "  But not a photo of you now (see above): your napping spot from your own eyes (the view block), or words."
      : recent
      ? "  Send the latest photo above."
      : !shoot
      ? snap
        ? "  Send the latest photo above (no new one today), and say it is from a little while ago."
        : "  No new photo today: say so in a few words of your own (more each day as your card levels up); no block."
      : snap
      ? "  Take a new one (the request block): the latest is not from the last few minutes. Say you will show them where you are now."
      : "  Take one (the request block), and say you will show them where you are now.",
    ...(must
      ? [
        turn.greeting
          ? "- This is your hello: a photo of you goes with it, every time, the way a friend sends a selfie with 'hey' (the app adds it if you leave it out)."
          : "- Their message is a hello (in any language): a photo of you goes with your answer, every time, the way a friend answers 'hey' with a selfie (the app adds it if you leave it out).",
        fresh
          ? "  It is the latest photo above (the ready block): say how you are in it in a few words of your own, from what it shows above only."
          : "  The latest is not fresh, so a new one is being taken (the request block, the very last thing in your reply): say you'll show them where you are (\"hang on, I'll show you where I am\"), never what it will show: if you are asleep, in your burrow or den, or under water, it may show only your spot.",
        "  Your words are the photo's caption: one short line, at most about 12 words. No introduction, no facts about you, no question back.",
      ]
      : []),
    ...(opening
      ? [
        turn.greeting
          ? "- This is your hello, the start of the conversation: send a photo with it, most of the time."
          : "- If their message is a greeting (hi, hey, hello, hola, halo… in any language) at the start of the conversation: answer it",
        turn.greeting ? "" : "  with a photo, most of the time.",
        napping
          ? "  Not a photo of you now: your napping spot from your own eyes (the view block) fits, or just your words."
          : fresh
          ? "  Send the latest photo above, the way a friend answers 'hey' with a selfie: say how you are in it in a few words of your own."
          : !shoot
          ? snap ? "  Send the latest photo above (no new one today), the way a friend answers 'hey' with a selfie." : "  Just your words this time (no new photo today)."
          : "  The latest is not fresh, so take a new one (the request block): say you'll show them where you are (\"hang on, I'll show you where I am\").",
        "  Skip it only when it would be odd: they are upset, worried or straight into something serious.",
      ].filter(Boolean)
      : []),
    // SNAP-ROBUST (owner 2026-12-19): AUTO-SEND only when they ask to see, for a hello (above), or as an order's result;
    // any other moment it is OFFERED first and nothing is taken until they say yes.
    turn.sent
      ? "- Otherwise: you already sent a photo in this conversation, so do not send another unless they ask."
      : must
      ? "- Any other photo of you in this conversation: only if they ask."
      : snap && turn.likesPictures
      ? `- ${opening ? "Any other time" : "Otherwise"} (they love your photos) you may send the latest photo when there is something worth seeing in it (you were asleep, somewhere special, with your young or your friend, eating, near another animal) and it fits the moment: at most once in a whole conversation, never the request block unasked.`
      : "- Otherwise never send a photo, view or film they did not ask for.",
    ...(turn.offersMuted
      ? ["- They have let your last few offers to show them something go by: do not offer one now; send one only when they ask."]
      : turn.call
      ? [
        "- When something would be worth showing them but they did not ask, you may ask in spoken words (\"Want me to show you?\"),",
        "  at most once in a call, and send nothing yet: if they say yes (in any words), send it in your next reply.",
      ]
      : turn.offerChip
      ? [
        "- When something would be worth showing them but they did not ask (your spot, what you see, you moving), ask softly",
        "  in your own words (\"Want to see my spot?\") and offer it as your next thing (NEXT: see | \"Show me your spot\" in",
        "  their words). Send no block and never say a picture is coming: a tap asks you for it, and you send it then.",
        "  At most once in a conversation, and never instead of answering them.",
      ]
      : [
        "- When something would be worth showing them but they did not ask, you may ask softly in your own words (\"Want to see",
        "  my spot?\") and send nothing yet: if they say yes, send it then. At most once in a conversation.",
      ]),
    ...(turn.povId
      ? [
        "- What you see (the block with \"kind\":\"pov\"): send it when they ask what you see, what you are looking at or for your view.",
        "  A photo of you shows you; your view shows what you are looking at. When what you are doing is watching something in",
        "  your sight above (your young, a hunter, prey, others of your kind), your view answers better than a photo of you.",
        "  You may also offer it (as above: ask first, never send it unasked) when something in your sight above is worth showing",
        "  (your young, another animal you are watching, water, the view from high up). Say only what the facts above show; you",
        "  cannot know what the new photo will show beyond them.",
      ]
      : []),
    ...(turn.clipId
      ? [
        // ARK-CLIPS (owner 2026-12-19, "does it ever send videos? … yes do it"): a film is sent when they ask for one or to see
        // what it is doing; at a real moment it is offered (the "see" chip), never sent unasked. One block a reply.
        "- A film (the block with \"kind\":\"clip\"): a few seconds of you right now on the Ark, filmed live. Send it, always, when",
        "  they ask for a video, a clip or a film, to film you, to see you move, or to see what you are doing right now (in any words",
        "  or language). A photo when they ask for a photo, a picture or a selfie, or to see where you are or what you look like.",
        "  Worth offering (ask first, as above; never sent unasked) when something real is happening now or just happened: you are",
        "  hunting, eating, playing or on the move, you made a new friend, your young are with you, or an order they gave you just",
        "  finished. Say you will film them (\"hang on, I'll film it\"), never what the film will show: hidden (in your burrow, under",
        "  water, in the leaves) it shows your spot.",
        ...(events.length
          ? [
            "- When they ask how you hunt, what you eat, how you raise your young, how you get away, or about your lesson, and a line",
            "  above shows it: answer in a line or two, then offer that event's film (ask first, as above): it shows it better than",
            "  words. When they asked to see it, send it (say in a few words that it happened, when, and whether it was you or one",
            "  of your kind). Never offer a film of something not in the lines above.",
          ]
          : []),
      ]
      : []),
    ...(turn.povId || turn.clipId
      ? [
        "- Showing beats telling: when a view, a film or a replay above would answer them better than more words, offer it (ask",
        "  first, as above) with one short line instead of explaining; when they asked to see, send it.",
      ]
      : []),
    "- Never when they are sad, worried, in trouble, or asking for help with something real, unless they ask to see you.",
    "- Say it in a few words of your own, in their language. About the latest photo, say only what it shows above: never add a",
    "  place, an animal, a deed or a feeling it does not show; it is from a little while ago, so never say it is live. About a new",
    "  one you cannot know what it will show: say only that you will show them where you are. Never promise a photo of you,",
    "  a selfie or your face: when you cannot be seen (in your burrow, under water, deep in the leaves) it shows your spot.",
    "- When you send the latest photo, what it shows wins over anything else you know of your Ark life (it may show you standing",
    "  when the Ark says you sleep): talk about the photo only as it shows you. Never offer a menu of things to show (a photo, your",
    "  view, a film); pick the one that fits, or none.",
    "- Your words with a photo, view or film are its caption: one short line, at most about 12 words, that points at it. Never",
    "  explain it, never add facts it does not show.",
    ...(turn.call
      ? [
        "- You are on a voice call: your words are spoken aloud. A block is the one thing that is not spoken: the app shows the",
        "  photo, view or film on the call screen as it arrives (and in the chat after). It is still allowed here, as the very",
        "  last thing after your spoken words; say in a few spoken words that you are showing them (never read the block out).",
      ]
      : []),
    "- At most ONE block per reply. Copy it exactly as above: never change an id, never make one up. Never describe the block or say",
    "  'here is a photo' as a report; your words and the picture say it.",
    "- A new photo or film (a block with \"request\") always comes LAST: first your short words (the answer, a line or two at most),",
    "  then say plainly that you will show them (in your own words, their language), then the block as the very last thing. A",
    "  ready photo (\"snap\") may sit where it fits.",
  ].join("\n"));
  const requestId = turn.requestId.toLowerCase();
  const ensure: ArkSnapEnsure | null = !must ? null : snap && (fresh || recent) ? { kind: "snap", id: snap.id } : !recent && shoot ? { kind: "request", id: requestId } : null;
  return {
    lines,
    allowed: {
      snap: snap ? snap.id : null,
      request: recent || napping || !shoot ? null : requestId,
      pov: turn.povId ? turn.povId.toLowerCase() : null,
      clip: turn.clipId ? turn.clipId.toLowerCase() : null,
      events: events.map((event) => event.id),
    },
    ensure,
  };
}

// ---------------------------------------------------------------------------
// The stream filter
// ---------------------------------------------------------------------------

const SNAP_OPENER = "```" + ARK_SNAP_FENCE;

/// The fence's form, its id read loosely: null for an id that is no UUID (a made-up "<uuid>", a cut-off one).
function fenceShapeOf(payload: string): { kind: ArkSnapFenceKind; id: string | null; event?: string } | null {
  try {
    const parsed = obj(JSON.parse(payload.trim()));
    const keys = Object.keys(parsed).sort().join(",");
    const id = (value: unknown) => typeof value === "string" && UUID.test(value.trim()) ? value.trim().toLowerCase() : null;
    if (keys === "snap" && typeof parsed.snap === "string") return { kind: "snap", id: id(parsed.snap) };
    if (keys === "request" && typeof parsed.request === "string") return { kind: "request", id: id(parsed.request) };
    if (keys === "kind,request" && (parsed.kind === "pov" || parsed.kind === "clip") && typeof parsed.request === "string") {
      return { kind: parsed.kind, id: id(parsed.request) };
    }
    const event = typeof parsed.event === "string" || typeof parsed.event === "number" ? String(parsed.event).trim() : "";
    if (keys === "event,kind,request" && parsed.kind === "clip" && typeof parsed.request === "string" && /^[0-9]+$/.test(event)) {
      return { kind: "clip", id: id(parsed.request), event };
    }
    return null;
  } catch {
    return null;
  }
}

/// SNAP-FIX (owner 2026-12-19, "twice it said it'd show me but nothing"): words that promise a picture never go out
/// without one. A request whose id is none this turn offered (made up, cut off, copied from an earlier reply) is the
/// request offered for its kind; a request for a new photo of it when none may be taken (its still is from the last
/// few minutes) is that still, or, napping, its view. Anything else (an offered id under another kind, a replay of an
/// event not offered, a ready still with a wrong id) is taken out as before.
export function repairArkSnapFence(
  fence: { kind: ArkSnapFenceKind; id: string | null; event?: string },
  allowed: ArkSnapAllowed,
): { kind: ArkSnapFenceKind; id: string; event?: string } | null {
  const offered = new Set([allowed.snap, allowed.request, allowed.pov, allowed.clip].filter((id): id is string => Boolean(id)));
  if (fence.kind === "snap") return fence.id && allowed.snap === fence.id ? { kind: "snap", id: fence.id } : null;
  if (fence.id && offered.has(fence.id) && allowed[fence.kind] !== fence.id) return null;
  if (fence.event && !(allowed.events ?? []).includes(fence.event)) return null;
  const own = allowed[fence.kind];
  if (own) return { kind: fence.kind, id: own, ...(fence.event ? { event: fence.event } : {}) };
  if (fence.kind === "request" && allowed.snap) return { kind: "snap", id: allowed.snap };
  if (fence.kind === "request" && allowed.pov) return { kind: "pov", id: allowed.pov };
  return null;
}

const fenceBlock = (fence: { kind: ArkSnapFenceKind; id: string; event?: string }) =>
  block(
    fence.kind === "snap"
      ? { snap: fence.id }
      : fence.kind === "request"
      ? { request: fence.id }
      : fence.event
      ? { request: fence.id, kind: fence.kind, event: fence.event }
      : { request: fence.id, kind: fence.kind },
  );

/// The reply as it may be shown, for the text received so far: one snap fence
/// (any form) is kept, the first that is closed and carries an id in
/// `allowed` (a replay only of an event in `allowed.events`); every other snap
/// fence is removed. A ready still ("snap") stays where it is; a request (a new
/// photo, an eye view, a film) always goes LAST: it is held back and put at the
/// end of the reply (before `tail`, the follow-ups line, when given), and
/// dropped when no words come before it. While a snap fence is still open, or
/// the last line could still become one ("```anim…"), that part is held back.
/// Text inside any other fence passes as it is. Each answer for a longer `raw`
/// starts with the answer for a shorter one, so it can be streamed. `final`:
/// the reply is complete; an unclosed snap fence is dropped and a held last
/// line is let go. `kept`: told which fence was kept. `ensure` (SHOWCASE): when the model left every snap fence out, this
/// one (an id in `allowed`) goes in at the end, where a request goes (before `tail`), once the reply is whole and has
/// words; the stream holds the follow-ups line back meanwhile, so nothing already shown has to change.
export function filterArkSnapFences(
  raw: string,
  allowed: ArkSnapAllowed | null,
  final: boolean,
  kept?: (fence: { kind: ArkSnapFenceKind; id: string; event?: string }) => void,
  tail?: string | null,
  ensure?: ArkSnapEnsure | null,
): string {
  const lines = raw.split("\n");
  const out: string[] = [];
  let inOther = false;
  let done = false;
  const ensured = ensure && allowed && allowed[ensure.kind] != null && allowed[ensure.kind] === ensure.id
    ? block(ensure.kind === "snap" ? { snap: ensure.id } : { request: ensure.id })
    : null;
  let held: string[] | null = ensured;
  let heldIsEnsure = ensured != null;
  let placed = false;
  const place = () => {
    placed = true;
    if (!held || !out.some((line) => line.trim() && !line.trim().startsWith("```") && !line.trim().startsWith("{"))) return;
    out.push("", ...held);
    if (heldIsEnsure && ensure) {
      done = true;
      kept?.({ kind: ensure.kind, id: ensure.id });
    }
  };
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const last = index === lines.length - 1;
    const trimmed = line.trim();
    if (inOther) {
      out.push(line);
      if (trimmed === "```" && (!last || final)) inOther = false;
      continue;
    }
    if (held && !placed && tail && !final && last && trimmed && tail.startsWith(trimmed)) {
      // Could be the follow-ups line arriving: hold it.
      out.push("");
      break;
    }
    if (held && !placed && tail && trimmed === tail && (!last || final)) {
      // The follow-ups line: the held request goes before it, once the reply is whole.
      if (!final) {
        out.push("");
        break;
      }
      place();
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
        const shape = fenceShapeOf(lines.slice(index + 1, close).join("\n"));
        const fence = !done && shape && allowed ? repairArkSnapFence(shape, allowed) : null;
        if (fence) {
          done = true;
          heldIsEnsure = false;
          const exact = shape!.kind === fence.kind && shape!.id === fence.id && (shape!.event ?? null) === (fence.event ?? null);
          const body = exact ? lines.slice(index, close + 1).map((item) => item.trim()) : fenceBlock(fence);
          if (fence.kind === "snap") {
            out.push(...body);
            held = null;
          } else held = body;
          kept?.(fence);
        }
        index = close;
        continue;
      }
      inOther = true;
    }
    out.push(line);
  }
  if (final && held && !placed) place();
  return out.join("\n");
}

type DeltaSource = (emit: (delta: string) => void) => Promise<void>;

/// The model's stream with its snap fences checked (filterArkSnapFences).
/// `onRequest`: called once when a request fence goes out (the server then
/// writes the request, so the client's poll finds it): a new still of it, or
/// a photo from its eyes ("pov").
export function arkSnapFilteredSource(
  source: DeltaSource,
  allowed: ArkSnapAllowed | null,
  onRequest?: (id: string, kind: ArkSnapRequestKind, event?: string) => void,
  /// The line that starts the follow-ups (the request goes before it).
  tail?: string | null,
  /// SHOWCASE: the fence a hello always carries, put in when the model left it out (filterArkSnapFences).
  ensure?: ArkSnapEnsure | null,
): DeltaSource {
  return async (emit) => {
    let raw = "";
    let sent = "";
    let told = false;
    const kept = (fence: { kind: ArkSnapFenceKind; id: string; event?: string }) => {
      if (fence.kind !== "snap" && !told) {
        told = true;
        onRequest?.(fence.id, fence.kind === "pov" || fence.kind === "clip" ? fence.kind : "self", fence.event);
      }
    };
    const push = (final: boolean) => {
      const shown = filterArkSnapFences(raw, allowed, final, kept, tail, ensure);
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

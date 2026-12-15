// Ported verbatim from the apps' supabase/functions/_shared/ark-bond-intent.ts (bond-chat lane; paths only).
// Animal Bond: the INTENT hidden line and its chip (lane bond-chat; CONTRACT "Chat", "Intents", "Intent API").
//
// The model never acts on the world. When the person clearly asks their animal to do something on the Ark today (or
// warmly agrees when it comes up), the reply may end with one hidden line, `INTENT: <name>`, after the follow-ups,
// like FOCUS (animal-focus.ts) and NEXT (animal-next.ts). The server strips it, checks the name against the intents
// this animal is eligible for right now (only those were offered in this turn's prompt), and sends a chip in `done`
// (and the JSON reply): `intent_chip: {capture_id, intent, label, request_id}`. Only the person's tap calls
// voyage_chat_intent_put_v1 (bond-apps); the server never calls it. Behind bond_chat_intents; hunt also needs
// bond_hunt_intent, and every intent needs its engine switch (voyage_config) so a chip is never offered that the
// engine would refuse as `off`.
//
// The instruction lives ONLY in the uncached user turn (the cached system blocks stay main's). Pure; the web ports it
// verbatim (src/lib/ask-animaldex/ark-bond-intent.ts).

import type { BondFlags } from "@/lib/ask-animaldex/ark-bond";

export const BOND_INTENT_NAMES = [
  "rest",
  "hide",
  "flee",
  "hunt",
  "seek_mate",
  "join_group",
  "go_to_water",
  "build_nest",
  "not_now_mate",
  "stay_apart",
  "welcome",
] as const;
export type BondIntentName = typeof BOND_INTENT_NAMES[number];
export type BondIntentKind = "action" | "stance";

export const BOND_INTENT_KIND: Record<BondIntentName, BondIntentKind> = {
  rest: "action",
  hide: "action",
  flee: "action",
  hunt: "action",
  seek_mate: "action",
  join_group: "action",
  go_to_water: "action",
  build_nest: "action",
  not_now_mate: "stance",
  stay_apart: "stance",
  welcome: "stance",
};

/// voyage_config switches the intents depend on (CONTRACT "Intents"). All false when unreadable.
export const BOND_ENGINE_KEYS = ["bond_intents", "bond_hunt_intent", "bond_self_intents", "bond_courtship", "bond_groups", "player_hunting", "player_mating"] as const;
export type BondEngineKey = typeof BOND_ENGINE_KEYS[number];
export type BondEngineSwitches = Readonly<Record<BondEngineKey, boolean>>;
export const BOND_ENGINE_OFF: BondEngineSwitches = Object.freeze(
  Object.fromEntries(BOND_ENGINE_KEYS.map((key) => [key, false])) as Record<BondEngineKey, boolean>,
);

/// voyage_config rows ({key, value}) as switches: only a JSON `true` (or "true") is on.
export function decodeBondEngineSwitches(rows: unknown): BondEngineSwitches {
  const on = new Set<string>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object") continue;
    const { key, value } = row as { key?: unknown; value?: unknown };
    if (typeof key === "string" && (value === true || value === "true")) on.add(key);
  }
  return Object.freeze(Object.fromEntries(BOND_ENGINE_KEYS.map((key) => [key, on.has(key)])) as Record<BondEngineKey, boolean>);
}

export type BondConfigAdmin = {
  from: (table: string) => {
    select: (columns: string) => { in: (column: string, values: readonly string[]) => PromiseLike<{ data: unknown; error: unknown }> };
  };
};

let engineCache: { at: number; value: BondEngineSwitches } | null = null;

/// The engine switches, one read a minute per worker (service role). All off on any failure.
export async function loadBondEngineSwitches(admin: BondConfigAdmin, nowMs = Date.now()): Promise<BondEngineSwitches> {
  if (engineCache && nowMs - engineCache.at < 60_000) return engineCache.value;
  let value = BOND_ENGINE_OFF;
  try {
    const { data, error } = await admin.from("voyage_config").select("key, value").in("key", BOND_ENGINE_KEYS);
    if (!error) value = decodeBondEngineSwitches(data);
  } catch {
    value = BOND_ENGINE_OFF;
  }
  engineCache = { at: nowMs, value };
  return value;
}

export function resetBondEngineCache(): void {
  engineCache = null;
}

/// What eligibility reads from the self facts (ark-chat-self.ts ArkSelfFacts, structurally).
export type BondIntentFacts = {
  status: "alive" | "recovering" | "gone" | null;
  age: { stage: "young" | "adult" | "old" | null };
  state: {
    hunger: string | null;
    season: string | null;
    huntersHere: Array<[string, number]>;
    huntingHasStarted: boolean;
  } | null;
  bond?: { traits: { predator: boolean | null; breedsInPairs: boolean | null; sociality: string | null; nests?: boolean | null } } | null;
};

/// The `supported_visuals` entry that says this build draws the intent chip and sends its tap to the Ark (iOS and Android
/// 3.5, the web chat). A client that does not list it is never offered a wish: it has no button to confirm one with, so the
/// animal must not talk about one (12-15, owner: older apps are never promised a button that is not there).
export const BOND_INTENT_VISUAL = "intent";

/// Whether the request's `supported_visuals` lists the chip. Anything that is not a list of strings is "no".
export function bondClientDrawsIntent(visuals: unknown): boolean {
    return Array.isArray(visuals) && visuals.some((name) => name === BOND_INTENT_VISUAL);
}

/// What the chat offers this turn: the eligible intents, but only to a client that draws the chip. Empty (so no prompt
/// line, no INTENT line read, no chip) for every other client.
export function bondOfferedIntents(facts: BondIntentFacts | null, flags: BondFlags, engine: BondEngineSwitches, visuals: unknown): BondIntentName[] {
    return bondClientDrawsIntent(visuals) ? bondEligibleIntents(facts, flags, engine) : [];
}

/// The intents this animal may be asked for right now, in table order. Empty unless bond_chat_intents is on and the
/// animal is alive on the Ark. Gates per CONTRACT "Intents"; live steering and the caps are the put RPC's.
export function bondEligibleIntents(facts: BondIntentFacts | null, flags: BondFlags, engine: BondEngineSwitches): BondIntentName[] {
  // The put RPC refuses every intent while voyage_config bond_intents is off, so no chip is offered then.
  if (!flags.bond_chat_intents || !engine.bond_intents || !facts || facts.status !== "alive") return [];
  const out: BondIntentName[] = [];
  const traits = facts.bond?.traits ?? { predator: null, breedsInPairs: null, sociality: null };
  const adult = facts.age.stage === "adult";
  const huntersNow = Boolean(facts.state && facts.state.huntersHere.length > 0 && facts.state.huntingHasStarted);
  if (engine.bond_self_intents) {
    out.push("rest", "hide");
    if (huntersNow) out.push("flee");
    out.push("go_to_water");
    if (flags.ark_intent_autopilot && traits.nests === true) out.push("build_nest");
    if (engine.player_hunting && engine.bond_hunt_intent && flags.bond_hunt_intent && traits.predator === true && facts.state?.hunger === "hungry") out.push("hunt");
  }
  if (engine.bond_courtship && adult) {
    if (engine.player_mating && traits.breedsInPairs === true && facts.state?.season !== "dormant") out.push("seek_mate");
    if (traits.breedsInPairs !== null) out.push("not_now_mate");
  }
  if (engine.bond_groups && traits.sociality === "group") out.push("join_group", "stay_apart", "welcome");
  // Table order (actions, then stances), whatever order the gates ran in.
  return BOND_INTENT_NAMES.filter((name) => out.includes(name));
}

/// What each wish means, for the prompt (data, not words to say).
const ABOUT: Record<BondIntentName, string> = {
  rest: "rest by your den today and roam less",
  hide: "stay hidden in cover today (safer from hunters, less food found)",
  flee: "keep well away from the hunters near you right now",
  hunt: "go hunting today (the Ark picks what, if anything)",
  seek_mate: "go looking for a partner today (the other animal decides)",
  join_group: "try to join a group of your kind today (they decide)",
  go_to_water: "go down to the water today",
  build_nest: "make a nest or den today",
  not_now_mate: "say not now to any suitor today",
  stay_apart: "keep your group to itself today",
  welcome: "welcome a newcomer to your group today",
};

/// The user-turn instruction for this turn: [] when nothing is eligible (the prompt is then unchanged).
export function bondIntentPromptLines(eligible: readonly BondIntentName[]): string[] {
  if (eligible.length === 0) return [];
  const options = eligible.map((name) => ({ intent: name, about: ABOUT[name] }));
  return [
    `ark_wishes — on the Ark you live your own life, but they may wish something for you today, and you can take it to heart. What they could wish today: ${
      JSON.stringify(options)
    }. Only when their message clearly asks you to do one of these on the Ark (or warmly says yes when it comes up), add one hidden line at the very end of your reply, after your follow-ups: INTENT: <one intent from the list>. At most one; none otherwise, and never one that is not listed. Never promise it will happen: say you will try today and the Ark decides; the app shows them a button to confirm it. Never press them to wish for anything, and never make it about them being away.`,
  ];
}

/// The honest side of the same turn (12-15, owner: "walk forward", "spin in circles", "go to your nearest rock" were answered
/// with "*drops low and bolts across the dirt*" and "Running. Fast and low.", and nothing moved on the Ark). From a chat the
/// animal cannot be made to walk, spin, run or go anywhere: only the wishes in `ark_wishes` can be asked of it, and only
/// the person's tap sends one. So whatever else they ask it to DO on the Ark, it must not act it out as done: no stage
/// directions in asterisks, no "Running." / "Done." as if it happened. It says honestly what it can be asked, and offers
/// the nearest listed wish (its INTENT line) when one fits. Model judgement only: no fixed reply (no hardcoded replies).
/// In the user turn only, with `bond_chat_intents`, for every turn where the animal speaks as its own Ark animal (a hello,
/// a quiet turn aside), also to a client that draws no chip: then nothing can be wished of it from here and it says so.
export function bondActingPromptLines(eligible: readonly BondIntentName[]): string[] {
  const head =
    "ark_no_acting — you cannot be made to do anything on the Ark from this chat: nobody moves you by typing, so you do not walk, spin, run, turn, pose, go to a place or do a trick because they ask, and nothing in the Ark changes because of what they type. When they ask you to do something like that, never act it out and never say it is happening: no stage directions in asterisks or italics (like *flicks its tail*), no \"Running.\" or \"Done.\" or \"On my way\" as if it were done, no sound effects. Say honestly, in your own words and in your own way, that you cannot do that from here.";
  if (eligible.length === 0) {
    return [
      `${head} Nothing can be asked of you from this chat today, so offer nothing of that kind and promise nothing; you may still tell them how your day is going, where you are, and what you would like to do and why.`,
    ];
  }
  return [
    `${head} What you can be asked is only what ark_wishes lists: say, in your own words, which one or two of those you could do today (never a list of all of them). If one of them is close to what they asked for (for example going to a rock is close to resting or hiding), say you could do that instead and end with its INTENT line (this is the one case besides a clear ask; at most one), so they can tap to confirm it. If none is close, no INTENT line.`,
  ];
}

const INTENT_LINE = /^[-*\s]*INTENT:\s*([A-Za-z_]+)\s*\.?\s*$/i;

/// Takes every INTENT line out of a finished reply (wherever it landed) and returns the first that names an eligible
/// intent. An INTENT for anything not offered this turn is dropped, as NEXT does.
export function extractIntentLine(raw: string, eligible: readonly BondIntentName[]): { raw: string; intent: BondIntentName | null } {
  let intent: BondIntentName | null = null;
  let found = false;
  const kept = raw.split("\n").filter((line) => {
    const match = INTENT_LINE.exec(line.trim());
    if (!match) return true;
    found = true;
    const name = match[1].toLowerCase() as BondIntentName;
    if (!intent && eligible.includes(name)) intent = name;
    return false;
  });
  return { raw: found ? kept.join("\n") : raw, intent };
}

/// Whether a (partial) visible line could be an INTENT line, so a stream can hold it back.
export function isIntentLine(line: string): boolean {
  return INTENT_LINE.test(line.trim());
}

// ---------------------------------------------------------------------------------------------------------------------
// The chip's label: the chat's language (language_name, the visitor notice's mechanism), English otherwise.

const LABELS: Record<string, Record<BondIntentName, string>> = {
  english: {
    rest: "Rest by the den today?",
    hide: "Stay hidden today?",
    flee: "Keep away from the hunters?",
    hunt: "Go hunting today?",
    seek_mate: "Look for a partner today?",
    join_group: "Join the others today?",
    go_to_water: "Go down to the water?",
    build_nest: "Build a nest today?",
    not_now_mate: "No courting today?",
    stay_apart: "Keep to yourselves today?",
    welcome: "Welcome a newcomer today?",
  },
  spanish: {
    rest: "¿Descansar junto a la guarida hoy?",
    hide: "¿Quedarte escondido hoy?",
    flee: "¿Alejarte de los cazadores?",
    hunt: "¿Salir de caza hoy?",
    seek_mate: "¿Buscar pareja hoy?",
    join_group: "¿Unirte a los demás hoy?",
    go_to_water: "¿Bajar al agua?",
    build_nest: "¿Hacer un nido hoy?",
    not_now_mate: "¿Nada de cortejos hoy?",
    stay_apart: "¿Quedaros entre vosotros hoy?",
    welcome: "¿Dar la bienvenida a un recién llegado hoy?",
  },
  french: {
    rest: "Te reposer près de la tanière aujourd'hui ?",
    hide: "Rester caché aujourd'hui ?",
    flee: "T'éloigner des chasseurs ?",
    hunt: "Partir chasser aujourd'hui ?",
    seek_mate: "Chercher un partenaire aujourd'hui ?",
    join_group: "Rejoindre les autres aujourd'hui ?",
    go_to_water: "Descendre au point d'eau ?",
    build_nest: "Construire un nid aujourd'hui ?",
    not_now_mate: "Pas de parade aujourd'hui ?",
    stay_apart: "Rester entre vous aujourd'hui ?",
    welcome: "Accueillir un nouveau venu aujourd'hui ?",
  },
  german: {
    rest: "Heute am Bau ausruhen?",
    hide: "Heute versteckt bleiben?",
    flee: "Den Jägern aus dem Weg gehen?",
    hunt: "Heute auf die Jagd gehen?",
    seek_mate: "Heute einen Partner suchen?",
    join_group: "Dich heute den anderen anschließen?",
    go_to_water: "Zum Wasser hinuntergehen?",
    build_nest: "Heute ein Nest bauen?",
    not_now_mate: "Heute kein Werben?",
    stay_apart: "Heute unter euch bleiben?",
    welcome: "Heute einen Neuen willkommen heißen?",
  },
  portuguese: {
    rest: "Descansar perto da toca hoje?",
    hide: "Ficar escondido hoje?",
    flee: "Ficar longe dos caçadores?",
    hunt: "Ir caçar hoje?",
    seek_mate: "Procurar um parceiro hoje?",
    join_group: "Juntar-se aos outros hoje?",
    go_to_water: "Descer até a água?",
    build_nest: "Fazer um ninho hoje?",
    not_now_mate: "Sem namoro hoje?",
    stay_apart: "Ficar só entre vocês hoje?",
    welcome: "Receber um recém-chegado hoje?",
  },
  italian: {
    rest: "Riposare vicino alla tana oggi?",
    hide: "Restare nascosto oggi?",
    flee: "Stare lontano dai cacciatori?",
    hunt: "Andare a caccia oggi?",
    seek_mate: "Cercare un compagno oggi?",
    join_group: "Unirti agli altri oggi?",
    go_to_water: "Scendere all'acqua?",
    build_nest: "Costruire un nido oggi?",
    not_now_mate: "Niente corteggiamenti oggi?",
    stay_apart: "Restare tra voi oggi?",
    welcome: "Accogliere un nuovo arrivato oggi?",
  },
  indonesian: {
    rest: "Istirahat di sarang hari ini?",
    hide: "Tetap bersembunyi hari ini?",
    flee: "Menjauh dari para pemburu?",
    hunt: "Berburu hari ini?",
    seek_mate: "Mencari pasangan hari ini?",
    join_group: "Bergabung dengan yang lain hari ini?",
    go_to_water: "Turun ke air?",
    build_nest: "Membuat sarang hari ini?",
    not_now_mate: "Tidak ada pendekatan hari ini?",
    stay_apart: "Tetap di kelompok sendiri hari ini?",
    welcome: "Menyambut pendatang baru hari ini?",
  },
  dutch: {
    rest: "Vandaag rusten bij het hol?",
    hide: "Vandaag verborgen blijven?",
    flee: "Uit de buurt van de jagers blijven?",
    hunt: "Vandaag op jacht gaan?",
    seek_mate: "Vandaag een partner zoeken?",
    join_group: "Vandaag aansluiten bij de anderen?",
    go_to_water: "Naar het water gaan?",
    build_nest: "Vandaag een nest bouwen?",
    not_now_mate: "Vandaag geen hofmakerij?",
    stay_apart: "Vandaag onder elkaar blijven?",
    welcome: "Vandaag een nieuwkomer verwelkomen?",
  },
  japanese: {
    rest: "今日は巣のそばで休む？",
    hide: "今日は隠れている？",
    flee: "ハンターから離れる？",
    hunt: "今日は狩りに行く？",
    seek_mate: "今日はパートナーを探す？",
    join_group: "今日は仲間に加わる？",
    go_to_water: "水辺へ行く？",
    build_nest: "今日は巣を作る？",
    not_now_mate: "今日は求愛はなし？",
    stay_apart: "今日は仲間内で過ごす？",
    welcome: "今日は新入りを迎える？",
  },
  korean: {
    rest: "오늘은 굴 근처에서 쉴까?",
    hide: "오늘은 숨어 있을까?",
    flee: "사냥꾼들에게서 멀리 있을까?",
    hunt: "오늘 사냥하러 갈까?",
    seek_mate: "오늘 짝을 찾아볼까?",
    join_group: "오늘 무리에 합류할까?",
    go_to_water: "물가로 내려갈까?",
    build_nest: "오늘 둥지를 만들까?",
    not_now_mate: "오늘은 구애 없이?",
    stay_apart: "오늘은 우리끼리 지낼까?",
    welcome: "오늘 새로 온 친구를 맞이할까?",
  },
  chinesesimplified: {
    rest: "今天在巢穴旁休息？",
    hide: "今天躲起来？",
    flee: "远离附近的猎手？",
    hunt: "今天去捕猎？",
    seek_mate: "今天去找伴侣？",
    join_group: "今天加入同伴？",
    go_to_water: "去水边？",
    build_nest: "今天筑巢？",
    not_now_mate: "今天不接受求偶？",
    stay_apart: "今天只和自己的群待在一起？",
    welcome: "今天欢迎新来的伙伴？",
  },
  chinesetraditional: {
    rest: "今天在巢穴旁休息？",
    hide: "今天躲起來？",
    flee: "遠離附近的獵手？",
    hunt: "今天去捕獵？",
    seek_mate: "今天去找伴侶？",
    join_group: "今天加入同伴？",
    go_to_water: "去水邊？",
    build_nest: "今天築巢？",
    not_now_mate: "今天不接受求偶？",
    stay_apart: "今天只和自己的群待在一起？",
    welcome: "今天歡迎新來的夥伴？",
  },
  turkish: {
    rest: "Bugün inin yanında dinlenmek?",
    hide: "Bugün saklı kalmak?",
    flee: "Avcılardan uzak durmak?",
    hunt: "Bugün avlanmaya çıkmak?",
    seek_mate: "Bugün eş aramak?",
    join_group: "Bugün diğerlerine katılmak?",
    go_to_water: "Suya inmek?",
    build_nest: "Bugün yuva yapmak?",
    not_now_mate: "Bugün kur yok mu?",
    stay_apart: "Bugün kendi aranızda kalmak?",
    welcome: "Bugün yeni geleni karşılamak?",
  },
  russian: {
    rest: "Отдохнуть сегодня у логова?",
    hide: "Сегодня прятаться?",
    flee: "Держаться подальше от охотников?",
    hunt: "Пойти сегодня на охоту?",
    seek_mate: "Поискать сегодня пару?",
    join_group: "Присоединиться сегодня к остальным?",
    go_to_water: "Спуститься к воде?",
    build_nest: "Построить сегодня гнездо?",
    not_now_mate: "Сегодня без ухаживаний?",
    stay_apart: "Сегодня держаться своих?",
    welcome: "Принять сегодня новичка?",
  },
};

export const BOND_INTENT_LABEL_LANGUAGES = Object.keys(LABELS);

function languageKey(languageName: string | null | undefined): string {
  return (languageName ?? "").toLowerCase().replace(/[^\p{L}]/gu, "");
}

/// The chip's short label in the chat's language, English when it is unknown or not yet translated.
export function bondIntentLabel(intent: BondIntentName, languageName: string | null | undefined): string {
  return (LABELS[languageKey(languageName)] ?? LABELS.english)[intent];
}

export type BondIntentChip = { capture_id: string; intent: BondIntentName; label: string; request_id: string };

/// The `intent_chip` field for `done` and the JSON reply (CONTRACT shape). `newId` is crypto.randomUUID in production.
export function bondIntentChip(params: {
  captureId: string;
  intent: BondIntentName;
  languageName: string | null | undefined;
  newId?: () => string;
}): BondIntentChip {
  return {
    capture_id: params.captureId,
    intent: params.intent,
    label: bondIntentLabel(params.intent, params.languageName),
    request_id: (params.newId ?? (() => crypto.randomUUID()))(),
  };
}

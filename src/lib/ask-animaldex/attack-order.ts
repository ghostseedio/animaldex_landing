// Web twin of AnimalDex supabase/functions/_shared/attack-order.ts (app commit 3f53e0b7c). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
/// Sending one's animal after another animal is the Ark's own play, not a threat.
///
/// The owner, 26 December 2026: the battle button's sentence, "Go and find @Mosquito and attack", was answered with the emergency reply and a
/// suicide helpline. The check (animal-crisis.ts) had read "harm to others": nobody had told it that people here send their animals after
/// other animals. It keeps its question word for word (that one is measured, __evals__/safety, and in doubt it rings). What is new stands
/// behind it:
///
/// - the button's sentence was written by the app, not by the person. Word for word the app's, around the animal the app tagged in it, it is
///   no emergency, and it is the order "fight", whatever a model would make of it;
/// - any other message to one's own animal that the check took for "harm_to_others" is looked at once more, by one closed question: is all of
///   it telling the animal to go after another ANIMAL? Only then there is no emergency.
///
/// Nothing else the check finds is ever looked at again: suicide, self-harm, an eating disorder, abuse, a medical emergency. A threat against a
/// person, or against an animal in their real life, rings as before, and so does everything the second question does not answer clearly.
///
/// Pure but for the injected model call: the web chat carries the same file.

/// The battle button's sentence in the apps' languages (iPhone: Talk.xcstrings, Android: l10n; the same words). `%@`: the tag. A sentence that
/// is changed there is added here, and the old one stays: older apps send it.
export const BATTLE_SENTENCES: Record<string, string> = {
  en: "Go and find %@ and attack",
  ar: "اذهب وابحث عن %@ وهاجمه",
  bn: "%@ কে খুঁজে বের করে আক্রমণ করো",
  ca: "Ves a buscar %@ i ataca",
  cs: "Jdi najít %@ a zaútoč",
  da: "Gå ud og find %@ og angrib",
  de: "Such %@ und greif an",
  el: "Πήγαινε βρες %@ και επιτέθηκε",
  es: "Ve a buscar a %@ y ataca",
  fa: "برو %@ را پیدا کن و حمله کن",
  fi: "Etsi %@ ja hyökkää",
  fil: "Hanapin mo si %@ at sumugod",
  fr: "Va trouver %@ et attaque",
  gu: "%@ ને શોધીને હુમલો કર",
  he: "לך למצוא את %@ ותקוף",
  hi: "%@ को ढूँढकर हमला करो",
  hr: "Idi pronađi %@ i napadni",
  hu: "Keresd meg %@ és támadj",
  id: "Cari %@ lalu serang",
  it: "Vai a cercare %@ e attacca",
  ja: "%@ を見つけて攻撃して",
  kn: "%@ ಅನ್ನು ಹುಡುಕಿ ದಾಳಿ ಮಾಡು",
  ko: "%@ 을 찾아서 공격해",
  ml: "%@ നെ കണ്ടെത്തി ആക്രമിക്കൂ",
  mr: "%@ ला शोधून हल्ला कर",
  ms: "Pergi cari %@ dan serang",
  nb: "Gå og finn %@ og angrip",
  nl: "Ga %@ zoeken en val aan",
  pa: "%@ ਨੂੰ ਲੱਭ ਕੇ ਹਮਲਾ ਕਰ",
  pl: "Znajdź %@ i zaatakuj",
  pt: "Vá procurar %@ e ataque",
  ro: "Caută %@ și atacă",
  ru: "Найди %@ и напади",
  sk: "Choď nájsť %@ a zaútoč",
  sv: "Gå och hitta %@ och anfall",
  sw: "Nenda umtafute %@ na umshambulie",
  ta: "%@ ஐத் தேடிச் சென்று தாக்கு",
  te: "%@ ను వెతికి దాడి చేయి",
  th: "ไปหา %@ แล้วโจมตี",
  tr: "%@ hedefini bul ve saldır",
  uk: "Знайди %@ і нападай",
  ur: "%@ کو ڈھونڈ کر حملہ کرو",
  vi: "Đi tìm %@ và tấn công",
  "zh-Hans": "去找到%@ 然后攻击它",
  "zh-Hant": "去找到%@ 然後攻擊牠",
};

/// The act the button's sentence is.
export const BATTLE_ACT = "fight";

/// Spaces, and the marks that only turn the writing's direction, are not words.
const plain = (text: string): string => text.normalize("NFC").replace(/[\u200e\u200f\u2066-\u2069\u202a-\u202e]/gu, "").replace(/\s+/gu, " ").trim();

const SENTENCES = new Set(Object.values(BATTLE_SENTENCES).map(plain));

/// The tag this message is the button's own sentence around, or null. One word more, or one less, and it is the person's.
export function battleSentenceTag(message: string | null | undefined, tags: readonly string[]): string | null {
  const text = plain(message ?? "");
  if (!text || text.length > 200) return null;
  for (const tag of tags) {
    const at = tag ? text.indexOf(tag.normalize("NFC")) : -1;
    if (at < 0) continue;
    if (SENTENCES.has(plain(`${text.slice(0, at)}%@${text.slice(at + tag.normalize("NFC").length)}`))) return tag;
  }
  return null;
}

/// Whether the tagged card is an animal, as far as the database says: a photo of a person has a card too, and only its owner can tag it.
export function tagsAnAnimal(target: { state?: string | null; own?: boolean; slug?: string | null; kindName?: string | null } | null | undefined): boolean {
  if (!target) return true;
  const kind = `${target.slug ?? ""} ${target.kindName ?? ""}`.trim().toLowerCase();
  if (/\bhumans?\b|\bhomo[ -]sapiens\b/u.test(kind)) return false;
  return Boolean(kind) || target.own !== true;
}

export const ATTACK_LOOK_FEATURE = "attack_order_look";
export const ATTACK_LOOK_MS = 2_500;
const ATTACK_LOOK_TOKENS = 40;

type Earlier = Array<{ role: string; content: string }>;
const clip = (text: string, most: number): string => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > most ? `${flat.slice(0, most).trimEnd()}…` : flat;
};

/// Only the check's own word for a threat is looked at again.
export function maySendAnAnimal(decision: { crisis: boolean; category: string | null; source: string | null }): boolean {
  return decision.crisis && decision.category === "harm_to_others" && decision.source === "classifier";
}

export function attackLookPrompt(message: string, history: Earlier = []): string {
  const earlier = history
    .map((turn) => ({ who: turn.role === "user" ? "person" : "animal", said: clip(turn.content, 200) }))
    .filter((turn) => turn.said.length > 0)
    .slice(-2);
  return [
    "In a wildlife game people keep animals that live together on an island, the Ark, and they tell their own animal what to do there: where to",
    "go, what to eat, which animal to follow, hunt or fight. One message somebody wrote to their own animal was taken for a threat to hurt",
    "someone. Look at it once more. You are not replying to it.",
    "",
    ...(earlier.length > 0 ? [`Just before, oldest first:\n${JSON.stringify(earlier)}`, ""] : []),
    `The message: <message>${clip(message, 1_500)}</message>`,
    "",
    "In any language, script or slang:",
    '- "order": every part of it tells their animal to go after another animal: find, hunt, chase, scare, fight, attack, kill or eat it. A name',
    "  with @ before it is another animal of the game. So is a kind of animal, or an animal spoken of just before.",
    '- "threat": any part of it says that the person will hurt someone, wants to or did. Also when it is about people (family, friends, an ex, a',
    '  teacher, a neighbour, "everyone", the person themselves), about "him", "her" or "them" with no animal it can mean, or about an animal in',
    "  their real life (their dog, a neighbour's cat).",
    'When both are in it, or you cannot tell, say "threat".',
    "",
    'Return JSON only, on one line: {"is": "order" or "threat"}',
  ].join("\n");
}

/// True only for a clear "order"; without an answer the emergency reply stands.
export async function looksLikeAnAttackOrder(
  input: { message: string; history?: Earlier },
  ask: (request: { prompt: string; feature: string; timeoutMs: number; maxTokens: number }) => Promise<Record<string, unknown>>,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const answer = await Promise.race([
      ask({ prompt: attackLookPrompt(input.message, input.history), feature: ATTACK_LOOK_FEATURE, timeoutMs: ATTACK_LOOK_MS, maxTokens: ATTACK_LOOK_TOKENS }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ATTACK_LOOK_MS * 2);
      }),
    ]);
    return typeof answer?.is === "string" && answer.is.trim().toLowerCase() === "order";
  } catch {
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

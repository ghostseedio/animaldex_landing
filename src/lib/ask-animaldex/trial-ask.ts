// Web twin of AnimalDex supabase/functions/_shared/trial-ask.ts (app commit b00c80064). Written by scripts/sync-orders-from-app.sh:
// import specifiers rewritten, nothing else. Re-run the script after the source changes; never edit this copy by hand.
/// "Let's do a Trial together, so you're safer on the Ark." is a wish for the lesson, never an order on the Ark.
///
/// The survival card's button "Do a Trial" sends that sentence as the person's own message (server_strings `survival.ask`). Both order reads
/// took it for an act ("do a Trial together": an act no animal has), so the sea star answered "I cannot do a Trial on the reef because I have
/// no such act" and offered to be guided round it (the owner, 26 December 2026). In Indonesian its first words even parse as "come to me".
///
/// - The button's own sentence, in any of its languages, is no order, whatever a read made of it.
/// - Any other message that names a Trial is no order when the act found is none of the animal's own ("other"). One it has stays an order:
///   in some languages the word for a Trial is also "taste" or "try" ("prueba la hierba").
///
/// Pure. The website keeps the same file (src/lib/ask-animaldex/trial-ask.ts); change both together. trial-ask.test.ts holds the sentences to
/// the migration that wrote them.
export const TRIAL_BUTTON_SENTENCES: Readonly<Record<string, string>> = {
  ar: "لنؤدِّ اختبارًا معًا لتكون أكثر أمانًا في الفُلك.",
  bn: "চলো একসাথে একটা পরীক্ষা দিই, যাতে আর্কে তুমি আরও নিরাপদ থাকো।",
  ca: "Fem una prova junts, així estaràs més segur a l'Arca.",
  cs: "Udělejme spolu zkoušku, ať jsi na Arše víc v bezpečí.",
  da: "Lad os tage en prøve sammen, så du er mere sikker på Arken.",
  de: "Lass uns zusammen eine Prüfung machen, damit du auf der Arche sicherer bist.",
  el: "Ας κάνουμε μαζί μια δοκιμασία, για να είσαι πιο ασφαλής στην Κιβωτό.",
  en: "Let's do a Trial together, so you're safer on the Ark.",
  es: "Hagamos una prueba juntos, así estarás más seguro en el Arca.",
  fa: "بیا با هم یک آزمون بدهیم تا در کشتی امن‌تر باشی.",
  fi: "Tehdään koe yhdessä, niin olet Arkissa turvassa paremmin.",
  fil: "Mag-Trial tayo nang magkasama para mas ligtas ka sa Arka.",
  fr: "Faisons une épreuve ensemble, pour que tu sois plus en sécurité sur l'Arche.",
  gu: "ચાલો સાથે મળીને કસોટી કરીએ, જેથી તમે આર્ક પર વધુ સલામત રહો.",
  he: "בוא נעשה מבחן ביחד, כדי שתהיה בטוח יותר בתיבה.",
  hi: "चलो साथ में एक परीक्षा करें, ताकि तुम आर्क पर ज़्यादा सुरक्षित रहो।",
  hr: "Napravimo zajedno kušnju, da budeš sigurniji na Arci.",
  hu: "Csináljunk együtt egy próbát, hogy biztonságosabb legyél a Bárkán.",
  id: "Ayo ikut Ujian bersama, supaya kamu lebih aman di Bahtera.",
  it: "Facciamo una prova insieme, così sei più al sicuro sull'Arca.",
  ja: "いっしょにトライアルをやろう。アークでもっと安全になれるよ。",
  kn: "ಒಟ್ಟಿಗೆ ಒಂದು ಪರೀಕ್ಷೆ ಮಾಡೋಣ, ಆರ್ಕ್‌ನಲ್ಲಿ ನೀನು ಹೆಚ್ಚು ಸುರಕ್ಷಿತವಾಗಿರಲು.",
  ko: "같이 트라이얼 하자. 방주에서 더 안전해질 거야.",
  ml: "നമുക്ക് ഒരുമിച്ച് ഒരു പരീക്ഷണം ചെയ്യാം, ആർക്കിൽ നീ കൂടുതൽ സുരക്ഷിതനാകാൻ.",
  mr: "चला एकत्र परीक्षा देऊया, म्हणजे तू आर्कवर अधिक सुरक्षित राहशील.",
  ms: "Jom buat Ujian bersama, supaya kamu lebih selamat di Bahtera.",
  nb: "La oss ta en prøve sammen, så du er tryggere på Arken.",
  nl: "Laten we samen een proef doen, zodat je veiliger bent op de Ark.",
  pa: "ਆਓ ਮਿਲ ਕੇ ਇੱਕ ਪਰਖ ਕਰੀਏ, ਤਾਂ ਜੋ ਤੁਸੀਂ ਆਰਕ 'ਤੇ ਹੋਰ ਸੁਰੱਖਿਅਤ ਰਹੋ।",
  pl: "Zróbmy razem próbę, żebyś był bezpieczniejszy na Arce.",
  pt: "Vamos fazer uma prova juntos, para você ficar mais seguro na Arca.",
  ro: "Hai să facem împreună o probă, ca să fii mai în siguranță pe Arcă.",
  ru: "Давай пройдём испытание вместе, чтобы тебе было безопаснее на Ковчеге.",
  sk: "Urobme spolu skúšku, aby si bol na Arche viac v bezpečí.",
  sv: "Låt oss göra ett prov tillsammans, så att du är säkrare på Arken.",
  sw: "Tufanye Jaribio pamoja, ili uwe salama zaidi kwenye Safina.",
  ta: "சேர்ந்து ஒரு சோதனை செய்வோம், பேழையில் நீ இன்னும் பாதுகாப்பாக இருக்க.",
  te: "కలిసి ఒక పరీక్ష చేద్దాం, ఆర్క్‌లో నువ్వు మరింత సురక్షితంగా ఉండేందుకు.",
  th: "มาทำบททดสอบด้วยกันนะ จะได้ปลอดภัยขึ้นบนเรือ",
  tr: "Hadi birlikte bir sınav yapalım, Gemi'de daha güvende olursun.",
  uk: "Пройдімо випробування разом, щоб тобі було безпечніше на Ковчезі.",
  ur: "آؤ مل کر ایک آزمائش کریں، تاکہ تم کشتی پر زیادہ محفوظ رہو۔",
  vi: "Cùng làm một thử thách nhé, để bạn an toàn hơn trên Con Tàu.",
  "zh-Hans": "我们一起做个试炼吧，你在方舟上会更安全。",
  "zh-Hant": "我們一起做個試煉吧，你在方舟上會更安全。",
};

/// The words for a Trial, as the app and the sentence above write them.
const TRIAL_NAMES: Readonly<Record<string, string>> = {
  ar: "تجربة|اختبار",
  bn: "ট্রায়াল|পরীক্ষা",
  ca: "prova",
  cs: "zkoušk",
  da: "prøve",
  de: "prüfung",
  el: "δοκιμασία",
  en: "trials?(?!\\p{L})",
  es: "prueba",
  fa: "آزمون",
  fi: "koettelemu|koe(?!\\p{L})",
  fil: "pagsubok|mag-trial",
  fr: "épreuve",
  gu: "ટ્રાયલ|કસોટી",
  he: "ניסיון|מבחן",
  hi: "ट्रायल|परीक्षा",
  hr: "kušnj",
  hu: "próbá",
  id: "uji coba|ujian",
  it: "prova",
  ja: "トライアル",
  kn: "ಟ್ರಯಲ್|ಪರೀಕ್ಷೆ",
  ko: "트라이얼",
  ml: "ട്രയൽ|പരീക്ഷണ",
  mr: "ट्रायल|परीक्षा",
  ms: "percubaan|ujian",
  nb: "prøve",
  nl: "proef",
  pa: "ਟ੍ਰਾਇਲ|ਪਰਖ",
  pl: "prób",
  pt: "prova",
  ro: "prob[ăe]",
  ru: "испытани",
  sk: "skúšk",
  sv: "prövning|prov(?!\\p{L})",
  sw: "jaribio",
  ta: "ட்ரையல்|சோதனை",
  te: "ట్రయల్|పరీక్ష",
  th: "การทดสอบ|บททดสอบ",
  tr: "deneme|sınav",
  uk: "випробуванн",
  ur: "آزمائش",
  vi: "thử thách",
  "zh-Hans": "试炼",
  "zh-Hant": "試煉",
};

/// (Typed with a joiner or without, in one code point or two, with either apostrophe: compared the same.)
const joined = (text: string) => text.normalize("NFC").replace(/[\u200b-\u200f\ufeff]/g, "");
const plain = (text: string) => joined(text).replace(/[’‘ʼ]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
const bare = (text: string) => plain(text).replace(/[\p{P}\s]+$/u, "");

const SENTENCES = new Set(Object.values(TRIAL_BUTTON_SENTENCES).map(bare));
/// (A word begins there: "prob" is not in "improbable". Scripts written without spaces have no such edge, and Arabic and Hebrew write "the" and
/// "for" onto the word.)
const SPACELESS = new Set(["ar", "he", "ja", "th", "zh-Hans", "zh-Hant"]);
const NAMES = Object.entries(TRIAL_NAMES).map(([language, words]) =>
  new RegExp(SPACELESS.has(language) ? `(?:${joined(words)})` : `(?<![\\p{L}\\p{M}])(?:${joined(words)})`, "iu")
);

/// Whether this message is the survival card's button.
export function isTrialButton(message: string): boolean {
  return SENTENCES.has(bare(message ?? ""));
}

/// Whether this message names a Trial, in any of the apps' languages.
export function namesTrial(message: string): boolean {
  const said = plain(message ?? "");
  return NAMES.some((name) => name.test(said));
}

/// Whether what a read called an order is a wish for a Trial instead. `act`: an id of the animal's own acts, or "other".
export function trialNotOrder(message: string, act: unknown): boolean {
  return isTrialButton(message) || (act === "other" && namesTrial(message));
}

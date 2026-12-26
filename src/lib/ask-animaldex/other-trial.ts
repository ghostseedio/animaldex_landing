/// "Can I have a different Trial?" in every language the apps speak.
///
/// An animal sets one new Trial a day at most, unless they ask for another (animal-reply-guards.ts, newStepAllowed). The
/// button "A different Trial" sends its sentence in the app's language, and that rule only knew seven of them: in the others
/// the animal named a new Trial while the old one stayed on the card. Each line: the words for "other", the words for the
/// Trial, as the apps write them (Powers.xcstrings); near each other, either way round, they ask for another one.
/// The app's server keeps the same file (AnimalDex, supabase/functions/_shared/other-trial.ts); change both together.
const OTHER_TRIAL: Record<string, readonly [other: string, trial: string]> = {
  ar: ["أخرى|اخرى|آخر|مختلفة|غيرها|جديدة", "تجربة"],
  bn: ["অন্য|আরেকটা|আলাদা|নতুন", "ট্রায়াল"],
  ca: ["altra|diferent|nova", "prova"],
  cs: ["jin(?:ou|á|é|ý)|další|nov(?:ou|á)", "zkoušk"],
  da: ["anden|andet|ny", "prøve"],
  de: ["andere|neue|nächste", "prüfung"],
  el: ["άλλη|διαφορετικ|νέα|καινούρια", "δοκιμασία"],
  en: ["different|another|other|new|easier|smaller|simpler", "trial"],
  es: ["otra|distinta|diferente|nueva", "prueba"],
  fa: ["دیگر|دیگه|متفاوت|جدید", "آزمون"],
  fi: ["toisen|toinen|eri|uuden|uusi", "koettelemu"],
  fil: ["ibang|iba|bagong", "pagsubok"],
  fr: ["autre|différente|nouvelle", "épreuve"],
  gu: ["બીજી|અલગ|નવી", "ટ્રાયલ"],
  he: ["אחר|אחרת|נוסף|חדש", "ניסיון"],
  hi: ["दूसरा|दूसरी|अलग|नया|और", "ट्रायल"],
  hr: ["drug|nov", "kušnj"],
  hu: ["másik|más|új", "próbá"],
  id: ["lain|berbeda|baru", "uji coba"],
  it: ["altra|diversa|nuova", "prova"],
  ja: ["別の|他の|ほかの|違う|新しい", "トライアル"],
  kn: ["ಬೇರೆ|ಇನ್ನೊಂದು|ಹೊಸ", "ಟ್ರಯಲ್"],
  ko: ["다른|새로운|새", "트라이얼"],
  ml: ["മറ്റൊരു|വേറെ|വേറൊരു|പുതിയ", "ട്രയൽ"],
  mr: ["दुसरी|दुसरा|वेगळी|नवी", "ट्रायल"],
  ms: ["lain|berbeza|baharu", "percubaan"],
  nb: ["annen|andre|ny", "prøve"],
  nl: ["andere|nieuwe", "proef"],
  pa: ["ਹੋਰ|ਦੂਜਾ|ਵੱਖਰਾ|ਨਵਾਂ", "ਟ੍ਰਾਇਲ"],
  pl: ["inn(?:ą|a|ej)|now(?:ą|a)", "prób"],
  pt: ["outra|diferente|nova", "prova"],
  ro: ["altă|alta|diferită|nouă", "prob"],
  ru: ["друго|ново", "испытани"],
  sk: ["in(?:ú|á|é)|ďalši|nov(?:ú|á)", "skúšk"],
  sv: ["annan|ny", "prövning"],
  sw: ["jingine|nyingine|tofauti|jipya", "jaribio"],
  ta: ["வேறொரு|வேறு|இன்னொரு|புதிய", "ட்ரையல்"],
  te: ["వేరే|మరో|కొత్త", "ట్రయల్"],
  th: ["อื่น|ใหม่", "การทดสอบ"],
  tr: ["başka|farklı|yeni", "deneme"],
  uk: ["інш|нов", "випробуванн"],
  ur: ["اور|دوسری|مختلف|نئی", "آزمائش"],
  vi: ["khác|mới", "thử thách"],
  zh: ["换|換|别的|別的|另|其他|新的", "试炼|試煉"],
};

/// How many characters may stand between the two.
const NEAR = 24;

/// (Typed with a joiner or without, in one code point or two: compared the same.)
const plain = (text: string) => text.normalize("NFC").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ");

const ASKS = Object.values(OTHER_TRIAL).map(([other, trial]) =>
  new RegExp(plain(`(?:${other}).{0,${NEAR}}?(?:${trial})|(?:${trial}).{0,${NEAR}}?(?:${other})`), "iu")
);

/// Whether this message asks for another Trial, in any of the apps' languages.
export function asksForOtherTrial(message: string): boolean {
  const said = plain(message);
  return ASKS.some((ask) => ask.test(said));
}

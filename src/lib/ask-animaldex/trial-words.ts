// Ported verbatim from the apps' supabase/functions/_shared/trial-words.ts.
/// "Trial" as the app writes it on the screen, by the language's English name (the request's language_name): the animal calls a Trial what the
/// buttons beside it call it. The words are the app's own translations.
const TRIAL_WORDS: Readonly<Record<string, string>> = {
  arabic: "التجربة",
  bengali: "ট্রায়াল",
  catalan: "Prova",
  croatian: "Kušnja",
  czech: "Zkouška",
  danish: "Prøve",
  dutch: "Proef",
  filipino: "Pagsubok",
  finnish: "Koettelemus",
  french: "Épreuve",
  german: "Prüfung",
  greek: "Δοκιμασία",
  gujarati: "ટ્રાયલ",
  hebrew: "ניסיון",
  hindi: "ट्रायल",
  hungarian: "Próba",
  indonesian: "Uji Coba",
  italian: "Prova",
  japanese: "トライアル",
  kannada: "ಟ್ರಯಲ್",
  korean: "트라이얼",
  malay: "Percubaan",
  malayalam: "ട്രയൽ",
  marathi: "ट्रायल",
  norwegian: "Prøve",
  persian: "آزمون",
  polish: "Próba",
  portuguese: "Prova",
  punjabi: "ਟ੍ਰਾਇਲ",
  romanian: "Probă",
  russian: "Испытание",
  slovak: "Skúška",
  spanish: "Prueba",
  swahili: "Jaribio",
  swedish: "Prövning",
  tagalog: "Pagsubok",
  tamil: "ட்ரையல்",
  telugu: "ట్రయల్",
  thai: "การทดสอบ",
  turkish: "Deneme",
  ukrainian: "Випробування",
  urdu: "آزمائش",
  vietnamese: "Thử thách",
};
const CHINESE = { simplified: "试炼", traditional: "試煉" };

/** The app's word for a Trial in this language; null for English, for none and for one the app is not in. */
export function trialWord(languageName: string | null | undefined): string | null {
  const name = languageName?.trim().toLowerCase() ?? "";
  if (/^(chinese|zh)/.test(name)) return /trad|hant|tw|hk|mo/.test(name) ? CHINESE.traditional : CHINESE.simplified;
  const first = name.split(/[\s(_-]/)[0];
  return Object.hasOwn(TRIAL_WORDS, first) ? TRIAL_WORDS[first] : null;
}

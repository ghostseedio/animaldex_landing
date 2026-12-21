/**
 * The caption toggle's two words in the 45 app languages (the same strings as iOS and Android): the button's accessible
 * name is the action it does. A separate file so a page that never shows a captioned clip never loads it
 * (`clip-captions.tsx` imports it only once a clip has captions).
 */

export type ArkClipCaptionWords = {captionsOn: string; captionsOff: string};

export const ARK_CLIP_CAPTION_WORDS: Record<string, ArkClipCaptionWords> = {
    en: {captionsOn: "Turn captions on", captionsOff: "Turn captions off"},
    id: {captionsOn: "Aktifkan subtitel", captionsOff: "Matikan subtitel"},
    ar: {captionsOn: "تشغيل الترجمة", captionsOff: "إيقاف الترجمة"},
    bn: {captionsOn: "ক্যাপশন চালু করুন", captionsOff: "ক্যাপশন বন্ধ করুন"},
    ca: {captionsOn: "Activa els subtítols", captionsOff: "Desactiva els subtítols"},
    cs: {captionsOn: "Zapnout titulky", captionsOff: "Vypnout titulky"},
    da: {captionsOn: "Slå undertekster til", captionsOff: "Slå undertekster fra"},
    de: {captionsOn: "Untertitel einschalten", captionsOff: "Untertitel ausschalten"},
    el: {captionsOn: "Ενεργοποίηση υποτίτλων", captionsOff: "Απενεργοποίηση υποτίτλων"},
    es: {captionsOn: "Activar subtítulos", captionsOff: "Desactivar subtítulos"},
    fa: {captionsOn: "روشن کردن زیرنویس", captionsOff: "خاموش کردن زیرنویس"},
    fi: {captionsOn: "Ota tekstitys käyttöön", captionsOff: "Poista tekstitys käytöstä"},
    fil: {captionsOn: "I-on ang mga caption", captionsOff: "I-off ang mga caption"},
    fr: {captionsOn: "Activer les sous-titres", captionsOff: "Désactiver les sous-titres"},
    gu: {captionsOn: "કૅપ્શન ચાલુ કરો", captionsOff: "કૅપ્શન બંધ કરો"},
    he: {captionsOn: "הפעלת כתוביות", captionsOff: "כיבוי כתוביות"},
    hi: {captionsOn: "कैप्शन चालू करें", captionsOff: "कैप्शन बंद करें"},
    hr: {captionsOn: "Uključi titlove", captionsOff: "Isključi titlove"},
    hu: {captionsOn: "Feliratok bekapcsolása", captionsOff: "Feliratok kikapcsolása"},
    it: {captionsOn: "Attiva i sottotitoli", captionsOff: "Disattiva i sottotitoli"},
    ja: {captionsOn: "字幕をオンにする", captionsOff: "字幕をオフにする"},
    kn: {captionsOn: "ಉಪಶೀರ್ಷಿಕೆಗಳನ್ನು ಆನ್ ಮಾಡಿ", captionsOff: "ಉಪಶೀರ್ಷಿಕೆಗಳನ್ನು ಆಫ್ ಮಾಡಿ"},
    ko: {captionsOn: "자막 켜기", captionsOff: "자막 끄기"},
    ml: {captionsOn: "ക്യാപ്ഷനുകൾ ഓണാക്കുക", captionsOff: "ക്യാപ്ഷനുകൾ ഓഫാക്കുക"},
    mr: {captionsOn: "कॅप्शन चालू करा", captionsOff: "कॅप्शन बंद करा"},
    ms: {captionsOn: "Hidupkan sari kata", captionsOff: "Matikan sari kata"},
    nb: {captionsOn: "Slå på teksting", captionsOff: "Slå av teksting"},
    nl: {captionsOn: "Ondertitels aanzetten", captionsOff: "Ondertitels uitzetten"},
    pa: {captionsOn: "ਕੈਪਸ਼ਨ ਚਾਲੂ ਕਰੋ", captionsOff: "ਕੈਪਸ਼ਨ ਬੰਦ ਕਰੋ"},
    pl: {captionsOn: "Włącz napisy", captionsOff: "Wyłącz napisy"},
    pt: {captionsOn: "Ativar legendas", captionsOff: "Desativar legendas"},
    ro: {captionsOn: "Activează subtitrările", captionsOff: "Dezactivează subtitrările"},
    ru: {captionsOn: "Включить субтитры", captionsOff: "Выключить субтитры"},
    sk: {captionsOn: "Zapnúť titulky", captionsOff: "Vypnúť titulky"},
    sv: {captionsOn: "Slå på undertexter", captionsOff: "Stäng av undertexter"},
    sw: {captionsOn: "Washa manukuu", captionsOff: "Zima manukuu"},
    ta: {captionsOn: "வசனங்களை இயக்கு", captionsOff: "வசனங்களை அணை"},
    te: {captionsOn: "క్యాప్షన్‌లను ఆన్ చేయండి", captionsOff: "క్యాప్షన్‌లను ఆఫ్ చేయండి"},
    th: {captionsOn: "เปิดคำบรรยาย", captionsOff: "ปิดคำบรรยาย"},
    tr: {captionsOn: "Altyazıyı aç", captionsOff: "Altyazıyı kapat"},
    uk: {captionsOn: "Увімкнути субтитри", captionsOff: "Вимкнути субтитри"},
    ur: {captionsOn: "کیپشنز آن کریں", captionsOff: "کیپشنز آف کریں"},
    vi: {captionsOn: "Bật phụ đề", captionsOff: "Tắt phụ đề"},
    "zh-Hans": {captionsOn: "开启字幕", captionsOff: "关闭字幕"},
    "zh-Hant": {captionsOn: "開啟字幕", captionsOff: "關閉字幕"}
};

/** A language's words: the exact locale, else its language, else Chinese by script/region, else English. */
export function arkClipCaptionWordsFor(locale: string | null | undefined): ArkClipCaptionWords {
    const tag = (locale ?? "en").replace("_", "-");
    const exact = ARK_CLIP_CAPTION_WORDS[tag];
    if (exact) return exact;
    const [language, ...rest] = tag.split("-");
    if (language.toLowerCase() === "zh") {
        const traditional = rest.some((part) => /^(hant|tw|hk|mo)$/i.test(part));
        return ARK_CLIP_CAPTION_WORDS[traditional ? "zh-Hant" : "zh-Hans"];
    }
    return ARK_CLIP_CAPTION_WORDS[language.toLowerCase()] ?? ARK_CLIP_CAPTION_WORDS.en;
}

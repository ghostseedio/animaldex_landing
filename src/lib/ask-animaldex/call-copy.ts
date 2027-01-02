/**
 * What the call screen says, in the site's two languages. The iOS call's
 * strings (AnimalVoiceCallView.swift), with the web's own wording only where
 * the app's points at a phone's Settings. Also the chat's dictation (UX pass,
 * DECISIONS section 9): the mic in the message bar, which only dictates; the
 * call has its own button, "Call {animal}".
 */

import {AI_LINE_WORDS} from "@/lib/ask-animaldex/ai-line";

export type CallCopy = {
    /** Always on the call's screen, in small grey text: the replies are AI-generated. */
    aiNotice: string;
    talkTo: string;
    endCall: string;
    live: string;
    hideCaptions: string;
    showCaptions: string;
    cantBeShown: string;
    you: string;
    sayHello: string;
    mute: string;
    unmute: string;
    interrupt: string;
    sendNow: string;
    microphone: string;
    muted: string;
    connecting: string;
    /** The connection dropped and the call is bringing it back. */
    reconnecting: string;
    listening: string;
    tapToSend: string;
    thinking: string;
    tapToInterrupt: string;
    voiceUsedUp: string;
    allowMicrophone: string;
    microphoneUnavailable: string;
    recognitionStopped: string;
    ellipsis: string;
    /** The chat header's call button. */
    call: string;
    /** The message bar's mic: dictation only. */
    dictate: string;
    stopDictating: string;
    cancelDictation: string;
    /** One line above the browser's microphone ask, the first time. */
    dictationPrimer: string;
    dictationDenied: string;
    dictationFailed: string;
    transcribing: string;
    /** WEB-ARK-VOICE: voice mode's way out to the keyboard ("Type instead"), and why it is offered when the microphone is off. */
    typeInstead: string;
    /** The microphone is off for this site: the call stops and the text bar takes over (names the animal). */
    micOffTypeNote: string;
    /** Signed out, the animal says this one line; then the way in and the quiet way out. */
    signInLine: string;
    signIn: string;
    keepTyping: string;
    /** Back from signing in, where the browser wants a press before there is sound. */
    startTalkingLine: string;
    startTalking: string;
};

const EN: CallCopy = {
    aiNotice: AI_LINE_WORDS.English.notice,
    talkTo: "Talk to {animal}",
    endCall: "End call",
    live: "Live · {clock}",
    hideCaptions: "Hide captions",
    showCaptions: "Show captions",
    cantBeShown: "{animal} can't be shown right now.",
    you: "You",
    sayHello: "Say hello to {animal}",
    mute: "Mute",
    unmute: "Unmute",
    interrupt: "Interrupt",
    sendNow: "Send now",
    microphone: "Microphone",
    muted: "Muted",
    connecting: "Connecting…",
    reconnecting: "Reconnecting…",
    listening: "Listening",
    tapToSend: "Tap to send",
    thinking: "{animal} is thinking",
    tapToInterrupt: "Tap to interrupt",
    voiceUsedUp: "That's today's voice replies used.",
    allowMicrophone: "Allow the microphone for this site to call.",
    microphoneUnavailable: "The microphone is not available right now.",
    recognitionStopped: "Speech recognition stopped. Try calling again.",
    ellipsis: "…",
    call: "Call {animal}",
    dictate: "Dictate",
    stopDictating: "Stop dictating",
    cancelDictation: "Cancel dictation",
    dictationPrimer: "Let {name} hear you: AnimalDex uses speech recognition to turn your voice into text.",
    dictationDenied: "The microphone is off for this site. Turn it on in your browser's site settings to dictate.",
    dictationFailed: "Couldn't hear that. Try again.",
    transcribing: "Turning your words into text…",
    typeInstead: "Type instead",
    micOffTypeNote: "The microphone is off for this site, so voice mode can't hear you. You can type to {animal} instead.",
    signInLine: "Sign in and we can talk out loud.",
    signIn: "Sign in",
    keepTyping: "Keep typing",
    startTalkingLine: "I'm here. Let's talk.",
    startTalking: "Start talking"
};

const ID: CallCopy = {
    aiNotice: AI_LINE_WORDS.Indonesian.notice,
    talkTo: "Bicara dengan {animal}",
    endCall: "Akhiri panggilan",
    live: "Langsung · {clock}",
    hideCaptions: "Sembunyikan teks",
    showCaptions: "Tampilkan teks",
    cantBeShown: "{animal} tidak bisa ditampilkan sekarang.",
    you: "Kamu",
    sayHello: "Sapa {animal}",
    mute: "Bisukan",
    unmute: "Bunyikan",
    interrupt: "Sela",
    sendNow: "Kirim sekarang",
    microphone: "Mikrofon",
    muted: "Dibisukan",
    connecting: "Menghubungkan…",
    reconnecting: "Menghubungkan ulang…",
    listening: "Mendengarkan",
    tapToSend: "Ketuk untuk mengirim",
    thinking: "{animal} sedang berpikir",
    tapToInterrupt: "Ketuk untuk menyela",
    voiceUsedUp: "Balasan suara hari ini sudah habis.",
    allowMicrophone: "Izinkan mikrofon untuk situs ini agar bisa menelepon.",
    microphoneUnavailable: "Mikrofon tidak tersedia saat ini.",
    recognitionStopped: "Pengenalan suara berhenti. Coba telepon lagi.",
    ellipsis: "…",
    call: "Telepon {animal}",
    dictate: "Dikte",
    stopDictating: "Berhenti mendikte",
    cancelDictation: "Batalkan dikte",
    dictationPrimer: "Biarkan {name} mendengarmu: AnimalDex memakai pengenalan suara untuk mengubah suaramu menjadi teks.",
    dictationDenied: "Mikrofon mati untuk situs ini. Nyalakan di pengaturan situs browsermu untuk mendikte.",
    dictationFailed: "Suaramu tidak terdengar. Coba lagi.",
    transcribing: "Mengubah kata-katamu menjadi teks…",
    typeInstead: "Ketik saja",
    micOffTypeNote: "Mikrofon mati untuk situs ini, jadi mode suara tidak bisa mendengarmu. Kamu bisa mengetik ke {animal}.",
    signInLine: "Masuk dulu, lalu kita bisa bicara langsung.",
    signIn: "Masuk",
    keepTyping: "Lanjut mengetik",
    startTalkingLine: "Aku di sini. Ayo bicara.",
    startTalking: "Mulai bicara"
};

export function callCopy(locale: string): CallCopy {
    return locale.toLowerCase().startsWith("id") ? ID : EN;
}

/**
 * The call's words for a reader of any of the Ark's 45 languages (WEB-ARK-VOICE): the site's own two (`callCopy`) with the Ark's
 * locale file's `ark.bubbles.call` laid over them, key by key (the apps' call strings, from the iOS catalog, where the app
 * has them). A key the locale lacks stays in English (Indonesian for Indonesian).
 */
export function callCopyWith(locale: string, own: Partial<CallCopy> | null | undefined): CallCopy {
    const base = callCopy(locale);
    if (!own || typeof own !== "object") return base;
    const out: CallCopy = {...base};
    for (const key of Object.keys(base) as Array<keyof CallCopy>) {
        const value = own[key];
        if (typeof value === "string" && value.trim()) out[key] = value;
    }
    // Not in that language yet: its own "Connecting…" rather than an English word.
    if (!own.reconnecting?.trim() && own.connecting?.trim()) out.reconnecting = own.connecting;
    return out;
}

/** The recognizer's language for the site's locale: the reader's own English where they read in English. */
export function callSpeechLanguage(locale: string): string {
    if (locale.toLowerCase().startsWith("id")) return "id-ID";
    const own = typeof navigator !== "undefined" ? navigator.language : "";
    return /^en(-|$)/i.test(own) ? own : "en-US";
}

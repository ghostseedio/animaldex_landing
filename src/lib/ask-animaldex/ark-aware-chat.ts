/**
 * ARK-AWARE in the web chat (the apps' lane ARK-AWARE; the edge's `awareTextsFor` in generate-applied-insight): the few words the chat's
 * aware chips need ("on the left", "I'll lead you closer", "I'll guide you round it"), in the person's language from `server_texts`
 * (English from the twin's own table where missing). The pointing and negotiation steps themselves are the byte-for-byte twin in
 * `ark-aware/chat.ts`; this file is only the web's one read around them.
 */

import {AWARE_CHAT_KEYS} from "@/lib/ask-animaldex/ark-aware/chat";

type Rpc = {rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{data: unknown}>};

/** The chips' words for this person's language; `{}` on any failure (the twin then says them in English). */
export async function awareTextsFor(admin: unknown, userId: string): Promise<Record<string, string>> {
    try {
        const {data} = await (admin as Rpc).rpc("server_texts", {p_user: userId, p_keys: AWARE_CHAT_KEYS});
        const texts = data && typeof data === "object" ? (data as {texts?: Record<string, unknown>}).texts : null;
        const out: Record<string, string> = {};
        if (texts) for (const key of AWARE_CHAT_KEYS) if (typeof texts[key] === "string") out[key] = texts[key] as string;
        return out;
    } catch {
        return {};
    }
}

/* The labels a chart prints, in the reader's app language (I18N-AUDIT, 2026-12-19): "Speed", "faster than 87% of animals", "My kind
 * aboard" were English whatever the language. The words are `chart.*` rows of public.server_strings (English and the 44 app languages),
 * read once per chart turn through `server_texts_for_locale`; any miss (no admin client, an older database, a bad answer) is English,
 * key by key, so a chart is never blocked on a translation. Twin of AnimalDex supabase/functions/_shared/animal-chart.ts's words. */

import {CHART_WORD_KEYS, CHART_WORDS_EN, chartWordsFrom, type ChartWords} from "@/lib/ask-animaldex/data-chart";

type AdminRpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

/** An app language code the server can use ("de", "pt-BR", "zh-Hans"), or null for English / anything else. */
export function chartLocaleCode(locale: unknown): string | null {
    if (typeof locale !== "string") return null;
    const code = locale.trim().replace(/_/g, "-");
    if (!/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(code)) return null;
    return code.toLowerCase().startsWith("en") ? null : code;
}

export async function chartWordsForLocale(admin: AdminRpc | null | undefined, locale: unknown): Promise<ChartWords> {
    const code = chartLocaleCode(locale);
    if (!admin || !code) return CHART_WORDS_EN;
    try {
        const {data, error} = await admin.rpc("server_texts_for_locale", {p_locale: code, p_keys: Object.values(CHART_WORD_KEYS)});
        const texts = !error && data && typeof data === "object" ? (data as {texts?: unknown}).texts : null;
        return chartWordsFrom(texts && typeof texts === "object" ? texts as Record<string, unknown> : null);
    } catch {
        return CHART_WORDS_EN;
    }
}

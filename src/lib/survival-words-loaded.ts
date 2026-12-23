/**
 * Survival's words in the Ark's other languages (the apps' 45, `lib/ark-languages.ts`): one file each in
 * `data/survival-words/`, fetched only when an Ark page speaks it. Until it arrives, and for the site's own en and id,
 * `survivalWords` and `survival36Words` answer from their own modules.
 */
import {arkLanguage, type ArkLanguage} from "@/lib/ark-languages";
import type {SurvivalWords} from "@/lib/survival-words";
import type {Survival36Words} from "@/lib/survival-36-words";

export type SurvivalLanguageFile = {w: SurvivalWords; m: Partial<Survival36Words>};

const loaded = new Map<ArkLanguage, SurvivalLanguageFile>();

export function loadedSurvivalWords(locale: string | null | undefined): SurvivalLanguageFile | null {
    const code = arkLanguage(locale);
    return (code && loaded.get(code)) || null;
}

export async function loadSurvivalWords(locale: string | null | undefined): Promise<void> {
    const code = arkLanguage(locale);
    if (!code || code === "en" || code === "id" || loaded.has(code)) return;
    try {
        const file = await import(`@/data/survival-words/${code}.json`);
        loaded.set(code, (file.default ?? file) as SurvivalLanguageFile);
    } catch (error) {
        console.warn(`[survival] no words for ${code}; English is shown`, error);
    }
}

import 'server-only';
import {arkWeekIsOn} from "@/lib/ark-week/on";

type Messages = Record<string, any>;

/** What `arkWeekOver` says in the place of the same key, with the weekly Ark: the sentences that told the Ark of before. */
function over(messages: Messages, changed: Messages): Messages {
    return Object.fromEntries(Object.entries(messages).map(([key, value]) => {
        const said = changed[key];
        if (said === undefined) return [key, value];
        return [key, typeof said === "object" && typeof value === "object" ? over(value, said) : said];
    }));
}

const told = new Map<string, Messages>();

export async function loadLocaleMessages(locale: string) {
    const localeFile = await import(`../data/locales/${locale}.json`);
    const messages = localeFile.default as Messages;
    // (Nothing is asked here: a page whose words change asks `loadArkWeek` before it reads them, and is renewed with the switch.)
    if (!arkWeekIsOn() || !messages.arkWeekOver) return messages;
    let week = told.get(locale);
    if (!week) told.set(locale, week = over(messages, messages.arkWeekOver));
    return week;
}

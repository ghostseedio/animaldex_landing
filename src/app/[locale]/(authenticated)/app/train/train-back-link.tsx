import Link from "@/app/[locale]/_components/link";
import AppIcon from "@/app/[locale]/(authenticated)/app/_components/app-icon";
import {fillSettingsWords, settingsWords} from "@/lib/settings-words";
import {joinedWords} from "@/loaders/app-page-title";
import {loadLocaleMessages} from "@/loaders/locale";

/**
 * Back to the page above: the Profile from the Wild Profile, the Collection from the packs. `name` is the path of that page's
 * name among the page's words. Called as a function (`{await trainBackLink(…)}`): it reads the words itself.
 */
export default async function trainBackLink(locale: string, href: string, name: string) {
    const [messages, label] = await Promise.all([loadLocaleMessages(locale).catch(() => null), joinedWords(locale, name)]);
    if (!label) return null;
    return (
        <Link href={href} aria-label={fillSettingsWords(settingsWords(messages?.appSettings).backTo, {label})} className="inline-flex min-h-10 items-center gap-[5px] px-2 text-sm font-bold text-primary-200 transition hover:bg-white/[0.04] hover:text-primary-100">
            <AppIcon name="back" className="h-3.5 w-3.5 stroke-[2.2]" />
            {label}
        </Link>
    );
}

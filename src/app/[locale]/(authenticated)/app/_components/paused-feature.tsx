import {AppPage, AppSecondaryLink} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import {appShellWords} from "@/lib/app-shell-words";
import {loadLocaleMessages} from "@/loaders/locale";
import {joinedWords} from "@/loaders/app-page-title";

/**
 * iOS `FeaturePause`: a link or a push straight into a paused feature says "Not available right now" (shared SPEC section 3.2).
 * The app says it over the screen the person is on; here it is the whole page, so it names the feature and leads on.
 * `title`: the path of the feature's name among the page's words, as `pageTitle` takes it.
 */
export default async function pausedFeature(locale: string, title: string) {
    const [messages, name] = await Promise.all([loadLocaleMessages(locale).catch(() => null), joinedWords(locale, title)]);
    const words = appShellWords(messages?.appShell);
    return (
        <AppPage>
            <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 text-center">
                <h1 className="font-display text-2xl font-bold text-white">{name ?? words.pausedTitle}</h1>
                {name ? <p className="mt-2 text-[17px] text-white/70">{words.pausedTitle}</p> : null}
                <AppSecondaryLink href="/app/collection" className="mt-6">{words.pausedCollection}</AppSecondaryLink>
            </div>
        </AppPage>
    );
}

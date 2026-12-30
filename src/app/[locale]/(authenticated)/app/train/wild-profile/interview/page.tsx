import {AppPageHeader} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import trainBackLink from "@/app/[locale]/(authenticated)/app/train/train-back-link";
import {pageTitle} from "@/loaders/app-page-title";
import {getScopedTranslator} from "@/loaders/translation";
import {WILD_PROFILE_INTERVIEW_LABEL_KEYS, type WildProfileInterviewLabels} from "@/lib/wild-profile-interview-types";
import WildProfileInterview from "./wild-profile-interview";

export const generateMetadata = pageTitle("wildProfile.interviewTitle");

// /app/train is a protected prefix: the middleware sends anonymous visitors to
// /account?next=/app/train/wild-profile/interview and back here after sign-in.
export default async function WildProfileInterviewPage({params}: {params: {locale: string}}) {
    const t = await getScopedTranslator(params.locale, "wildProfile");
    // Client components take their copy as props in this codebase.
    const labels = Object.fromEntries(
        WILD_PROFILE_INTERVIEW_LABEL_KEYS.map((key) => [key, t(`interview.${key}`)])
    ) as WildProfileInterviewLabels;
    labels.privacyNote = t("privacyNote");
    // iOS `TalkLockedBar`: the line and Continue while Talk's gate is closed.
    const askT = await getScopedTranslator(params.locale, "askAnimalDex");
    labels.lockedLine = askT("lockedLine");
    labels.lockedContinue = askT("ageContinue");
    return (
        <div className="mx-auto max-w-3xl space-y-6">
            <div>
                {await trainBackLink(params.locale, "/app/train/wild-profile", "wildProfile.title")}
                <div className="mt-5">
                    <AppPageHeader
                        eyebrow={t("eyebrow")}
                        title={t("title")}
                        description={t("interviewDescription")}
                    />
                </div>
            </div>
            <WildProfileInterview locale={params.locale} labels={labels} />
        </div>
    );
}

import {AppProgress, AppSectionTitle, AppSurface} from "@/app/[locale]/(authenticated)/app/_components/app-ui";
import {loadAppFeatureFlags} from "@/data/app-feature-flags";
import {isAppFeatureOn} from "@/lib/app-feature-flags";
import {getAppSponsoredCampaigns, type AppSponsoredCampaign} from "@/data/authenticated-app";
import {loadLocaleMessages} from "@/loaders/locale";
import {getAppDateLocale} from "@/lib/app-dates";
import {appShellWords, type AppShellWords} from "@/lib/app-shell-words";
import {formatEarningsMinor} from "@/lib/earnings";
import {fillPluralWords} from "@/lib/plural-words";

type EventText = {words: AppShellWords; locale: string};

function campaignObjective(campaign: AppSponsoredCampaign, {words, locale}: EventText) {
    const goal = campaign.objectiveType === "unique_indexed_entries"
        ? words.eventGoalKinds
        : campaign.objectiveType === "active_capture_days" ? words.eventGoalDays : words.eventGoalAnimals;
    return fillPluralWords(goal, {n: campaign.targetCount}, locale);
}

function campaignReward(campaign: AppSponsoredCampaign, {words, locale}: EventText) {
    const cash = campaign.cashReward
        ? formatEarningsMinor(campaign.cashReward.amountMinor, campaign.cashReward.currencyCode, getAppDateLocale(locale))
        : null;
    const achievement = campaign.reward?.title ?? null;
    if (cash && achievement) return `${cash} + ${achievement}`;
    return cash ?? achievement ?? words.eventAchievement;
}

/** The event window is over, even if the server status has not ticked to completed yet. */
function isPastCampaign(campaign: AppSponsoredCampaign, now = Date.now()) {
    if (campaign.status === "completed" || campaign.status === "archived") return true;
    if (campaign.status === "scheduled" || campaign.status === "live") {
        const end = Date.parse(campaign.endsAt);
        return Number.isFinite(end) && end <= now;
    }
    return false;
}

function participantIsComplete(campaign: AppSponsoredCampaign) {
    return campaign.participant?.status === "completed" || campaign.participant?.status === "rewarded";
}

/** A finished personal run stays "Completed"; a closed window is "Ended". Nothing for a state people have no word for. */
function campaignStatus(campaign: AppSponsoredCampaign, words: AppShellWords) {
    if (participantIsComplete(campaign)) return words.eventCompleted;
    if (isPastCampaign(campaign)) return words.eventOver;
    if (campaign.status === "live") return words.eventLive;
    if (campaign.status === "scheduled") return words.eventUpcoming;
    return null;
}

function timeRemaining(campaign: AppSponsoredCampaign, {words, locale}: EventText, now = Date.now()) {
    const remaining = Date.parse(campaign.endsAt) - now;
    if (!Number.isFinite(remaining) || remaining <= 0) return null;
    const days = Math.floor(remaining / 86_400_000);
    if (days >= 1) return fillPluralWords(words.eventDaysLeft, {n: days}, locale);
    const hours = Math.floor(remaining / 3_600_000);
    if (hours >= 2) return fillPluralWords(words.eventHoursLeft, {n: hours}, locale);
    return fillPluralWords(words.eventMinutesLeft, {n: Math.max(1, Math.floor(remaining / 60_000))}, locale);
}

function campaignWindow(campaign: AppSponsoredCampaign, locale: string) {
    const start = new Date(campaign.startsAt);
    const end = new Date(campaign.endsAt);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end < start) return null;
    return new Intl.DateTimeFormat(getAppDateLocale(locale), {month: "short", day: "numeric", timeZone: campaign.timezoneIdentifier || "UTC"}).formatRange(start, end);
}

function SponsoredCampaignCard({campaign, words, locale}: {campaign: AppSponsoredCampaign} & EventText) {
    const progress = Math.max(0, campaign.participant?.progressCount ?? 0);
    const percent = Math.round(progress / Math.max(1, campaign.targetCount) * 100);
    const presentedBy = campaign.presenterName?.trim() || null;
    const isPast = isPastCampaign(campaign);
    const emphasised = campaign.status === "live" && !isPast && !participantIsComplete(campaign);
    const remaining = isPast ? null : timeRemaining(campaign, {words, locale});
    const status = campaignStatus(campaign, words);
    const dates = campaignWindow(campaign, locale);
    const left = Math.max(0, campaign.targetCount - progress);

    return (
        <AppSurface padding={false} className={`overflow-hidden ${isPast ? "opacity-[0.78]" : ""}`}>
            {campaign.thumbnailUrl ? (
                <div className="relative h-44 bg-white/[0.04]">
                    <img src={campaign.thumbnailUrl} alt={campaign.thumbnailAltText ?? ""} className="h-full w-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/30" />
                    <div className="absolute left-4 top-4 flex flex-wrap gap-2">
                        {status ? <span className={`rounded-full px-3 py-1 text-[0.65rem] font-black ${emphasised ? "bg-primary-400 text-black" : "bg-black/70 text-white/80"}`}>{status}</span> : null}
                        {campaign.sponsorOrganizationId ? <span className="rounded-full bg-black/70 px-3 py-1 text-[0.65rem] font-black text-white">{words.eventSponsored}</span> : null}
                        {remaining ? <span className="rounded-full bg-black/70 px-3 py-1 text-[0.65rem] font-black text-white/80">{remaining}</span> : null}
                    </div>
                </div>
            ) : null}
            <div className="p-5">
                <div className="flex flex-wrap items-center gap-2">
                    {!campaign.thumbnailUrl && status ? <span className={`rounded-full px-3 py-1 text-[0.65rem] font-black ${emphasised ? "bg-primary-400 text-black" : "bg-white/[0.08] text-white/80"}`}>{status}</span> : null}
                    {!campaign.thumbnailUrl && remaining ? <span className="text-xs font-bold text-white/35">{remaining}</span> : null}
                    {campaign.sponsorOrganizationId && presentedBy ? (
                        <span className="rounded-full bg-white/[0.06] px-3 py-1 text-[0.65rem] font-black text-white/65">{words.eventPresentedBy.replace("{name}", presentedBy)}</span>
                    ) : (
                        <span className="rounded-full bg-white/[0.06] px-3 py-1 text-[0.65rem] font-black text-white/65">{words.eventByAnimalDex}</span>
                    )}
                    {dates ? <span className="text-xs font-bold text-white/35">{dates}</span> : null}
                </div>
                <h3 className="mt-4 font-display text-2xl font-bold text-white">{campaign.title}</h3>
                <p className="mt-2 text-sm leading-6 text-white/50">{campaign.publicSummary || campaign.description}</p>
                <div className="mt-5">
                    <AppProgress value={percent} accent={campaign.participant ? "green" : "violet"} />
                    <div className="mt-2 flex justify-between text-xs font-bold text-white/35">
                        <span>{progress} / {campaign.targetCount}</span>
                        <span>{campaignObjective(campaign, {words, locale})}</span>
                    </div>
                    {isPast && !participantIsComplete(campaign) ? (
                        <p className="mt-2 text-xs font-bold text-white/45">{words.eventEnded}</p>
                    ) : !isPast && campaign.participant && left > 0 ? (
                        <p className="mt-2 text-xs font-bold text-white/45">{fillPluralWords(words.eventMoreToGo, {n: left}, locale)}</p>
                    ) : null}
                </div>
                <div className="mt-4 border border-amber-300/15 bg-amber-300/[0.06] p-3">
                    <p className="text-[0.62rem] font-black uppercase tracking-[0.16em] text-amber-200/70">{words.eventReward}</p>
                    <p className="mt-1 text-sm font-bold text-amber-100">{campaignReward(campaign, {words, locale})}</p>
                    {campaign.cashReward ? <p className="mt-1 text-xs text-amber-100/45">{fillPluralWords(words.eventCashLeft, {n: campaign.cashReward.remainingRecipients}, locale)}</p> : null}
                </div>
                <p className="mt-4 text-xs leading-5 text-white/30">{words.eventAppleDisclaimer}</p>
            </div>
        </AppSurface>
    );
}

/**
 * Events (sponsored campaigns), only while they are on (shared SPEC section 3.2). iOS has no Events on Missions at all; the web
 * keeps its one door, after the board. It is read on the server inside its own Suspense, so the board never waits for it.
 */
export default async function MissionEvents({locale}: {locale: string}) {
    const [flags, messages] = await Promise.all([
        loadAppFeatureFlags(),
        loadLocaleMessages(locale).catch(() => null)
    ]);
    if (!isAppFeatureOn(flags, "sponsored_challenges")) return null;
    const sponsoredCampaigns = await getAppSponsoredCampaigns();
    const words = appShellWords(messages?.appShell);
    const liveCampaigns = sponsoredCampaigns.filter((campaign) => !isPastCampaign(campaign));
    const pastCampaigns = sponsoredCampaigns
        .filter((campaign) => isPastCampaign(campaign))
        .sort((left, right) => Date.parse(right.endsAt) - Date.parse(left.endsAt));

    return (
        <div id="events" className="mx-auto w-full max-w-xl scroll-mt-24 space-y-8">
            {liveCampaigns.length ? (
                <section className="space-y-4">
                    <AppSectionTitle icon="arena" title={words.events} detail={words.eventsDetail} />
                    <div className="grid gap-4">
                        {liveCampaigns.map((campaign) => <SponsoredCampaignCard key={campaign.id} campaign={campaign} words={words} locale={locale} />)}
                    </div>
                </section>
            ) : (
                <section className="space-y-3">
                    <AppSectionTitle icon="arena" title={words.events} detail={words.eventsDetail} />
                    <p className="text-sm text-white/45">{pastCampaigns.length ? words.eventsNoneLive : words.eventsNone}</p>
                </section>
            )}

            {/* Events whose window has closed, kept out of the live list. */}
            {pastCampaigns.length ? (
                <section className="space-y-4">
                    <AppSectionTitle icon="arena" title={words.pastEvents} detail={words.pastEventsDetail} />
                    <div className="grid gap-4">
                        {pastCampaigns.map((campaign) => <SponsoredCampaignCard key={campaign.id} campaign={campaign} words={words} locale={locale} />)}
                    </div>
                </section>
            ) : null}
        </div>
    );
}

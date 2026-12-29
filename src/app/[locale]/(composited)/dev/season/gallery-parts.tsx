"use client";

/** DEV ONLY (see page.tsx): the season in the rest of the app, each time in the app's own pieces, and the picture that is shared. */

import {useEffect, useState} from "react";
import {useAppShellChrome} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import DiscoverHome from "@/app/[locale]/(authenticated)/app/discover-home";
import NotificationsClient from "@/app/[locale]/(authenticated)/app/notifications/notifications-client";
import ProfileOwnTopBar from "@/app/[locale]/(composited)/u/[handle]/profile-app-rows";
import {CaptureRevealFlow} from "@/components/animal-detail/capture-reveal/capture-reveal";
import TalkStatus from "@/components/ask-animaldex/talk-status";
import {LEVEL_UP_EVENT} from "@/components/card-level/use-card-level-seen";
import SeasonPlace from "@/components/season/season-gate";
import {seasonWriting} from "@/components/season/season-parts";
import {seasonPicture, type SeasonResult} from "@/components/season/season-share";
import type {AppNotification} from "@/data/authenticated-app";
import type {DiscoverCollectorItem} from "@/data/discover-collectors";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";
import {notificationWords} from "@/lib/notification-words";
import type {SeasonWords} from "@/lib/season-words";
import {getSpeciesImageRoute} from "@/lib/species-image-public";

/** The made-up cat's card. */
const CARD = "3c949bc5-0000-4000-8000-000000000051";
const nothing = () => undefined;

/** The lines, one under the other: the row on a card, the row in Profile's menu, Talk's status. */
export function SeasonLines({language}: {language: string}) {
    const {companionWords} = useAppShellChrome();
    const words = (companionWords ?? COMPANION_WORDS_EN).ark;
    return (
        <div className="mx-auto max-w-xl pb-72" data-testid="season-gallery-part">
            <section className="border border-white/[0.08] bg-[#090909]">
                <header className="border-b border-white/[0.08] px-5 pb-4 pt-5">
                    <h1 className="font-display text-3xl font-bold text-white">Biscuit</h1>
                    <p className="mt-1 text-lg font-semibold text-white/80">Domestic Cat</p>
                </header>
                <SeasonPlace at="card" captureId={CARD} />
                <p className="px-5 py-5 text-white/40">…</p>
            </section>
            <div className="py-8">
                <TalkStatus status={{lesson: {done: 2, of: 5, mastered: false, parts: [true, true, false, false, false]}, ark: null}} growth={{level: null, earned: null}} words={words} locale={language} lessonLine={null} onArk={nothing} />
            </div>
            <ProfileOwnTopBar localePrefix={language === "id" ? "/id" : ""} settingsLabel="Settings and activity" locale={language} />
        </div>
    );
}

/** The app's own list of notices, with the season's in the words of its server, and another one of the system's. */
export function SeasonBell({language}: {language: string}) {
    const notice = (n: number, sourceKey: string, serverTitle: string, serverBody: string): AppNotification => ({
        id: `00000000-0000-4000-8000-00000000000${n}`, captureId: null, actorUserId: null, actorDisplayName: null, actorUsername: null, tradeOfferId: null, creditOfferId: null,
        comparisonSlug: null, campaignId: null, challengeId: null, eventType: "system_message", likeCount: null, endorsedStat: null, giftSlug: null, subjectAnimalName: null,
        subjectAnimalDexNumber: null, sourceKey, serverTitle, serverBody, createdAt: new Date(Date.now() - n * 60_000).toISOString(), readAt: null
    });
    const items = [
        notice(1, "season-news:3", "Last one standing", "Biscuit · Lost a heart ❤️❤️🤍\nLuna · Out · No. 1,204\nMia · Last cat 👑"),
        notice(9, "ark-news:1", "Luna found the river", "She is drinking at the ford.")
    ];
    return (
        <div className="mx-auto max-w-2xl" data-testid="season-gallery-part">
            <NotificationsClient initialPage={{items, hasMore: false, actors: {}, followingIds: [], animalNames: {}}} currentUserId={CARD} locale={language} words={notificationWords(null)} />
        </div>
    );
}

/** The app's own reveal; its last step comes after a few seconds. */
export const SeasonReveal = ({language}: {language: string}) => (
    <CaptureRevealFlow
        photoSrc={getSpeciesImageRoute("domestic-cat")} slug="domestic-cat" animalName="Domestic Cat" scientificName="Felis catus" dexNumber={7} isNewSpecies={false} totalSightings={2}
        isUncertain={false} companion={{powerName: "Quiet Patience", lesson: "Wait until it is worth it."}} powerEarned={false} stars={4} binders={[]} awardsFreeCredit={false}
        onTalk={nothing} onSeeCard={nothing} onShare={nothing} captureId={CARD} locale={language}
    />
);

/** The app's own "Level 9!". (It closes by itself: it comes again.) */
export function SeasonLevel() {
    useEffect(() => {
        const rise = () => window.dispatchEvent(new CustomEvent(LEVEL_UP_EVENT, {detail: {captureId: CARD, from: 8, to: 9, newFrames: [], grown: [{perk: "alone_pct", value: 9}], at: Date.now()}}));
        rise();
        const timer = window.setInterval(rise, 3000);
        return () => window.clearInterval(timer);
    }, []);
    return null;
}

/** Among the posts, after three of them. */
export const SeasonFeed = () => (
    <div className="fixed inset-0 snap-y snap-mandatory overflow-y-auto bg-black [scrollbar-width:none] lg:left-[17rem]">
        {[1, 2, 3].map((post) => <Slot key={post} post={post} />)}
        <SeasonPlace at="discover" />
        <Slot post={4} />
    </div>
);
const Slot = ({post}: {post: number}) => <div data-timeline-snap-item className="grid h-full snap-start snap-always place-items-center text-white/30">{post}</div>;

const collector = (name: string, captureCount: number): DiscoverCollectorItem => ({
    userId: name, username: name.toLowerCase(), displayName: name, avatarUrl: null, bio: null, isPro: false, collectorScore: captureCount * 31, scoreTierLabel: "Explorer", arkScore: null,
    powersEarned: null, stepsTotal: null, captureCount, indexedSpeciesCount: captureCount, catalogSpeciesCount: 1200, rareFinds: 0, bestFindImageSrc: null, bestFindAnimalName: null, href: null
});

/** The app's own leaderboards. (Its own address has no room around them on a phone; here the frame's is taken back.) */
export const SeasonBoardsPage = ({language}: {language: string}) => (
    <div className="-mx-4 -my-7 h-[100dvh] sm:-mx-7 lg:m-0 lg:h-auto">
        <DiscoverHome locale={language} timeline={[]} timelineCursor={null} featured={[]} collectors={[collector("Lena", 42), collector("Marta", 31), collector("Ann", 12)]} initialSegment="collectors" syncPostUrls={false} viewerUserId={CARD} />
    </div>
);

export function SeasonShared({result, words, language}: {result: SeasonResult | null; words: SeasonWords; language: string}) {
    const [address, setAddress] = useState("");
    useEffect(() => {
        let url = "";
        if (result) void seasonPicture(result, {words, locale: seasonWriting(language)}).then((picture) => {
            if (picture) setAddress(url = URL.createObjectURL(picture));
        });
        return () => URL.revokeObjectURL(url);
    }, [result, words, language]);
    // eslint-disable-next-line @next/next/no-img-element
    return address ? <img src={address} alt="" className="mx-auto block w-full max-w-[540px]" data-testid="season-gallery-part" /> : null;
}

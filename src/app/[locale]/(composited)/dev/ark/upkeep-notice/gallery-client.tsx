"use client";

import NotificationsClient from "@/app/[locale]/(authenticated)/app/notifications/notifications-client";
import {seedArkUpkeepForGallery} from "@/app/[locale]/(composited)/ark/ark-upkeep";
import type {AppNotification} from "@/data/authenticated-app";
import {decodeArkUpkeepStatus} from "@/lib/ark-upkeep";
import type {NotificationWords} from "@/lib/notification-words";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = Date.now();
const at = (hours: number) => new Date(now + hours * 3600_000).toISOString();

const status = decodeArkUpkeepStatus({
    on: true, credits: 8, period_days: 30, free_days: 7, pro: false, balance: 20,
    animals: [
        {animal_id: id(1), area: "house", state: "free", species: "Golden Retriever", free_until: at(30), renew: false},
        {animal_id: id(2), area: "farm", state: "exported", species: "Llama", exported_at: at(-3)},
        {animal_id: id(3), area: "zoo", state: "exported", species: "Eastern Box Turtle", exported_at: at(-50)},
        {animal_id: id(4), area: "house", state: "exported", species: "Domestic Cat", exported_at: at(-52)},
        {animal_id: id(5), area: "farm", state: "exported", species: "Pig", exported_at: at(-53)}
    ]
})!;

function notice(n: number, sourceKey: string, title: string, body: string, hoursAgo: number): AppNotification {
    return {
        id: id(900 + n), captureId: null, actorUserId: null, actorDisplayName: null, actorUsername: null, tradeOfferId: null,
        creditOfferId: null, comparisonSlug: null, campaignId: null, challengeId: null, eventType: "system_message", likeCount: null,
        endorsedStat: null, giftSlug: null, subjectAnimalName: null, subjectAnimalDexNumber: null, sourceKey,
        serverTitle: title, serverBody: body, createdAt: at(-hoursAgo), readAt: null
    };
}

const items: AppNotification[] = [
    notice(1, "ark-upkeep-warn:2026-12-02", "Your Golden Retriever's free week on the Ark ends tomorrow", "Keep it aboard for 8 Credits a month?", 0.2),
    notice(2, "ark-upkeep-left:2026-12-02", "Your Llama has left the Ark", "Kept animals need 8 Credits a month after their free week. Its card is still yours: restore it to the Ark any time.", 1),
    notice(3, "ark-upkeep-catchup:1", "3 of your kept animals left the Ark", "Kept animals stay on the Ark free for their first week, then need 8 Credits a month. Eastern Box Turtle, Domestic Cat and Pig left when their week ended. Their cards are still yours: restore any of them.", 2)
];

const notices = {[id(901)]: [id(1)], [id(902)]: [id(2)], [id(903)]: [id(3), id(4), id(5)]};

export default function UpkeepNoticeGallery({locale, words}: {locale: string; words: NotificationWords}) {
    seedArkUpkeepForGallery(status, notices);
    return (
        <main className="min-h-screen bg-[#0b0b0b] px-0 py-6 md:px-8">
            <div className="mx-auto max-w-2xl">
                <NotificationsClient initialPage={{items, hasMore: false, actors: {}, followingIds: [], animalNames: {}}} currentUserId={id(77)} locale={locale} words={words} />
            </div>
        </main>
    );
}

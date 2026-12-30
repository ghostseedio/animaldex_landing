import {redirect} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import {SettingsScreen} from "@/app/[locale]/(authenticated)/app/settings/_components/settings-ui";
import {getAuthenticatedAppContext} from "@/data/authenticated-app";
import {getOwnerEndorsedCaptures, getOwnerRatedCaptures, getOwnerSentGiftCaptures} from "@/data/profile-authenticated";
import type {PublicProfileCapture} from "@/data/public-profiles";
import {formatAnimalDexNumber} from "@/lib/profile-capture-grid";
import {getLocalePath} from "@/lib/site";
import {fillSettingsWords} from "@/lib/settings-words";
import {smallPhoto} from "@/lib/small-photo";
import {getSettingsWords} from "@/loaders/settings-words";
import {pageTitle} from "@/loaders/app-page-title";

export const dynamic = "force-dynamic";
export const generateMetadata = pageTitle("appSettings.gifts", "appSettings.settings");

/** iOS `AnimalDexBandHeader`: an uppercase micro band over a flush grid. */
function BandHeader({title}: {title: string}) {
    return <h2 className="mb-2 px-1 pt-5 text-[14px] font-semibold leading-5 text-white/60">{title}</h2>;
}

function CaptureGrid({items, label, badge}: {
    items: PublicProfileCapture[];
    label: (item: PublicProfileCapture) => string;
    badge?: (item: PublicProfileCapture) => string | null;
}) {
    return (
        <div className="-mx-4 grid grid-cols-3 gap-0.5 md:mx-0">
            {items.map((capture) => {
                const corner = badge?.(capture) ?? null;
                return (
                    <Link
                        key={capture.id}
                        href={`/app/capture/${encodeURIComponent(capture.id)}`}
                        aria-label={label(capture)}
                        className="group relative min-w-0 bg-[#141414]"
                    >
                        <span className="block aspect-square overflow-hidden bg-black">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img loading="lazy" src={smallPhoto(capture.imageSrc)} alt="" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                        </span>
                        <span className="mx-2 my-1.5 text-[13px] font-semibold leading-[1.15rem] text-white line-clamp-2">{capture.animalName}</span>
                        {corner ? (
                            <span className="absolute left-[7px] top-[7px] rounded-full bg-black/55 px-[7px] py-1 text-[11px] font-extrabold leading-none tabular-nums text-[#FFD60A]">{corner}</span>
                        ) : capture.animalDexNumber != null ? (
                            <span className="absolute left-[7px] top-[7px] rounded-full border border-[#A7F432]/[0.28] bg-black/55 px-[7px] py-1 text-[11px] font-extrabold leading-none tabular-nums text-[#A7F432]">
                                {formatAnimalDexNumber(capture.animalDexNumber)}
                            </span>
                        ) : null}
                    </Link>
                );
            })}
        </div>
    );
}

/**
 * iOS `GiftsSentView` (the drawer's "Gifts"): the captures you sent a Gift
 * to, then the ones you rated, then earlier endorsements, which stopped
 * growing once Gifts replaced the Endorse button.
 */
export default async function GiftsPage({params}: {params: {locale: string}}) {
    const context = await getAuthenticatedAppContext();
    if (!context) redirect(getLocalePath(params.locale, "/account"));
    const [gifts, rated, endorsed, w] = await Promise.all([
        getOwnerSentGiftCaptures(48),
        getOwnerRatedCaptures(48),
        getOwnerEndorsedCaptures(48),
        getSettingsWords(params.locale)
    ]);

    return (
        <SettingsScreen title={w.gifts} backLabel={w.settings} backAriaLabel={fillSettingsWords(w.backTo, {label: w.settings})}>
            {gifts.length ? (
                <CaptureGrid items={gifts} label={(capture) => fillSettingsWords(w.giftSentLabel, {animal: capture.animalName})} />
            ) : (
                <p className="px-6 py-14 text-center text-[15px] text-white/60">{w.giftsEmpty}</p>
            )}
            {rated.length ? (
                <section>
                    <BandHeader title={w.ratings} />
                    <CaptureGrid
                        items={rated}
                        label={(capture) => fillSettingsWords(w.ratedLabel, {animal: capture.animalName, stars: (capture as typeof rated[number]).stars})}
                        badge={(capture) => `${(capture as typeof rated[number]).stars} ★`}
                    />
                </section>
            ) : null}
            {endorsed.length ? (
                <section>
                    <BandHeader title={w.endorsements} />
                    <CaptureGrid items={endorsed} label={(capture) => fillSettingsWords(w.endorsedLabel, {animal: capture.animalName, stat: (capture as typeof endorsed[number]).endorsedStat})} />
                </section>
            ) : null}
        </SettingsScreen>
    );
}

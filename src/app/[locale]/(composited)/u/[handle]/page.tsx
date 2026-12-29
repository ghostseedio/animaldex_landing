import type {Metadata} from "next";
import {ProfilePageBody} from "@/app/[locale]/(composited)/u/[handle]/profile-page-body";
import ShareReferralCapture from "@/components/store/share-referral-capture";
import {getPublicProfileCard} from "@/data/public-profiles";
import {profileOgImagePath} from "@/lib/og/profile-og-card";
import {normalizePublicHandle} from "@/lib/public-handle";
import {loadLocaleMessages} from "@/loaders/locale";
import {fillProfileWords, pageProfileWords} from "@/lib/page-profile-words";
import {getAbsoluteUrl, getLocalePath} from "@/lib/site";

export const dynamic = "force-dynamic";

type PublicProfilePageProps = {
    params: {locale: string; handle: string};
};

function profilePath(handle: string) {
    return `/u/${encodeURIComponent(handle)}`;
}

export async function generateMetadata({params}: PublicProfilePageProps): Promise<Metadata> {
    const handle = normalizePublicHandle(params.handle);
    if (!handle) return {};

    const profile = await getPublicProfileCard(handle);
    if (!profile) return {};

    const messages = await loadLocaleMessages(params.locale);
    const words = pageProfileWords(messages?.pageProfile);
    const pathname = profilePath(profile.username);
    const url = getAbsoluteUrl(params.locale, pathname);
    const title = `${profile.displayName} (@${profile.username})`;
    const description = fillProfileWords(words.metaDescription, {
        name: profile.displayName,
        captures: profile.captureCount,
        species: profile.speciesCount,
        score: profile.collectorScore
    });
    // The branded card (name, handle, their best animals) rather than the bare avatar.
    const image = {
        url: profileOgImagePath(profile.username, profile.captureCount),
        width: 1200,
        height: 630,
        alt: fillProfileWords(words.metaImageAlt, {name: profile.displayName})
    };

    return {
        title,
        description,
        alternates: {canonical: getLocalePath(params.locale, pathname)},
        robots: {index: false, follow: true},
        other: {
            "apple-itunes-app": `app-id=6761607780, app-argument=${url}`
        },
        appLinks: {
            ios: {url, app_store_id: "6761607780", app_name: "AnimalDex"},
            android: {url, package: "app.animaldex", app_name: "AnimalDex"}
        },
        openGraph: {
            type: "profile",
            url,
            title,
            description,
            siteName: "AnimalDex",
            images: [image]
        },
        twitter: {
            card: "summary_large_image",
            title,
            description,
            images: [{url: image.url, alt: image.alt}]
        }
    };
}

export default async function PublicProfilePage({params}: PublicProfilePageProps) {
    const body = await ProfilePageBody({locale: params.locale, handle: params.handle, surface: "marketing"});
    return (
        <>
            {/* A profile shared from the app may carry the sharer's `?ref=`. */}
            <ShareReferralCapture />
            {body}
        </>
    );
}


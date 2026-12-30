"use client";

import {useEffect, useId, useRef, useState, type ReactNode} from "react";
import Radio from "@/components/ui/radio";
import {closeOnBackdrop} from "@/lib/close-on-backdrop";
import Link from "@/app/[locale]/_components/link";
import {fillProfileWords, type PageProfileWords} from "@/lib/page-profile-words";

/**
 * Member-profile header controls, after iOS `header(user)` and `memberModerationMenu`: Follow / Following / Friends,
 * the notification bell (only while following), and a ••• menu with Report Profile and Block User. Writes go through
 * `/api/app/profile/social`. The menu is the browser's popover, the two sheets its `<dialog>`.
 *
 * iOS lets a signed-out tap fail with an auth error; the web sends the visitor to sign in instead.
 */

type Preference = "all" | "off";

async function post(body: Record<string, unknown>, fallbackError: string) {
    const response = await fetch("/api/app/profile/social", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error ?? fallbackError);
    return payload;
}

export default function ProfileSocialControls({
    profileUserId,
    displayName,
    isLoggedIn,
    signInHref,
    initialIsFollowing,
    initialIsFriend,
    initialPreference,
    onFollowersChange,
    words,
    followLabel,
    layout
}: {
    profileUserId: string;
    displayName: string;
    isLoggedIn: boolean;
    signInHref: string;
    initialIsFollowing: boolean;
    initialIsFriend: boolean;
    initialPreference: Preference;
    onFollowersChange?: (delta: number) => void;
    words: PageProfileWords;
    /** The plain "Follow" (no "+") for the buttons row. */
    followLabel: string;
    /**
     * Where the parts go (CONTRACT §2): Follow in the buttons row (the main button while not following, a second one
     * once you do), and the top bar's ••• circle, with the bell while following.
     */
    layout: (parts: {follow: ReactNode; menu: ReactNode}) => ReactNode;
}) {
    const [isFollowing, setIsFollowing] = useState(initialIsFollowing);
    const [isFriend, setIsFriend] = useState(initialIsFriend);
    const [preference, setPreference] = useState<Preference>(initialPreference);
    const [busy, setBusy] = useState(false);
    const [alert, setAlert] = useState<string | null>(null);
    const [blocked, setBlocked] = useState(false);
    const bellSheet = useRef<HTMLDialogElement>(null);
    const alertSheet = useRef<HTMLDialogElement>(null);
    const id = `social${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

    useEffect(() => {
        if (alert && !alertSheet.current?.open) alertSheet.current?.showModal();
    }, [alert]);

    async function toggleFollow() {
        const next = !isFollowing;
        // Optimistic, rolled back on error — as iOS `setFollowing` does.
        setIsFollowing(next);
        if (!next) setIsFriend(false);
        onFollowersChange?.(next ? 1 : -1);
        setBusy(true);
        try {
            const result = await post({action: next ? "follow" : "unfollow", profileUserId}, words.socialTryAgain);
            setIsFriend(Boolean(result.isFriend));
        } catch (error) {
            setIsFollowing(!next);
            onFollowersChange?.(next ? -1 : 1);
            setAlert(error instanceof Error ? error.message : words.socialWentWrong);
        } finally {
            setBusy(false);
        }
    }

    async function choosePreference(value: Preference) {
        const previous = preference;
        setPreference(value);
        try {
            await post({action: "notifications", profileUserId, preference: value}, words.socialTryAgain);
        } catch (error) {
            setPreference(previous);
            setAlert(error instanceof Error ? error.message : words.socialWentWrong);
        }
    }

    async function moderate(action: "report" | "block") {
        try {
            const result = await post({action, profileUserId}, words.socialTryAgain);
            setAlert(result.message ?? null);
            if (action === "block") setBlocked(true);
        } catch (error) {
            setAlert(error instanceof Error ? error.message : words.socialModerationUnavailable);
        }
    }

    const follow = !isLoggedIn ? (
        <Link href={signInHref} className="btn btn-main btn-sm flex-1" data-testid="profile-follow">{followLabel}</Link>
    ) : (
        <button
            type="button"
            onClick={toggleFollow}
            disabled={busy || blocked}
            aria-label={isFollowing ? words.unfollowAria : words.followAria}
            className={`btn btn-sm flex-1 ${isFollowing ? "btn-second" : "btn-main"}`}
            data-testid="profile-follow"
        >
            {isFollowing ? (isFriend ? words.friends : words.following) : followLabel}
        </button>
    );

    const menu = !isLoggedIn ? (
        <Link href={signInHref} aria-label={words.profileOptions} className="btn-icon"><Dots /></Link>
    ) : (
        <div className="flex items-center gap-2">
            {isFollowing ? (
                <button type="button" onClick={() => bellSheet.current?.showModal()} aria-label={words.notifications} className="btn-icon">
                    <svg viewBox="0 0 24 24" className={`h-[17px] w-[17px] ${preference === "off" ? "opacity-50" : ""}`} fill="currentColor" aria-hidden="true">
                        <path d="M12 2.5a6 6 0 0 0-6 6v3.6L4.3 15.4A1 1 0 0 0 5.2 17h13.6a1 1 0 0 0 .9-1.6L18 12.1V8.5a6 6 0 0 0-6-6Zm-2.6 16a2.7 2.7 0 0 0 5.2 0H9.4Z" />
                        {preference === "off" ? <path d="M3.5 3.5 20.5 20.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /> : null}
                    </svg>
                </button>
            ) : null}
            <div className="pop-box">
                <button type="button" popovertarget={`${id}-menu`} aria-label={words.profileOptions} className="btn-icon"><Dots /></button>
                <div id={`${id}-menu`} popover="auto" className="pop w-52">
                    {([["report", words.reportProfile], ["block", words.blockUser]] as const).map(([action, label]) => (
                        <button
                            key={action}
                            type="button"
                            popovertarget={`${id}-menu`}
                            popovertargetaction="hide"
                            onClick={() => moderate(action)}
                            className="flex min-h-12 w-full items-center px-4 text-left font-medium text-red-400 transition-colors hover:bg-white/[0.06]"
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );

    return (
        <>
            {layout({follow, menu})}

            <dialog ref={bellSheet} closedby="any" aria-labelledby={`${id}-bell`} onClick={closeOnBackdrop} className="sheet sheet-foot">
                <form method="dialog" className="p-4 md:p-6">
                    <div className="flex items-center justify-between gap-3">
                        <h2 id={`${id}-bell`} className="part-title-sm">{words.notifications}</h2>
                        <button className="btn btn-text btn-sm -mr-3">{words.done}</button>
                    </div>
                    <fieldset className="mt-3">
                        <legend className="label-sm">{fillProfileWords(words.notificationsFrom, {name: displayName})}</legend>
                        <div className="mt-2 divide-y divide-white/10 border-y border-white/10">
                            {([
                                ["all", words.notifyAll, words.notifyAllDetail],
                                ["off", words.notifyOff, words.notifyOffDetail]
                            ] as const).map(([value, title, detail]) => (
                                <label key={value} className="flex cursor-pointer items-center gap-3 py-3">
                                    <span className="min-w-0 flex-1">
                                        <span className="block font-semibold text-white">{title}</span>
                                        <span className="block text-sm text-ink-300">{detail}</span>
                                    </span>
                                    <Radio name="notify" value={value} checked={preference === value} onChange={() => choosePreference(value)} className="h-5 w-5 accent-[#A7F432]" />
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    <p className="mt-3 text-sm leading-6 text-ink-300">{fillProfileWords(words.notifyFootnote, {name: displayName})}</p>
                </form>
            </dialog>

            <dialog
                ref={alertSheet}
                aria-labelledby={`${id}-alert`}
                onClose={() => {
                    setAlert(null);
                    if (blocked) window.location.assign("/");
                }}
                className="sheet sheet-foot"
            >
                <form method="dialog" className="p-4 text-center md:p-6">
                    <h2 id={`${id}-alert`} className="part-title-sm">{words.communitySafety}</h2>
                    <p className="mt-2 leading-7 text-ink-200">{alert}</p>
                    <button className="btn btn-main mt-4 w-full">{words.ok}</button>
                </form>
            </dialog>
        </>
    );
}

function Dots() {
    return (
        <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" />
        </svg>
    );
}

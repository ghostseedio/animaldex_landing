"use client";

import {useEffect, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {DoneIconButton} from "@/components/ui/icon-buttons";
import {fillProfileWords, type PageProfileWords} from "@/lib/page-profile-words";

/**
 * Member-profile header controls, after iOS `header(user)` and
 * `memberModerationMenu`: notification bell (only while following), the
 * Follow / Following / Friends capsule, and a vertical-dots menu with Report
 * Profile and Block User. Writes go through `/api/app/profile/social`.
 *
 * iOS lets a signed-out tap fail with an auth error; the web sends the visitor
 * to sign in instead.
 */

type Preference = "all" | "off";

const NEON = "#A7F432";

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
    /** C34-PROFILE: the plain "Follow" (no "+") for the buttons row. */
    followLabel?: string;
    /**
     * C34-PROFILE (CONTRACT §2): lay the parts out yourself — the Follow capsule for the buttons row (primary-filled
     * while not following, a secondary capsule once you do) and the top bar's ••• circle (with the bell while
     * following). Without it, the old header strip.
     */
    layout?: (parts: {follow: React.ReactNode; menu: React.ReactNode}) => React.ReactNode;
}) {
    const [isFollowing, setIsFollowing] = useState(initialIsFollowing);
    const [isFriend, setIsFriend] = useState(initialIsFriend);
    const [preference, setPreference] = useState<Preference>(initialPreference);
    const [busy, setBusy] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [bellOpen, setBellOpen] = useState(false);
    const [alert, setAlert] = useState<string | null>(null);
    const [blocked, setBlocked] = useState(false);
    const menuRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!menuOpen) return undefined;
        const close = (event: MouseEvent) => {
            if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
        };
        window.addEventListener("mousedown", close);
        return () => window.removeEventListener("mousedown", close);
    }, [menuOpen]);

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
        setMenuOpen(false);
        try {
            const result = await post({action, profileUserId}, words.socialTryAgain);
            setAlert(result.message ?? null);
            if (action === "block") setBlocked(true);
        } catch (error) {
            setAlert(error instanceof Error ? error.message : words.socialModerationUnavailable);
        }
    }

    const capsule = "inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-[11px] text-[11px] font-extrabold transition";
    const followButton = !isLoggedIn ? (
        <Link href={signInHref} className={`${capsule} text-black/90`} style={{backgroundColor: NEON}}>
            {words.follow}
        </Link>
    ) : (
        <button
            type="button"
            onClick={toggleFollow}
            disabled={busy || blocked}
            aria-label={isFollowing ? words.unfollowAria : words.followAria}
            className={`${capsule} disabled:opacity-60 ${isFollowing ? "border border-white/10 bg-white/[0.08] text-white hover:bg-white/[0.12]" : "text-black/90"}`}
            style={isFollowing ? undefined : {backgroundColor: NEON}}
        >
            {isFollowing ? (isFriend ? words.friends : words.following) : words.follow}
        </button>
    );

    const bell = isLoggedIn && isFollowing ? (
        <button
            type="button"
            onClick={() => setBellOpen(true)}
            aria-label={words.notifications}
            className={layout ? "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.1] text-white transition hover:bg-white/[0.14]" : "grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.08] text-white transition hover:bg-white/[0.12]"}
        >
            <svg viewBox="0 0 24 24" className={`${layout ? "h-[17px] w-[17px]" : "h-[13px] w-[13px]"} ${preference === "off" ? "opacity-50" : ""}`} fill="currentColor" aria-hidden="true">
                <path d="M12 2.5a6 6 0 0 0-6 6v3.6L4.3 15.4A1 1 0 0 0 5.2 17h13.6a1 1 0 0 0 .9-1.6L18 12.1V8.5a6 6 0 0 0-6-6Zm-2.6 16a2.7 2.7 0 0 0 5.2 0H9.4Z" />
                {preference === "off" ? <path d="M3.5 3.5 20.5 20.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /> : null}
            </svg>
        </button>
    ) : null;
    const plainFollow = followLabel ?? words.follow;
    const rowCapsule = "flex min-h-11 flex-1 items-center justify-center rounded-full px-5 text-[15px] font-semibold leading-none transition-colors disabled:opacity-60";
    const rowFollow = !isLoggedIn ? (
        <Link href={signInHref} className={`${rowCapsule} bg-primary-400 text-black hover:bg-primary-300`} data-testid="profile-follow">{plainFollow}</Link>
    ) : (
        <button
            type="button"
            onClick={toggleFollow}
            disabled={busy || blocked}
            aria-label={isFollowing ? words.unfollowAria : words.followAria}
            className={`${rowCapsule} ${isFollowing ? "bg-white/[0.1] text-white hover:bg-white/[0.14]" : "bg-primary-400 text-black hover:bg-primary-300"}`}
            data-testid="profile-follow"
        >
            {isFollowing ? (isFriend ? words.friends : words.following) : plainFollow}
        </button>
    );
    const menu = (
        <div ref={menuRef} className="relative flex items-center gap-2">
            {bell}
            <button
                type="button"
                onClick={() => (isLoggedIn ? setMenuOpen((open) => !open) : window.location.assign(signInHref))}
                aria-label={words.profileOptions}
                aria-expanded={menuOpen}
                className="grid h-11 w-11 place-items-center rounded-full bg-white/[0.1] text-white transition hover:bg-white/[0.14]"
            >
                <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" fill="currentColor" aria-hidden="true">
                    <circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" />
                </svg>
            </button>
            {menuOpen ? (
                <div className="absolute right-0 top-12 z-30 w-52 overflow-hidden rounded-card border border-white/10 bg-[#171717] shadow-2xl light:bg-surface-900" role="menu">
                    <button type="button" role="menuitem" onClick={() => moderate("report")} className="flex min-h-11 w-full items-center gap-2.5 px-4 py-3 text-left text-[15px] font-medium text-red-400 hover:bg-white/[0.05]">
                        {words.reportProfile}
                    </button>
                    <button type="button" role="menuitem" onClick={() => moderate("block")} className="flex min-h-11 w-full items-center gap-2.5 border-t border-white/[0.06] px-4 py-3 text-left text-[15px] font-medium text-red-400 hover:bg-white/[0.05]">
                        {words.blockUser}
                    </button>
                </div>
            ) : null}
        </div>
    );
    return (
        <>
            {layout ? layout({follow: rowFollow, menu}) : null}
            {!layout && isLoggedIn && isFollowing ? (
                <button
                    type="button"
                    onClick={() => setBellOpen(true)}
                    aria-label={words.notifications}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.08] text-white transition hover:bg-white/[0.12]"
                >
                    <svg viewBox="0 0 24 24" className={`h-[13px] w-[13px] ${preference === "off" ? "opacity-50" : ""}`} fill="currentColor" aria-hidden="true">
                        <path d="M12 2.5a6 6 0 0 0-6 6v3.6L4.3 15.4A1 1 0 0 0 5.2 17h13.6a1 1 0 0 0 .9-1.6L18 12.1V8.5a6 6 0 0 0-6-6Zm-2.6 16a2.7 2.7 0 0 0 5.2 0H9.4Z" />
                        {preference === "off" ? <path d="M3.5 3.5 20.5 20.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /> : null}
                    </svg>
                </button>
            ) : null}
            {layout ? null : followButton}
            {layout ? null : <div ref={menuRef} className="relative">
                <button
                    type="button"
                    onClick={() => (isLoggedIn ? setMenuOpen((open) => !open) : window.location.assign(signInHref))}
                    aria-label={words.profileOptions}
                    aria-expanded={menuOpen}
                    className="grid h-9 w-8 place-items-center transition hover:opacity-80"
                    style={{color: NEON}}
                >
                    <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="currentColor" aria-hidden="true">
                        <circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" />
                    </svg>
                </button>
                {menuOpen ? (
                    <div className="absolute right-0 top-10 z-30 w-48 overflow-hidden border border-white/10 bg-[#171717] shadow-2xl light:bg-surface-900" role="menu">
                        <button type="button" role="menuitem" onClick={() => moderate("report")} className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-sm font-semibold text-red-400 hover:bg-white/[0.05]">
                            {words.reportProfile}
                        </button>
                        <button type="button" role="menuitem" onClick={() => moderate("block")} className="flex w-full items-center gap-2.5 border-t border-white/[0.06] px-4 py-3 text-left text-sm font-semibold text-red-400 hover:bg-white/[0.05]">
                            {words.blockUser}
                        </button>
                    </div>
                ) : null}
            </div>}

            {bellOpen ? (
                <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 md:items-center md:p-4" role="dialog" aria-modal="true" aria-label={words.notifications} onClick={() => setBellOpen(false)}>
                    <div className="w-full max-w-md border border-white/10 bg-[#171717] p-5 light:bg-surface-900" onClick={(event) => event.stopPropagation()}>
                        <div className="flex items-center justify-between">
                            <h2 className="font-display text-xl font-bold text-white">{words.notifications}</h2>
                            <DoneIconButton onClick={() => setBellOpen(false)} color={NEON} label={words.done} />
                        </div>
                        <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.08em] text-white/40">{fillProfileWords(words.notificationsFrom, {name: displayName})}</p>
                        <div className="mt-2 border border-white/10">
                            {([
                                ["all", words.notifyAll, words.notifyAllDetail],
                                ["off", words.notifyOff, words.notifyOffDetail]
                            ] as const).map(([value, title, detail], index) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => choosePreference(value)}
                                    className={`flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-white/[0.04] ${index > 0 ? "border-t border-white/10" : ""}`}
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm font-semibold text-white">{title}</span>
                                        <span className="block text-xs text-white/45">{detail}</span>
                                    </span>
                                    {preference === value ? <span aria-label={words.selected} style={{color: NEON}}>✓</span> : null}
                                </button>
                            ))}
                        </div>
                        <p className="mt-3 text-xs leading-5 text-white/40">
                            {fillProfileWords(words.notifyFootnote, {name: displayName})}
                        </p>
                    </div>
                </div>
            ) : null}

            {alert ? (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" role="alertdialog" aria-modal="true" aria-label={words.communitySafety}>
                    <div className="w-full max-w-sm border border-white/10 bg-[#171717] p-5 text-center light:bg-surface-900">
                        <h2 className="font-display text-lg font-bold text-white">{words.communitySafety}</h2>
                        <p className="mt-2 text-sm leading-6 text-white/60">{alert}</p>
                        <button
                            type="button"
                            onClick={() => {
                                setAlert(null);
                                if (blocked) window.location.assign("/");
                            }}
                            className="mt-4 h-10 w-full text-sm font-extrabold text-black"
                            style={{backgroundColor: NEON}}
                        >
                            {words.ok}
                        </button>
                    </div>
                </div>
            ) : null}
        </>
    );
}

"use client";

import Link from "@/app/[locale]/_components/link";
import {type HeaderAuthSession, useHeaderAuth} from "@/app/[locale]/(composited)/_components/header-auth-provider";
import {useState} from "react";

type HeaderAuthLinkProps = {
    /** Shown to signed-out visitors: "Sign in", to the account page and back into the web app. */
    signInLabel: string;
    myAnimalsLabel: string;
    mobile?: boolean;
};

const WEB_APP_HREF = "/app";
// "Web app" meant nothing to a newcomer; "Sign in" says what the button does.
const SIGN_IN_HREF = `/account?next=${encodeURIComponent(WEB_APP_HREF)}`;

function accountName(session: HeaderAuthSession, fallback: string) {
    return session.username ? `@${session.username}` : session.displayName ?? fallback;
}

/**
 * The signed-in person's avatar: their profile photo, or the first letter of
 * their name when there is none (or it fails to load). Round, as avatars are
 * everywhere else on AnimalDex, inside the header's square controls.
 */
export function HeaderAvatar({session, size}: {session: HeaderAuthSession; size: number}) {
    const [failed, setFailed] = useState(false);
    const initial = (session.displayName ?? session.username ?? session.user?.email ?? "?").trim().charAt(0).toUpperCase() || "?";

    if (session.avatarUrl && !failed) {
        return (
            // A Supabase Storage URL of any size; next/image would need the host configured.
            // eslint-disable-next-line @next/next/no-img-element
            <img
                src={session.avatarUrl}
                alt=""
                width={size}
                height={size}
                onError={() => setFailed(true)}
                className="shrink-0 rounded-full object-cover ring-1 ring-line-200"
                style={{width: size, height: size}}
            />
        );
    }

    return (
        <span
            aria-hidden="true"
            className="grid shrink-0 place-items-center rounded-full bg-primary-400/15 font-display font-bold text-primary-200 ring-1 ring-primary-400/30"
            style={{width: size, height: size, fontSize: Math.round(size * 0.45)}}
        >
            {initial}
        </span>
    );
}

/**
 * Signed out: "Sign in" beside the header CTA (desktop) or in the drawer
 * (mobile). Signed in, the drawer shows the account with its avatar, and the
 * desktop link steps aside for `HeaderAccountButton` at the top right.
 */
export default function HeaderAuthLink({signInLabel, myAnimalsLabel, mobile = false}: HeaderAuthLinkProps) {
    const {session} = useHeaderAuth();

    if (mobile) {
        return (
            <Link href={session.user ? WEB_APP_HREF : SIGN_IN_HREF} className="btn btn-second min-w-0">
                {session.user ? <HeaderAvatar session={session} size={26} /> : null}
                <span className="truncate">{session.user ? accountName(session, myAnimalsLabel) : signInLabel}</span>
            </Link>
        );
    }

    if (session.user) return null;

    return <Link href={SIGN_IN_HREF} className="btn btn-sm btn-text">{signInLabel}</Link>;
}

/**
 * The signed-in avatar at the header's top right, linking into the web app.
 * Nothing for a signed-out visitor, so the header is unchanged for them.
 * `compact` is the phone bar beside the menu button.
 */
export function HeaderAccountButton({myAnimalsLabel, compact = false}: {myAnimalsLabel: string; compact?: boolean}) {
    const {session} = useHeaderAuth();
    if (!session.user) return null;

    const name = accountName(session, myAnimalsLabel);

    return (
        <Link
            href={WEB_APP_HREF}
            aria-label={`${name}: open the web app`}
            title={name}
            // The header hides its wordmark on narrow phones while this is
            // shown, so the bar still fits beside the menu button.
            data-account-button={compact ? "" : undefined}
            className="btn-icon"
        >
            <HeaderAvatar session={session} size={28} />
        </Link>
    );
}

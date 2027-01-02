/**
 * Whether a voice call is offered.
 *
 * On iOS the call is in test builds only for now (AnimalPowerAskViews
 * `talkingModel` is nil outside DEBUG), so the web matches: it is on in
 * development and, in production, only once NEXT_PUBLIC_ANIMAL_CALLS is "on".
 * Publishing the models' glTF files alone launches nothing.
 *
 * A call needs a signed-in reader, as in the apps, where its spoken replies
 * come from the reader's own allowance. Development lets a signed-out reader
 * call, so a call can be tried locally with `?callScript=`.
 *
 * The stream route asks before it answers a turn as a call. The button in the
 * chat stands for everybody (the owner, 2027-01-02): `askCallSignInNeeded` is
 * the signed-out reader whose press opens the animal with "Sign in" instead.
 */
type CallEnv = {NODE_ENV?: string; NEXT_PUBLIC_ANIMAL_CALLS?: string};

const buildEnv = (): CallEnv => ({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_ANIMAL_CALLS: process.env.NEXT_PUBLIC_ANIMAL_CALLS
});

export function askCallsOffered(signedIn: boolean, env: CallEnv = buildEnv()): boolean {
    const development = env.NODE_ENV !== "production";
    if (!development && env.NEXT_PUBLIC_ANIMAL_CALLS?.trim() !== "on") return false;
    return signedIn || development;
}

/** Calls are on, and this reader has to sign in first. (Development's `?callScript=` calls without an account.) */
export function askCallSignInNeeded(signedIn: boolean, search: string, env: CallEnv = buildEnv()): boolean {
    if (signedIn || !askCallsOffered(true, env)) return false;
    return env.NODE_ENV === "production" || !new URLSearchParams(search).get("callScript");
}

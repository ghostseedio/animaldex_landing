/**
 * Practice mode's gate (decision 534; decision 535's access key): the signed-in person may use practice mode only when
 * their user id is on the private `voyage_config` key `player_control_allow` (a JSON array of user uuids). Read on the
 * server with the service key; the page is told one boolean and never the list.
 */

export const PRACTICE_ALLOW_KEY = "player_control_allow";

/**
 * Whether `userId` is on the allow-list `value` (the key's jsonb), exactly as M1 reads it: a JSON array whose entries
 * are ALL strings (anything else, a JSON string or any non-string entry, lists nobody), an entry matching when
 * lower(trim(entry)) = lower(trim(userId)).
 */
export function practiceAllowed(value: unknown, userId: string | null | undefined): boolean {
    const me = typeof userId === "string" ? userId.trim().toLowerCase() : "";
    if (!me || !Array.isArray(value) || !value.every((item) => typeof item === "string")) return false;
    return (value as string[]).some((item) => item.trim().toLowerCase() === me);
}

/** The service-role read this needs (structural, so a test can hand in a fake). */
export type PracticeConfigReader = {
    from: (table: "voyage_config") => {
        select: (columns: "value") => {
            eq: (column: "key", value: string) => {maybeSingle: () => PromiseLike<{data: {value: unknown} | null; error: unknown}>};
        };
    };
};

/** Reads the key and checks the user; any error reads as not allowed. */
export async function readPracticeAllowed(service: PracticeConfigReader, userId: string): Promise<boolean> {
    try {
        const read = await service.from("voyage_config").select("value").eq("key", PRACTICE_ALLOW_KEY).maybeSingle();
        if (read.error || !read.data) return false;
        return practiceAllowed(read.data.value, userId);
    } catch {
        return false;
    }
}

/**
 * SURFACES resume15 (coordinator 70, the first-visit funnel: "someone arriving from a video should be steering within a
 * minute"): "Try steering" for everyone, signed out included, while the public `voyage_config` key `practice_trial` is
 * true (absent or anything else: off). Practice is local only (a puppet nobody else sees; nothing is sent or recorded),
 * so the trial reads no user and lists nobody: the allow-list (decision 541) is unchanged and still answers `practice`.
 */
export const PRACTICE_TRIAL_KEY = "practice_trial";
/** How long the switch's read is kept (ms): one read a minute per server, whatever the visits. */
export const PRACTICE_TRIAL_TTL_MS = 60_000;
let trialKept: {at: number; on: boolean} | null = null;

/** Whether the trial is on: `ARK_PRACTICE_TRIAL=1` in the server's environment, else the key, read at most once a minute; any error is off. */
export async function readPracticeTrial(service: PracticeConfigReader | null, now = Date.now(), env: Record<string, string | undefined> = process.env): Promise<boolean> {
    if (env.ARK_PRACTICE_TRIAL === "1") return true;
    if (trialKept && now - trialKept.at < PRACTICE_TRIAL_TTL_MS) return trialKept.on;
    let on = false;
    try {
        const read = service ? await service.from("voyage_config").select("value").eq("key", PRACTICE_TRIAL_KEY).maybeSingle() : null;
        on = Boolean(read && !read.error && read.data?.value === true);
    } catch {
        on = false;
    }
    trialKept = {at: now, on};
    return on;
}

/** Tests: forget the kept read. */
export function forgetPracticeTrial(): void {
    trialKept = null;
}

/**
 * Practice mode's gate (decision 534; decision 535's access key): the signed-in person may use practice mode only when
 * their user id is on the private `voyage_config` key `player_control_allow` (a JSON array of user uuids). Read on the
 * server with the service key; the page is told one boolean and never the list.
 */

export const PRACTICE_ALLOW_KEY = "player_control_allow";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether `userId` is on the allow-list `value` (the key's jsonb: an array of uuids; a JSON string of one reads the same). */
export function practiceAllowed(value: unknown, userId: string | null | undefined): boolean {
    if (!userId || !UUID.test(userId)) return false;
    let list: unknown = value;
    if (typeof list === "string") {
        try {
            list = JSON.parse(list);
        } catch {
            return false;
        }
    }
    if (!Array.isArray(list)) return false;
    const me = userId.toLowerCase();
    return list.some((item) => typeof item === "string" && UUID.test(item) && item.toLowerCase() === me);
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

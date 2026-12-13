/**
 * Whether Credits can carry someone past today's allowance, and at what price:
 * the database's `credit_overflow`, under its own names. Today it is
 * `{available, cost, balance}`; with the overflow bundle configured it also
 * says how many messages (or spoken replies) one Credit buys and whether the
 * account may pay at all (ark-talk-others DESIGN §5). A field the database did
 * not send is not added here, so today's answers are passed on unchanged.
 */

export type AskCreditOverflow = {
    available: boolean;
    cost: number;
    balance: number;
    messages_per_credit?: number;
    voice_per_credit?: number;
    is_pro?: boolean;
    /** The account may pay (it may still be short of Credits). */
    eligible?: boolean;
    requires_pro?: boolean;
    /** Messages (or replies) already bought and not yet used. */
    prepaid?: number;
};

export function askCreditOverflow(raw: unknown, missingCost = 0): AskCreditOverflow | null {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const row = raw as Record<string, unknown>;
    const out: AskCreditOverflow = {
        available: row.available === true,
        cost: typeof row.cost === "number" ? row.cost : missingCost,
        balance: typeof row.balance === "number" ? row.balance : 0
    };
    for (const key of ["messages_per_credit", "voice_per_credit", "prepaid"] as const) {
        const value = row[key];
        if (typeof value === "number") out[key] = value;
    }
    for (const key of ["is_pro", "eligible", "requires_pro"] as const) {
        const value = row[key];
        if (typeof value === "boolean") out[key] = value;
    }
    return out;
}

/** May pay, but has too few Credits (or none) for another: the offer is to get some. */
export function askOverflowShort(overflow: AskCreditOverflow | null | undefined): boolean {
    if (!overflow || overflow.available) return false;
    return overflow.eligible === true || (overflow.eligible === undefined && overflow.requires_pro === false);
}

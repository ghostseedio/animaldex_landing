/**
 * CSV for the T-shirt waitlist export. Every cell is quoted, and a cell that a spreadsheet would read as a formula
 * (starts with = + - @ or a tab/CR) gets a leading apostrophe, because the emails come from the public.
 */
export type WaitlistRow = {
    email: string;
    product_label: string | null;
    product_id: string | null;
    colour: string | null;
    size: string | null;
    user_id: string | null;
    source: string | null;
    locale: string | null;
    created_at: string;
    updated_at: string;
};

export const WAITLIST_CSV_COLUMNS: (keyof WaitlistRow)[] = ["email", "product_label", "product_id", "colour", "size", "user_id", "source", "locale", "created_at", "updated_at"];

export function csvCell(value: unknown): string {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

export function waitlistCsv(rows: WaitlistRow[]): string {
    const lines = [WAITLIST_CSV_COLUMNS.map((c) => csvCell(c)).join(",")];
    for (const row of rows) lines.push(WAITLIST_CSV_COLUMNS.map((c) => csvCell(row[c])).join(","));
    return `${lines.join("\r\n")}\r\n`;
}

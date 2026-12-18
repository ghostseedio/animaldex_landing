// Health check before the daily post: the DB (share log readable), YouTube + Instagram tokens, TikTok (Zernio) account
// offering public posts. Prints one line each, no secrets. Exit 0 = all OK, 1 = something failed.
import {listPosts} from "@/lib/social/store";
import {checkOAuthConnection} from "@/lib/social/connection-health";
import {getTikTokAccount} from "@/lib/social/zernio";

let ok = true;
const line = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);
try { const rows = await listPosts(1); line("db OK", `share log readable (${rows.length} row)`); }
catch (e) { ok = false; line("db FAIL", (e as Error).message); }
for (const p of ["youtube", "instagram"] as const) {
    try { const c = await checkOAuthConnection(p); line(p, "OK", c.accountName ?? c.accountId, "expires", c.expiresAt ?? ""); }
    catch (e) { ok = false; line(p, "FAIL", (e as Error).message); }
}
try {
    const a = await getTikTokAccount();
    const levels = a.privacyLevels?.map((l) => l.value) ?? [];
    if (!levels.includes("PUBLIC_TO_EVERYONE")) throw new Error(`PUBLIC_TO_EVERYONE not offered (${levels.join(",")})`);
    line("tiktok OK", levels.join(","));
} catch (e) { ok = false; line("tiktok FAIL", (e as Error).message); }
process.exit(ok ? 0 : 1);

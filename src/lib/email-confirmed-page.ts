/**
 * animaldex.app/auth/email: where the link in the app's sign-up email leads (Dec 2026).
 *
 * Supabase confirms the address when its own link is opened, wherever that is, and then sends the browser on. It used to
 * send it to `animaldex://auth/callback`, which nothing opens on a computer or inside many mail apps: a blank page, and
 * nobody was told that the email was confirmed. This page says it, and its one button hands the link's answer to the app.
 *
 * What Supabase adds to the address: `?code=…` (only the device that signed up can trade it), `#access_token=…` (a whole
 * session), or `error`, `error_code`, `error_description` when the link was used before or is too old, in the query, the
 * fragment or both. The fragment never reaches the server, so the page itself reads it. Nothing of it is shown, counted or
 * sent anywhere, and it is taken out of the address bar and the history at once.
 *
 * One string, no React and no analytics: it must open in any mail app's browser, and the address can hold a session.
 */

/** The app reads the path: somebody already signed in who taps the link again is not told that anything failed. */
export const EMAIL_CONFIRMED_APP_LINK = "animaldex://auth/confirmed";

export const EMAIL_CONFIRMED_TEXT = "Your email is confirmed. Go back to the app and sign in.";
/** The Android app's own words for the same case (EmailAuthRequests.kt). */
export const EMAIL_LINK_USED_TEXT = "That link was already used or has expired. Sign in, or send a new one.";
export const EMAIL_CONFIRMED_BUTTON = "Open AnimalDex";

/** Runs in the browser, as text in the page. Plain, old JavaScript: some mail apps' browsers are old. */
const PAGE_SCRIPT = `(function () {
    var query = location.search, hash = location.hash;
    var all = query + "&" + hash.slice(1);
    var failed = /[?&]error(_code|_description)?=/.test(all);
    var confirmed = !failed && (/[?&](code|access_token)=/.test(all) || hash === "#confirmed");
    if (query || (hash && hash !== "#confirmed")) history.replaceState(null, "", location.pathname + (confirmed ? "#confirmed" : ""));
    document.getElementById("text").textContent = confirmed ? ${JSON.stringify(EMAIL_CONFIRMED_TEXT)} : ${JSON.stringify(EMAIL_LINK_USED_TEXT)};

    var agent = navigator.userAgent;
    var isApple = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
    var isAndroid = /Android/.test(agent);
    var button = document.getElementById("open");
    if (!isApple && !isAndroid) return;
    button.href = ${JSON.stringify(EMAIL_CONFIRMED_APP_LINK)} + query + (hash === "#confirmed" ? "" : hash);
    // A real browser asks "Open in AnimalDex?" by itself. A mail app's own browser would put an error in place of this page.
    if (query + hash !== "" && hash !== "#confirmed" && (isApple ? /Safari\\//.test(agent) : /Chrome\\//.test(agent) && !/; wv\\)/.test(agent))) location.href = button.href;
})();`;

/** On a computer the button leads to AnimalDex on the web, where the same email and password work. */
export function emailConfirmedPage(): string {
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>AnimalDex</title>
<link rel="icon" href="/favicon.svg?v=2026-12" type="image/svg+xml">
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#07100b;color:#fff;font:600 24px/1.3 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
main{width:100%;max-width:400px;text-align:center}
img{display:block;width:72px;height:72px;margin:0 auto 24px}
h1{margin:0 0 32px;font:inherit}
a{display:block;min-height:52px;padding:14px 24px;border-radius:16px;background:#a7f432;color:#07100b;font-size:18px;line-height:24px;font-weight:700;text-decoration:none}
a:focus-visible{outline:3px solid #fff;outline-offset:3px}
</style>
</head>
<body>
<main>
<img src="/favicon.svg?v=2026-12" alt="">
<h1 id="text">${EMAIL_LINK_USED_TEXT}</h1>
<a id="open" href="/account">${EMAIL_CONFIRMED_BUTTON}</a>
</main>
<script>${PAGE_SCRIPT}</script>
</body>
</html>`;
}

export function emailConfirmedHeaders(): Record<string, string> {
    return {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow"
    };
}

import assert from "node:assert/strict";
import {test} from "node:test";
import vm from "node:vm";
import {EMAIL_CONFIRMED_TEXT, EMAIL_LINK_USED_TEXT, emailConfirmedHeaders, emailConfirmedPage} from "./email-confirmed-page";

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const APPLE_MAIL_APP = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const CHROME = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const ANDROID_MAIL_APP = "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36";
const COMPUTER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const CODE = "?code=0f1e2d3c";
const SESSION = "#access_token=SECRET&refresh_token=SECRET2&type=signup";
const USED = "?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired";

/** Runs the page's own script the way a browser would. */
function open(arrivedWith: string, userAgent: string, maxTouchPoints = 0) {
    const url = new URL(`https://animaldex.app/auth/email${arrivedWith}`);
    const page = emailConfirmedPage();
    const elements: Record<string, {textContent: string; href: string}> = {
        text: {textContent: page.match(/<h1[^>]*>([^<]*)</)![1], href: ""},
        open: {textContent: "", href: page.match(/<a id="open" href="([^"]*)"/)![1]}
    };
    const seen = {address: url.pathname + url.search + url.hash, wentTo: ""};
    vm.runInNewContext(page.match(/<script>([\s\S]*)<\/script>/)![1], {
        location: {
            search: url.search, hash: url.hash, pathname: url.pathname,
            set href(to: string) { seen.wentTo = to; }
        },
        history: {replaceState: (_: unknown, __: string, to: string) => { seen.address = to; }},
        document: {getElementById: (id: string) => elements[id]},
        navigator: {userAgent, maxTouchPoints}
    });
    return {text: elements.text.textContent, button: elements.open.href, ...seen};
}

test("on the phone with the app, the app gets the whole link, by itself and from the button", () => {
    for (const agent of [SAFARI, CHROME]) {
        for (const link of [CODE, SESSION]) {
            const page = open(link, agent);
            assert.equal(page.text, EMAIL_CONFIRMED_TEXT);
            assert.equal(page.button, `animaldex://auth/confirmed${link}`);
            assert.equal(page.wentTo, page.button);
        }
    }
});

test("inside a mail app the page stays, and its button opens the app", () => {
    for (const agent of [APPLE_MAIL_APP, ANDROID_MAIL_APP]) {
        const page = open(CODE, agent);
        assert.equal(page.text, EMAIL_CONFIRMED_TEXT);
        assert.equal(page.button, `animaldex://auth/confirmed${CODE}`);
        assert.equal(page.wentTo, "");
    }
});

test("on a computer it says the email is confirmed; the button leads to AnimalDex on the web", () => {
    for (const link of [CODE, SESSION]) {
        const page = open(link, COMPUTER);
        assert.equal(page.text, EMAIL_CONFIRMED_TEXT);
        assert.equal(page.button, "/account");
        assert.equal(page.wentTo, "");
    }
    // An iPad calls itself a Mac.
    assert.equal(open(CODE, COMPUTER, 5).button, `animaldex://auth/confirmed${CODE}`);
});

test("a link tapped twice, or opened first by a scanner, says so and still opens the app", () => {
    for (const link of [USED, `#${USED.slice(1)}`, `${USED}#${USED.slice(1)}`]) {
        const page = open(link, APPLE_MAIL_APP);
        assert.equal(page.text, EMAIL_LINK_USED_TEXT);
        assert.equal(page.button, `animaldex://auth/confirmed${link}`);
    }
});

test("the code and the session leave the address bar; a reload still says it, and takes nobody away", () => {
    for (const link of [CODE, SESSION, USED]) assert.doesNotMatch(open(link, COMPUTER).address, /code|token|error|SECRET/);
    const reloaded = open(open(CODE, SAFARI).address.replace("/auth/email", ""), SAFARI);
    assert.deepEqual([reloaded.text, reloaded.button, reloaded.wentTo], [EMAIL_CONFIRMED_TEXT, "animaldex://auth/confirmed", ""]);
});

test("opened without a link it claims nothing", () => {
    for (const agent of [SAFARI, COMPUTER]) {
        const page = open("", agent);
        assert.equal(page.text, EMAIL_LINK_USED_TEXT);
        assert.equal(page.wentTo, "");
    }
});

test("the page asks nobody else for anything, and is kept nowhere", () => {
    assert.doesNotMatch(emailConfirmedPage(), /(?:src|href)="(?:https?:)?\/\//);
    assert.equal(emailConfirmedHeaders()["Cache-Control"], "private, no-store");
    assert.equal(emailConfirmedHeaders()["Referrer-Policy"], "no-referrer");
});

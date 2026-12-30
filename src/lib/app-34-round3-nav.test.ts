import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {appTabFor, isTextEntry, tabBarHiddenOn} from "@/lib/app-tab-bar";
import {HIDDEN_ENTRY_POINTS, entryHidden} from "@/lib/hidden-entry-points";
import {APP_NAV_WORDS_EN} from "@/lib/app-nav-words";
import {COMPANION_WORDS_EN} from "@/lib/companion-bond";

const APP = "src/app/[locale]/(authenticated)/app";
const PROFILE = "src/app/[locale]/(composited)/u/[handle]";
const read = (path: string) => readFileSync(path, "utf8");

test("R15: every page sits under its tab, and the bar stays off composers and the scanner", () => {
    assert.equal(appTabFor("/app"), "discover");
    assert.equal(appTabFor("/app/explore"), "discover");
    assert.equal(appTabFor("/p/abc"), "discover");
    assert.equal(appTabFor("/app/companions"), "talk");
    assert.equal(appTabFor("/app/collection"), "collection");
    assert.equal(appTabFor("/app/capture/123"), "collection");
    for (const path of ["/app/profile", "/app/settings/language", "/app/messages", "/app/notifications", "/app/missions", "/app/season"]) {
        assert.equal(appTabFor(path), "profile", path);
    }
    assert.equal(appTabFor("/app/capture"), null);
    assert.equal(tabBarHiddenOn("/app/capture"), true);
    assert.equal(tabBarHiddenOn("/app/messages/u1"), true);
    assert.equal(tabBarHiddenOn("/app/companions/group/g1"), true);
    // Talk shows the bar on arrival (contract notes, round 2); it goes only while the keyboard is up.
    assert.equal(tabBarHiddenOn("/app/companions"), false);
    assert.equal(tabBarHiddenOn("/app/messages"), false);
    assert.equal(tabBarHiddenOn("/app/capture/123"), false);
});

test("R15: the keyboard is up for text fields only", () => {
    assert.equal(isTextEntry({tagName: "TEXTAREA"}), true);
    assert.equal(isTextEntry({tagName: "INPUT", type: "search"}), true);
    assert.equal(isTextEntry({tagName: "INPUT", type: ""}), true);
    assert.equal(isTextEntry({tagName: "INPUT", type: "checkbox"}), false);
    assert.equal(isTextEntry({tagName: "INPUT", type: "file"}), false);
    assert.equal(isTextEntry({tagName: "TEXTAREA", readOnly: true}), false);
    assert.equal(isTextEntry({tagName: "DIV", isContentEditable: true}), true);
    assert.equal(isTextEntry({tagName: "BUTTON"}), false);
    assert.equal(isTextEntry(null), false);
});

test("R15: the shell draws the tab bar in D1 order with Capture the big round one, and no slide-over", () => {
    const bar = read(`${APP}/_components/app-tab-bar.tsx`);
    const order = ["left.map(item)", "data-testid=\"tab-bar-capture\"", "right.map(item)"].map((needle) => bar.indexOf(needle));
    assert.ok(order.every((at) => at > 0) && order[0] < order[1] && order[1] < order[2], String(order));
    assert.ok(bar.indexOf("tab: \"discover\"") < bar.indexOf("tab: \"talk\"") && bar.indexOf("tab: \"collection\"") < bar.indexOf("tab: \"profile\""));
    assert.match(bar, /lg:hidden/);
    assert.match(bar, /env\(safe-area-inset-bottom/);
    const shell = read(`${APP}/_components/app-shell.tsx`);
    assert.match(shell, /<AppTabBar/);
    assert.match(shell, /\[--app-tabbar-h:calc\(4\.625rem\+env\(safe-area-inset-bottom,0px\)\)\] lg:\[--app-tabbar-h:0px\]/);
    assert.doesNotMatch(shell, /variant="slideover"|data-testid="shell-menu"|setMenuOpen/);
    // The desktop keeps its sidebar.
    assert.match(shell, /variant="sidebar"/);
});

test("R8: no hamburger on Discover; Talk's hamburger opens the chat's side menu, its animals with the Ark glyph", () => {
    const discover = read(`${APP}/discover-home.tsx`);
    assert.doesNotMatch(discover, /explore-menu-button|toggleMenu|useAppShellMenuOpen/);
    assert.match(discover, /<CollectorsButton /);
    const chat = read(`${APP}/companions/companions-chat.tsx`);
    assert.match(chat, /const openSwitcher = useCallback\(\(\) => setSwitcherOpen\(true\), \[\]\);/);
    // Cards polish (2026-12-18): the animal switcher became the chat's side menu (options on top, chats under them).
    assert.match(chat, /<ChatSideMenu/);
    assert.doesNotMatch(chat, /<AnimalSwitcher/);
    assert.doesNotMatch(chat, /setBottomNavHidden\(true\)/);
    // "Ask another animal": the name alone and the glyph with no words. (The side menu's rows: recent-chat-row.test.ts.)
    assert.match(read(`${APP}/companions/companion-row.tsx`), /<ArkLifeTag captureId=\{lifeCaptureId\}[^>]*compact iconOnly interactive=\{false\}/);
    assert.doesNotMatch(read(`${APP}/_components/app-shell-chrome.tsx`), /toggleMenu/);
});

test("R8 (2026-12-18, as iOS): your own Profile's top bar: the Ark chip at the left, Messages and the ••• menu at the right; Notifications, Missions and your shop & earnings in the menu", () => {
    const rows = read(`${PROFILE}/profile-app-rows.tsx`);
    for (const href of ["/app/messages", "/app/notifications", "/ark", "/app/missions", "/app/shop", "/app/settings"]) assert.match(rows, new RegExp(`\\$\\{localePrefix\\}${href.replace(/\//g, "\\/")}`), href);
    // The Ark chip first, then Messages, then the menu; Missions and the shop are in the menu, not beside it.
    assert.ok(rows.indexOf('data-testid="profile-ark-chip"') < rows.indexOf('data-testid="profile-messages"'));
    assert.ok(rows.indexOf('data-testid="profile-messages"') < rows.indexOf('data-testid="profile-settings-activity"'));
    assert.ok(rows.indexOf('data-testid="profile-settings-activity"') < rows.indexOf('testId="profile-row-missions"'));
    assert.ok(rows.indexOf('testId="profile-row-missions"') < rows.indexOf('testId="profile-row-shop"'));
    assert.match(rows, /alive !== null && alive > 0 \? <span[^>]*>\{alive\}<\/span> : null/, "the number hides while it is unknown");
    assert.match(read(`${PROFILE}/profile-content.tsx`), /surface === "app"\s+\? <ProfileOwnTopBar /);
    assert.doesNotMatch(read(`${PROFILE}/profile-content.tsx`), /<ProfileAppRows/, "the four rows under the header are gone");
});

test("R9: the hidden features have no way in", () => {
    for (const key of Object.keys(HIDDEN_ENTRY_POINTS) as (keyof typeof HIDDEN_ENTRY_POINTS)[]) assert.equal(entryHidden(key), true, key);
    const chat = read("src/components/ask-animaldex/ask-conversation.tsx");
    assert.match(chat, /const debatesOffered = !entryHidden\("debates"\) && /);
    assert.match(read("src/components/ask-animaldex/talk-capabilities.tsx"), /entryHidden\("debates"\) \? null : <CapabilityChip icon=\{<LockIcon \/>\} label=\{words\.capDebates\}/);
    const discover = read(`${APP}/discover-home.tsx`);
    assert.match(discover, /if \(entryHidden\("debates"\) \|\| !debateWords/);
    assert.match(discover, /!feedbackPollAskedRef\.current && !entryHidden\("feedPolls"\)/);
    assert.match(read(`${APP}/explore/page.tsx`), /entryHidden\("debates"\) \? Promise\.resolve\(\[\]\) : getDiscoverDebates/);
    assert.match(read(`${APP}/_components/discover-capture-actions.tsx`), /if \(entryHidden\("gifts"\)\) return;/);
    assert.match(read(`${APP}/discover-timeline-cards.tsx`), /useAppFeatureFlag\("trades"\) && !entryHidden\("trades"\)/);
    const card = read(`${APP}/capture/[id]/capture-detail-client.tsx`);
    assert.match(card, /active: viewer\.isOwner && !entryHidden\("debates"\)/);
    assert.match(card, /capture\.isDiscoverable && !entryHidden\("gifts"\) \? <CaptureGiftsPanel/);
    const settings = read(`${APP}/settings/page.tsx`);
    for (const feature of ["creatorEarnings", "shop", "guideSales", "gifts", "trades", "debates"]) assert.match(settings, new RegExp(`entryHidden\\("${feature}"\\)`), feature);
    const profile = read(`${PROFILE}/profile-content.tsx`);
    assert.match(profile, /entryHidden\("diary"\) \? \["history", "stats"\]/);
    // The routes themselves stay, so deep links open.
    for (const page of ["debates/page.tsx", "trades/page.tsx", "shop/page.tsx", "guides/page.tsx", "settings/gifts/page.tsx", "missions/page.tsx"]) {
        assert.ok(read(`${APP}/${page}`).length > 0, page);
    }
    // Earnings have no page of their own any more. The server forwards at once: a page that forwards itself loads first.
    assert.match(read("next.config.js"), /source: `\$\{prefix\}\/app\/earnings`,\s+destination: `\$\{prefix\}\/app\/shop`,\s+permanent: false/);
});

test("the privacy policy's link to the Diary's switch opens the Diary, whose tab is hidden", () => {
    const policy = read("src/data/privacy-policy.md");
    assert.ok(policy.includes("The switch is on the Diary page of the profile on our website: [animaldex.app/app/profile?tab=diary](https://animaldex.app/app/profile?tab=diary)."));
    assert.ok(policy.includes("Choose on our website whether others can see their Diary."));
    const profile = read(`${PROFILE}/profile-content.tsx`);
    assert.match(profile, /surface === "app" && viewer\.isOwner && \([^)]*requestedTab === "diary"\)/);
    assert.match(profile, /drawerTab && !own\.includes\(drawerTab\) \? \[\.\.\.own, drawerTab\] : own/);
    assert.match(profile, /activeTab === "diary" && viewer\.isOwner \? \([\s\S]{0,80}<ProfileDiaryTab/);
    assert.match(read(`${PROFILE}/profile-diary.tsx`), /<DiaryVisibilityBand/);
    assert.match(read(`${APP}/profile/page.tsx`), /ProfilePageBody\(\{locale: params\.locale, handle: username, surface: "app"\}\)/);
});

test("R8/R15 words: the English source and the bundle shape agree", () => {
    assert.deepEqual(COMPANION_WORDS_EN.ark.appNav, APP_NAV_WORDS_EN);
    const en = JSON.parse(read("src/data/locales/en.json")) as {companions: {ark: {appNav: Record<string, string>}}};
    assert.deepEqual(en.companions.ark.appNav, APP_NAV_WORDS_EN);
    const de = JSON.parse(read("src/data/locales/ark/de.json")) as {companions: {ark: {appNav: Record<string, string>}}};
    assert.deepEqual(Object.keys(de.companions.ark.appNav).sort(), Object.keys(APP_NAV_WORDS_EN).sort());
});

test("R8/R15 polish: Discover's header is the trophy circle + one centred pill (lockup + For You); the bar floats as the apps' capsule", () => {
    const discover = read(`${APP}/discover-home.tsx`);
    const header = discover.slice(discover.indexOf("function DiscoverTopBar("), discover.indexOf("function FeaturedPanel("));
    // Trophy, the pill, and a spacer as wide as the trophy, so the pill sits on the screen's centre line.
    assert.match(header, /grid-cols-\[2\.875rem_minmax\(0,1fr\)_2\.875rem\]/);
    assert.match(header, /<CollectorsButton /);
    assert.match(header, /justify-self-center/);
    assert.match(header, /<BrandLockup /);
    assert.match(header, /\{navWords\.forYou\}/);
    // No wide wordmark image, no dropdown (the web has one scope).
    assert.doesNotMatch(header, /<img |flex-1|chevron/);
    const bar = read(`${APP}/_components/app-tab-bar.tsx`);
    assert.match(bar, /data-testid="app-tab-bar"/);
    const nav = bar.slice(bar.indexOf("<nav"), bar.indexOf("</nav>"));
    for (const look of ["rounded-full", "inset-x-3", "backdrop-blur", "env(safe-area-inset-bottom"]) assert.ok(nav.includes(look), look);
    // The apps' icons: Talk is chat bubbles, not a paw.
    assert.match(bar, /\{tab: "talk", href: "\/app\/companions", icon: "talk"/);
    assert.doesNotMatch(bar, /"companions"|AppIcon/);
    assert.equal(APP_NAV_WORDS_EN.forYou, "For you");
});

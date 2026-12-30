/**
 * Ark Lite's page (`src/lib/ark-lite.ts` says what and for whom): the Ark without the 3D world. Plain DOM, as the live
 * log and bars are, so the apps' embed and /ark draw the same thing.
 *
 * - Its ripple (C34-ARKLITE, `src/lib/ark-ripple.ts`, drawn by `ripple-view.ts`, loaded on its own): pick an animal, its
 *   lesson, the web of what it touched this week, what changed, and your part, all from the record.
 * - "Latest on the Ark" (`src/lib/ark-lite-feed.ts`): the record as it comes, newest first, with a Live dot; it reads
 *   the server's record every 30 s while shown, and new lines light up as they land.
 * - The reader's own animals.
 * - Where they are: each region's kinds; a tapped kind lists its animals and who brought each one (decision 359).
 *
 * Privacy: the record's lines name species only; a founder is named only as the 3D Ark's box names one (the founders
 * read's @handle, while the server names founders), never a Voyager label or a display name.
 */

import {heartFill, heartsAria, knownHeartNumbers} from "@/lib/heart-numbers";
import type {LiteStageEnd} from "@/ark-scene/lite/arrival-stage";
import {meetPicture, meetPlace, meetRetryMs, meetTryMs, meetsAsItself} from "@/ark-scene/lite/meet-look";
import {displayLength} from "@/ark-scene/sizes";
import type {ArkAnimal, ArkSnapshot} from "@/ark-scene/types";
import type {ArkFounders} from "@/lib/ark-founders";
import type {ArkBroodWords} from "@/lib/ark-broods";
import {decodeArkEvents} from "@/lib/ark-life";
import {arkLiveLineText} from "@/lib/ark-live-log";
import {crisisText} from "@/ark-scene/live/crisis-lines";
import {escapeItems, escapeText} from "@/ark-scene/live/escape-lines";
import {courtItems, courtText} from "@/ark-scene/live/court-lines";
import {closeCallText, rescueItems, rescueText} from "@/ark-scene/live/hearts-lines";
import {broodText} from "@/ark-scene/live/brood-lines";
import {arkLiveTextOf, arkSeenWordsOf, type ArkLiveWordsIn} from "@/ark-scene/live/controller";
import {arkSeenStateText, arkSeenStates} from "@/ark-scene/seen/hooks";
import {ARK_LITE_DRIP_MAX_MS, ARK_LITE_DRIP_MIN_MS, ARK_LITE_DRIP_SPREAD_MS, ARK_LITE_FEED_BACK_MS, ARK_LITE_FEED_LONG, ARK_LITE_FEED_PENDING_MAX, ARK_LITE_FEED_POLL_MS, ARK_LITE_FEED_SHORT, arkLiteFeedBroods, arkLiteFeedFromEvents, arkLiteFeedLines, arkLiteFeedMerge, arkLiteFeedSeed, type ArkLiteFeedEntry, arkLiteFeedOf, arkLiteFeedWho, ARK_LITE_MINE_SHORT} from "@/lib/ark-lite-feed";
import {ARK_PLACEHOLDER_ICON, arkIconFallback, isArkPlaceholderSlug} from "@/ark-scene/placeholder-icon";
import {arkLiteKindAnimals, arkLiteModel, arkLiteWords, type ArkLiteKind, type ArkLiteMine, type ArkLiteModel, type ArkLiteViewWords} from "@/lib/ark-lite";
import {arkAgoText} from "@/lib/ark-loading";
import {arkComputerLink, arkLiteWarnWords, arkNeeds3dWarning, arkRead3dOk, arkRemember3dOk, type ArkLiteWarnWords} from "@/lib/ark-lite-warning";
import {arkSelectionExtras, arkTalkable} from "@/lib/ark-selection-extras";
import {fillArkWords} from "@/lib/ark-words";
import {arkNowMs, arkSyncClock} from "@/ark-scene/shared-clock";

type Loose = Record<string, unknown> | null | undefined;

export type ArkLiteOptions = {
    /** The Ark's words (`ark` of /api/ark/words, or the page's); null: English. */
    words: Loose;
    locale: string;
    /** The icon of a model slug (the species icons). */
    iconUrl: (slug: string) => string;
    /** The poster behind it (the 3D Ark's own opening view). */
    posterUrl: string | null;
    /** "Open the 3D Ark" (or, once it has loaded behind, "The 3D Ark is ready"). */
    onOpen3d: () => void;
    /** A Talk tap; true when the host handled it (the link then does not navigate). */
    onTalk?: ((animal: Pick<ArkAnimal, "id" | "model_slug" | "name">) => boolean) | null;
    /** With `onTalk`: rows of other people's animals also get a Talk button, each animal answering for itself (`ark_talk_others`). Default: none. */
    talkOthers?: boolean;
    /** The site locale for the Talk links (`/id/talk/…`); null or "en": no prefix. */
    linkLocale?: string | null;
    /** The Talk pages' "Talk to a {animal}" / "Talk to an {animal}" (the words read's `talkPage`). */
    talk?: {a?: string | null; an?: string | null} | null;
    /** Survival (`?survival=1`): the picked or watched animal's own hunts, escapes and fights, on top of the record. */
    survival?: boolean;
    /** The server's record (`/api/ark/events`), or null: the snapshot's arrivals and births only. */
    eventsUrl?: string | null;
    /** A bringer's @handle tapped; true when the host handled it (the link then does not navigate). */
    onProfile?: ((handle: string) => boolean) | null;
    /** "Endangered now" (`/ark/endangered`, with the site locale's prefix) on the header, or null: no link (the apps' embed has its own native entry). */
    endangeredUrl?: string | null;
    /**
     * The 3D warning (D2, `arkNeeds3dWarning`): asked at each tap of "Open the 3D Ark"; true shows "Made for computers"
     * first (Open anyway / Copy or share the link for my computer). Absent: `phone`'s rule, else no warning (desktop).
     */
    warn3d?: (() => boolean) | null;
    /**
     * /ark's phone rule, without a `warn3d` of its own: true warns until "Open anyway" on this device (`ARK_3D_OK_KEY`).
     * Kept here, with Lite's code, so /ark's first JavaScript carries none of it.
     */
    phone?: (() => boolean) | null;
    /** "Open anyway" picked: remember it on the device. Absent: `ARK_3D_OK_KEY` in localStorage. */
    onAccept3d?: (() => void) | null;
    /** The link for my computer (`arkComputerLink`). Absent: this site's /ark, with the page's `?focus=`. */
    computerLink?: (() => string) | null;
    /** The link handed to the host to share (the apps' own share sheet); true when the host took it. */
    onShareLink?: ((url: string) => boolean) | null;
    /** The ripple read (`/api/ark/ripple`), or null: no ripple section (Lite as before). */
    rippleUrl?: string | null;
    /** The species card read (`/api/ark/species-card`: its Lesson), or null: the ripple without the Lesson line. */
    cardUrl?: string | null;
};

export type ArkLiteHandle = {
    root: HTMLElement;
    update: (snapshot: ArkSnapshot) => void;
    /** The animal the host is on (`ark:select`), or null: its kind is the one shown under "Pick an animal". */
    select: (animalId: string | null) => void;
    setHearts: (hearts: Readonly<Record<string, number>> | null) => void;
    setWords: (words: Loose, locale: string, talk?: {a?: string | null; an?: string | null} | null) => void;
    /** The 3D Ark loading behind: "Open the 3D Ark" becomes "The 3D Ark is ready". */
    set3dReady: (ready: boolean) => void;
    /** The founders read beside the snapshot (who brought which animal, while the server names founders). */
    setFounders: (founders: ArkFounders | null) => void;
    /** The host's Talk handler, and (`others`, once `ark_talk_others` is read) whether rows of other people's animals get a Talk button. */
    setOnTalk: (handler: ArkLiteOptions["onTalk"], others?: boolean) => void;
    setShown: (shown: boolean) => void;
    /** First Story stage 1: this animal's order drawn on the stage at the top of Lite, as the room acts it; null: no more. */
    watch: (ask: {animal: ArkAnimal; name: string | null; modelBase: string; reducedMotion: boolean; visible: () => boolean; covered?: () => number; url: string; placed?: (at: {top: number; bottom: number; feet: number} | null) => void; acting?: (order: string) => void} | null) => void;
    /**
     * Lane ARRIVAL-SCENE: a person's new animal comes in on a small stage at the top (`arrival-stage.ts`), when it can be
     * drawn soon enough; else nothing changes. `visible`: the host shows the page now; `told`: it has started, or it will not play.
     */
    arrive: (ask: {animal: ArkAnimal; name: string | null; modelBase: string; reducedMotion: boolean; visible: () => boolean; covered?: () => number; meet?: boolean; told: (state: "started" | "none") => void}) => void;
    dispose: () => void;
};

const STYLE_ID = "ark-lite-style";
const FONT = "var(--font-sans, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif)";
const CSS = `
.arkl{position:absolute;inset:0;z-index:3;overflow:hidden;background:#0e140e;color:rgba(255,252,244,.96);font:500 13px/1.35 ${FONT};-webkit-tap-highlight-color:transparent}
.arkl[hidden]{display:none}
.arkl-bg{position:absolute;inset:0;background-size:cover;background-position:center;opacity:.55}
.arkl-bg::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(14,20,14,.25) 0,rgba(14,20,14,.82) 38%,rgba(14,20,14,.94) 100%)}
.arkl-scroll{position:absolute;inset:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.arkl-col{box-sizing:border-box;max-width:34rem;margin:0 auto;padding:calc(16px + env(safe-area-inset-top,0px) + var(--ark-inset-top,0px)) 16px calc(40px + env(safe-area-inset-bottom,0px) + var(--ark-inset-bottom,0px))}
.arkl-head{display:flex;flex-direction:column;gap:6px;margin-bottom:18px}
.arkl-title{margin:0;font:700 22px/1.15 ${FONT};letter-spacing:-.01em}
.arkl-titlerow{display:flex;align-items:center;gap:0}
.arkl-help{flex:none;display:inline-grid;place-items:center;width:44px;height:44px;margin:-10px 0;margin-inline-start:-6px;padding:0;border:0;border-radius:22px;background:none;color:rgba(255,252,244,.6);cursor:pointer}
.arkl-help svg{display:block}
.arkl-help:hover{color:rgba(255,252,244,.92)}
.arkl-help:focus-visible{outline:2px solid #a7f432;outline-offset:-4px}
.arkl-sub{margin:0;color:rgba(255,252,244,.66);font-size:12.5px}
.arkl-chip{align-self:flex-start;margin-top:4px;padding:4px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(14,20,14,.6);font-weight:600;font-size:12px;font-variant-numeric:tabular-nums}
.arkl-open{display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin-top:10px}
.arkl-btn{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:8px 14px;border-radius:12px;border:1px solid rgba(200,250,99,.5);background:rgba(200,250,99,.1);color:#e7fdb8;font:700 13.5px/1.2 ${FONT};cursor:pointer}
.arkl-btn .dot{width:7px;height:7px;border-radius:4px;background:#c8fa63;display:none}
.arkl-btn.ready{background:#c8fa63;color:#14200c;border-color:#c8fa63}
.arkl-btn.ready .dot{display:inline-block;background:#14200c}
.arkl-note{margin:0;color:rgba(255,252,244,.55);font-size:11.5px}
.arkl-h{margin:20px 0 8px;font:700 12px/1.2 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:#c8fa63}
.arkl-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.arkl-card{display:flex;align-items:flex-start;gap:12px;padding:10px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:rgba(14,20,14,.72);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.arkl-icon{flex:none;width:40px;height:40px;border-radius:20px;background:#f6f1e7;display:flex;align-items:center;justify-content:center;overflow:hidden}
.arkl-icon img{width:34px;height:34px;object-fit:contain}
.arkl-main{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}
.arkl-name{font:700 14px/1.25 ${FONT};overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.arkl-meta{color:rgba(255,252,244,.66);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.arkl-hearts{color:#ff6b7a;font-size:12px;letter-spacing:1px}
.arkl-hearts .off,.arkl-hearts .half{color:rgba(255,255,255,.25)}
.arkl-hearts .half{position:relative;display:inline-block}
.arkl-hearts .half::before{content:"♥";position:absolute;inset-block:0;inset-inline-start:0;width:50%;overflow:hidden;color:#ff6b7a}
.arkl-tl{margin-top:6px;padding:6px 8px;border-radius:10px;background:rgba(255,255,255,.06)}
.arkl-tl .agb{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;text-decoration:underline;text-decoration-color:rgba(255,252,244,.3);text-underline-offset:3px}
.arkl-tl .agb:focus-visible{outline:2px solid #a7f432;outline-offset:2px}
.arkl-tl .agi{display:inline-grid;place-items:center;width:14px;height:14px;border:1px solid rgba(255,252,244,.4);border-radius:50%;font:800 9px/1 ${FONT};text-decoration:none}
.arkl-tl .agw{margin:4px 0 0;font:500 12px/1.4 ${FONT};color:rgba(255,252,244,.72)}
.arkl-tl .hd{position:relative;margin:0;padding-inline-end:16px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:12px;row-gap:2px;align-items:start;cursor:pointer;list-style:none}
.arkl-tl .hd>.tt{grid-column:1;grid-row:1}
.arkl-tl .hd>.vv{grid-column:1;grid-row:2}
.arkl-tl .hd .ch{grid-column:2;grid-row:1/3;display:flex;flex-direction:column;gap:2px;min-width:0}
.arkl-tl .hd::-webkit-details-marker{display:none}
.arkl-tl .hd .tr{grid-column:1/-1;margin-top:2px}
.arkl-tl .hd .tr{display:flex;align-items:flex-start;gap:4px;font:600 11.5px/1.35 ${FONT};color:rgba(255,252,244,.7)}
.arkl-tl .hd .tr.up{color:#7fd68f}
.arkl-tl .hd .tr.down{color:#ffb454}
.arkl-tl .hd .tr .ar{font-style:normal;font-size:9px;line-height:17px;flex:none}
.arkl-tl .mn{margin:4px 0 0;color:rgba(255,252,244,.85);font-size:11.5px;line-height:1.35}
.arkl-tl .mn.pw{font-weight:600;color:#c8fa63}
.arkl-tl .hd::after{content:"";width:6px;height:6px;margin-inline-start:2px;border-inline-end:1.6px solid rgba(255,252,244,.5);border-bottom:1.6px solid rgba(255,252,244,.5);transform:rotate(45deg);position:absolute;inset-inline-end:2px;top:4px}
.arkl-tl details[open]>.hd::after{transform:translateY(3px) rotate(225deg)}
.arkl-tl .tt{font:700 10px/1.25 ${FONT};letter-spacing:.05em;text-transform:uppercase;color:rgba(255,252,244,.55)}
.arkl-tl .vv{font:700 15px/1.25 ${FONT};color:rgba(255,252,244,.98)}
.arkl-tl ul{list-style:none;margin:4px 0 0;padding:0}
.arkl-tl li{position:relative;padding-inline-start:10px;color:rgba(255,252,244,.72);font-size:11.5px;line-height:1.35}
.arkl-tl li::before{content:"";position:absolute;inset-inline-start:0;top:.55em;width:4px;height:4px;border-radius:2px;background:rgba(255,252,244,.4)}
.arkl-tl .nn{margin:4px 0 0;color:rgba(255,252,244,.5);font-size:11px;font-style:italic;line-height:1.35}
.arkl-tl .ag{margin:0;display:flex;align-items:center;gap:6px;font:600 12.5px/1.3 ${FONT};color:rgba(255,252,244,.9)}
.arkl-tl .tt{display:inline-flex;align-items:center;gap:6px}
.arkl-tl .sw{display:inline-block;flex:none;width:8px;height:8px;border-radius:2px;background:rgba(255,252,244,.5)}
.arkl-tl .sw.end{background:#7fd68f}
.arkl-tl[data-tone="risk"] .sw.end{background:#ffb454}
.arkl-tl .bar{display:flex;align-items:stretch;height:8px;margin:4px 0;border-radius:4px;overflow:hidden;background:rgba(255,255,255,.1)}
.arkl-tl .bar .done{background:rgba(255,252,244,.5)}
.arkl-tl .bar .tick{flex:none;width:2px;background:#fff}
.arkl-tl .bar .gap{flex:1;min-width:0}
.arkl-tl .bar .end{min-width:6px;background:#7fd68f}
.arkl-tl[data-tone="risk"] .bar .end{background:#ffb454}
.arkl-nmrow{display:flex;align-items:center;gap:8px;min-width:0}
.arkl-nmrow .arkl-name{flex:1;min-width:0}
.arkl-talk{flex:none;display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;margin:-4px -4px -4px 0;border-radius:18px;background:#c8fa63;color:#14200c;text-decoration:none}
.arkl-talk svg{display:block}
.arkl-region{padding:12px;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:rgba(14,20,14,.72);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.arkl-rtop{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-weight:700}
.arkl-rtop .n{font-variant-numeric:tabular-nums;color:rgba(255,252,244,.8)}
.arkl-bar{height:4px;margin:8px 0 10px;border-radius:2px;background:rgba(255,255,255,.12);overflow:hidden}
.arkl-bar span{display:block;height:100%;border-radius:2px;background:#c8fa63}
.arkl-kinds{display:flex;flex-wrap:wrap;gap:8px}
.arkl-kind{display:flex;align-items:center;gap:6px;padding:3px 9px 3px 3px;border-radius:999px;background:rgba(255,255,255,.07);font-size:12px;max-width:100%}
.arkl-kind.mine{box-shadow:inset 0 0 0 1.5px #c8fa63}
.arkl-kind .i{flex:none;width:26px;height:26px;border-radius:13px;background:#f6f1e7;display:flex;align-items:center;justify-content:center;overflow:hidden}
.arkl-kind .i img{width:22px;height:22px;object-fit:contain}
.arkl-kind .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.arkl-kind .c{color:rgba(255,252,244,.6);font-variant-numeric:tabular-nums}
.arkl-more{align-self:center;color:rgba(255,252,244,.55);font-size:11.5px}
button.arkl-kind{border:0;color:inherit;font:inherit;cursor:pointer;text-align:left}
button.arkl-kind.open{background:rgba(200,250,99,.22)}
button.arkl-more{border:0;background:none;padding:6px 4px;font:600 11.5px/1.2 ${FONT};cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.arkl-endangered{display:inline-flex;align-items:center;min-height:44px;margin-top:4px;color:#c8fa63;font-weight:700;text-decoration:underline;text-underline-offset:3px}
.arkl-hint{margin:-2px 0 8px;color:rgba(255,252,244,.55);font-size:11.5px}
.arkl-who{list-style:none;margin:10px 0 0;padding:8px 0 0;border-top:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;gap:6px}
.arkl-who li{display:flex;justify-content:space-between;gap:10px;font-size:12px;line-height:1.3}
.arkl-who .w{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.arkl-who .w b{font-weight:700}
.arkl-who .w .by{color:rgba(255,252,244,.72)}
.arkl-who a{color:#c8fa63;font-weight:700;text-decoration:none}
.arkl-who .you{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;background:#c8fa63;color:#14200c;font-size:10.5px;font-weight:700}
.arkl-who .ago{flex:none;color:rgba(255,252,244,.5);font-variant-numeric:tabular-nums}
.arkl-who li:has(.arkl-talk){align-items:center}
.arkl-who li:has(.arkl-talk) .w{white-space:normal}
.arkl-who .ago{margin-left:auto}
.arkl-who button.arkl-talk{width:30px;height:30px;margin:0 -4px 0 0;border:0;cursor:pointer}
.arkl-feedh{display:flex;align-items:center;gap:8px}
.arkl-live{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:rgba(255,107,122,.16);color:#ff8d98;font-size:10.5px;letter-spacing:.06em}
.arkl-live i{width:7px;height:7px;border-radius:4px;background:#ff5a6c;animation:arkl-pulse 1.6s ease-in-out infinite}
.arkl-live.off{background:rgba(255,255,255,.08);color:rgba(255,252,244,.5)}
.arkl-live.off i{background:rgba(255,255,255,.35);animation:none}
@keyframes arkl-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.35;transform:scale(.7)}}
.arkl-feed{list-style:none;margin:0;padding:4px 0;border-radius:14px;border:1px solid rgba(255,255,255,.1);background:rgba(14,20,14,.72);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
.arkl-ev{display:flex;align-items:center;gap:10px;padding:7px 12px;font-size:12.5px;line-height:1.3}
.arkl-ev+.arkl-ev{border-top:1px solid rgba(255,255,255,.06)}
.arkl-ev .i{flex:none;width:28px;height:28px;border-radius:14px;background:#f6f1e7;display:flex;align-items:center;justify-content:center;overflow:hidden}
.arkl-ev .i img{width:24px;height:24px;object-fit:contain}
.arkl-ev .t{flex:1;min-width:0}
.arkl-ev .ago{flex:none;color:rgba(255,252,244,.5);font-size:11px;font-variant-numeric:tabular-nums}
.arkl-ev.new{animation:arkl-new 2.4s ease-out}
@keyframes arkl-new{0%{background:rgba(200,250,99,.32)}100%{background:transparent}}
.arkl-feedmore{display:block;margin:6px auto 0;border:0;background:none;color:rgba(255,252,244,.7);font:600 12px/1.2 ${FONT};padding:6px 10px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.arkl-warn{position:absolute;inset:0;z-index:5;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55)}
.arkl-warn[hidden]{display:none}
.arkl-sheet{box-sizing:border-box;width:100%;max-width:30rem;margin:0 auto;padding:20px 18px calc(18px + env(safe-area-inset-bottom,0px) + var(--ark-inset-bottom,0px));border-top:1px solid rgba(255,255,255,.14);background:rgba(20,26,20,.97);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);display:flex;flex-direction:column;gap:10px}
@media (min-width:640px){.arkl-warn{align-items:center}.arkl-sheet{border:1px solid rgba(255,255,255,.14)}}
.arkl-sheet h2{margin:0;font:700 18px/1.25 ${FONT}}
.arkl-sheet p{margin:0 0 6px;color:rgba(255,252,244,.78);font-size:14px;line-height:1.4}
.arkl-sheet button{min-height:46px;padding:10px 14px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:rgba(255,252,244,.96);font:700 14px/1.2 ${FONT};cursor:pointer;text-align:center}
.arkl-sheet button.go{background:#c8fa63;border-color:#c8fa63;color:#14200c}
.arkl-sheet button.close{border:0;background:none;color:rgba(255,252,244,.6);font-weight:600;min-height:40px}
.arkl-sheet.help{border-radius:20px 20px 0 0}
@media (min-width:640px){.arkl-sheet.help{border-radius:20px}}
.arkl-sheet.help button{margin-top:4px;border-radius:14px}
.arkl-sheet .done{min-height:18px;color:#c8fa63;font-size:12.5px;font-weight:600;text-align:center}
html.ark-meeting{background:#0e140e}
html.ark-meeting body *{visibility:hidden!important}
html.ark-meeting .arkl-stage,html.ark-meeting .arkl-stage *{visibility:visible!important}
@media (prefers-reduced-motion:reduce){.arkl-live i,.arkl-ev.new{animation:none}}
`;

function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function str(value: unknown, fallback: string): string {
    return typeof value === "string" && value.trim() ? value : fallback;
}

function sub(words: Loose, key: string): Record<string, unknown> {
    const value = words?.[key];
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function icon(className: string, slug: string | null, iconUrl: (slug: string) => string): HTMLElement {
    // (No icon of its own, or one that fails or is known missing: the placeholder figure, as the bars show.)
    const box = el("span", className);
    const img = el("img");
    img.alt = "";
    img.decoding = "async";
    img.loading = "lazy";
    img.addEventListener("error", arkIconFallback);
    const url = slug && !isArkPlaceholderSlug(slug) ? iconUrl(slug) : "";
    img.src = url || ARK_PLACEHOLDER_ICON;
    box.appendChild(img);
    return box;
}

/** The chat bubble the 3D Ark's box uses for Talk (`selection-bars.ts`). */
const CHAT_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 12a7.5 7.5 0 0 1-11.2 6.5L4 20l1.5-4.3A7.5 7.5 0 1 1 20 12z"/></svg>`;

/** The header's "?": a circle with a question mark (the same line weight as the chat bubble). */
const HELP_ICON = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9.5"/><path d="M9.2 9.3a2.9 2.9 0 0 1 5.6.9c0 1.9-2.8 2.4-2.8 4.2"/><circle cx="12" cy="17.4" r=".55" fill="currentColor"/></svg>`;

export function mountArkLite(host: HTMLElement, options: ArkLiteOptions): ArkLiteHandle {
    ensureStyle();
    let words: Loose = options.words;
    let locale = options.locale || "en";
    let lite: ArkLiteViewWords = arkLiteWords(sub(words, "liteView"));
    let warn: ArkLiteWarnWords = arkLiteWarnWords(sub(words, "liteView"));
    let snapshot: ArkSnapshot | null = null;
    let hearts: Readonly<Record<string, number>> | null = null;
    let ready = false;
    let talk = options.talk ?? null;
    let onTalk = options.onTalk ?? null;
    let talkOthers = options.talkOthers ?? false;
    let founders: ArkFounders | null = null;
    let shown = true;
    let disposed = false;
    /** The record read so far, newest first; the lines drawn last (new ones light up); "Show more" open. */
    let feed: ArkLiteFeedEntry[] = [];
    const drawn = new Set<string>();
    let feedLong = false;
    let feedOk = true;
    // (LOCATION round 2: from the shared clock, the server's: the feed's times are the server's, not this device's. Set at
    // the first read, after the clock's first sync has had its moment; the lite view syncs it too, the scene may not run.)
    let cursor = null as number | null;
    if (!(globalThis as {__arkClockSyncOff?: boolean}).__arkClockSyncOff) void arkSyncClock().catch(() => undefined);
    let reading = false;
    /** Regions with all their kinds shown; the kind whose animals are listed ("region|key"). */
    const allKinds = new Set<string>();
    let openKind: string | null = null;

    const root = el("div", "arkl");
    root.dataset.arkLite = "1";
    const bg = el("div", "arkl-bg");
    if (options.posterUrl) bg.style.backgroundImage = `url("${options.posterUrl}")`;
    const scroll = el("div", "arkl-scroll");
    const col = el("div", "arkl-col");
    scroll.appendChild(col);
    root.appendChild(bg);
    root.appendChild(scroll);
    host.appendChild(root);

    const number = (n: number) => n.toLocaleString(locale);
    /** An arrival's stage while there is one, and what ends it. */
    let stage: HTMLElement | null = null;
    let endStage: (() => void) | null = null;
    let stageAsk = 0;
    /** The first meeting that is up (the animal has come in): it can be given orders where it stands. */
    let met: {id: string; stage: LiteStageEnd; still: () => void} | null = null;
    /** A first meeting asked for: until it is over there is nothing else on the page, to see, to touch or to read out. */
    const meeting = (on: boolean) => document.documentElement.classList.toggle("ark-meeting", on);
    const clearStage = () => {
        meeting(false);
        stageAsk++;
        endStage?.();
        endStage = null;
        stage = null;
    };
    const feedBox = el("section");
    // The ripple (C34-ARKLITE): its own module, fetched once Lite is up; the box keeps its place across redraws.
    const rippleBox = el("div");
    const mineBox = el("div");
    const who = new Map<string, Set<string>>();
    let mineId: string | null = null;
    let ripple: import("@/ark-scene/lite/ripple-view").ArkRippleHandle | null = null;
    let rippleOn: string | null = null;
    if (options.rippleUrl) {
        const rippleUrl = options.rippleUrl;
        void import("@/ark-scene/lite/ripple-view").then(({mountArkRipple}) => {
            if (disposed) return;
            ripple = mountArkRipple(rippleBox, {rippleUrl, cardUrl: options.cardUrl ?? null, iconUrl: options.iconUrl, words, locale});
            ripple.select(rippleOn);
            if (snapshot) ripple.update(snapshot);
        });
    }

    function liveText() {
        return arkLiveTextOf({live: sub(words, "live"), replay: sub(words, "replay"), activity: sub(words, "activity")} as ArkLiveWordsIn);
    }

    function renderFeed() {
        const lines = arkLiteFeedLines(feed, feedLong ? ARK_LITE_FEED_LONG : ARK_LITE_FEED_SHORT);
        renderMine();
        if (!lines.length) {
            feedBox.replaceChildren();
            return;
        }
        const first = drawn.size === 0;
        const head = el("h2", "arkl-h arkl-feedh");
        head.appendChild(el("span", undefined, lite.latest));
        const live = el("span", `arkl-live${feedOk && options.eventsUrl ? "" : " off"}`);
        live.appendChild(el("i"));
        live.appendChild(el("span", undefined, lite.live));
        head.appendChild(live);
        const list = el("ul", "arkl-feed");
        list.setAttribute("aria-live", "polite");
        const text = liveText();
        const now = new Date();
        for (const line of lines) {
            const fresh = !first && !drawn.has(line.id);
            const item = el("li", `arkl-ev${fresh ? " new" : ""}`);
            item.appendChild(icon("i", line.slug, options.iconUrl));
            // (V1: an escape's own words, both animals named, as the 3D log says it; E4: the crisis layer's.)
            item.appendChild(el("span", "t", broodText(line.item) ?? crisisText(line.item, text) ?? sayLine(line.item, text)));
            item.appendChild(el("span", "ago", arkAgoText(line.at, now, locale)));
            list.appendChild(item);
        }
        for (const line of lines) for (const id of line.ids) drawn.add(id);
        const toggle = el("button", "arkl-feedmore", feedLong ? lite.showLess : lite.showMore);
        toggle.type = "button";
        toggle.addEventListener("click", () => {
            feedLong = !feedLong;
            renderFeed();
        });
        feedBox.replaceChildren(head, list);
        if (arkLiteFeedLines(feed, ARK_LITE_FEED_SHORT + 1).length > ARK_LITE_FEED_SHORT) feedBox.appendChild(toggle);
    }

    function sayLine(item: ArkLiteFeedEntry["item"], text: ReturnType<typeof liveText>): string {
        return broodText(item) ?? crisisText(item, text) ?? escapeText(item, text, locale) ?? courtText(item, text, locale) ?? rescueText(item, text, locale) ?? closeCallText(item, text, locale) ?? arkLiveLineText(item, text, locale);
    }

    /** Survival: what the record says happened to the picked or watched animal, newest first; nothing until there is some. */
    function renderMine() {
        const animal = options.survival && mineId ? snapshot?.animals.find((candidate) => candidate.id === mineId) ?? null : null;
        const lines = animal ? arkLiteFeedLines(arkLiteFeedOf(feed, who, animal.id), ARK_LITE_MINE_SHORT) : [];
        if (!animal || !lines.length) {
            mineBox.replaceChildren();
            return;
        }
        const head = el("h2", "arkl-h arkl-feedh");
        head.appendChild(el("span", undefined, animal.name));
        const list = el("ul", "arkl-feed");
        const text = liveText();
        const now = new Date();
        for (const line of lines) {
            const item = el("li", "arkl-ev");
            item.appendChild(icon("i", line.slug, options.iconUrl));
            item.appendChild(el("span", "t", sayLine(line.item, text)));
            item.appendChild(el("span", "ago", arkAgoText(line.at, now, locale)));
            list.appendChild(item);
        }
        mineBox.replaceChildren(head, list);
    }

    function addFeed(entries: ArkLiteFeedEntry[]) {
        if (!entries.length) return;
        feed = arkLiteFeedMerge(feed, entries);
        renderFeed();
    }

    /** Lines read but not shown yet: the engine moves once a minute, so a read brings a burst; they come in one by one
     * over the next read's wait (owner 12-09: "it doesn't seem to update in real-time"). The first read shows at once. */
    let pending: ArkLiteFeedEntry[] = [];
    let readOnce = false;
    let lastShown = 0;
    let dripTimer: ReturnType<typeof setTimeout> | null = null;
    function queueFeed(entries: ArkLiteFeedEntry[]) {
        if (!entries.length) return;
        if (!readOnce) {
            feed = arkLiteFeedMerge(feed, entries);
            return;
        }
        const known = new Set([...feed, ...pending].map((entry) => entry.id));
        const fresh = entries.filter((entry) => !known.has(entry.id));
        const all = [...pending, ...fresh].sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0) || a.id.localeCompare(b.id));
        const over = Math.max(0, all.length - ARK_LITE_FEED_PENDING_MAX);
        if (over) feed = arkLiteFeedMerge(feed, all.slice(0, over));
        pending = all.slice(over);
        scheduleDrip();
    }
    function scheduleDrip() {
        if (dripTimer || !pending.length || disposed) return;
        const gap = Math.min(ARK_LITE_DRIP_MAX_MS, Math.max(ARK_LITE_DRIP_MIN_MS, Math.floor(ARK_LITE_DRIP_SPREAD_MS / Math.max(1, pending.length))));
        dripTimer = setTimeout(() => {
            dripTimer = null;
            if (disposed) return;
            const next = pending.shift();
            if (next && visible()) {
                // Shown now: it goes on top (its time is when it is shown, within the minute the engine stepped).
                lastShown = Math.max(arkNowMs(), lastShown + 1, Date.parse(next.at) || 0);
                feed = arkLiteFeedMerge(feed, [{...next, at: new Date(lastShown).toISOString()}]);
                renderFeed();
            } else if (next) {
                feed = arkLiteFeedMerge(feed, [next]);
            }
            scheduleDrip();
        }, gap);
    }

    function readFeed(again = 0) {
        const url = options.eventsUrl;
        if (!url || reading || disposed) return;
        reading = true;
        const from = (cursor ??= arkNowMs() - ARK_LITE_FEED_BACK_MS);
        const since = new Date(from).toISOString();
        let more = false;
        fetch(`${url}?since=${encodeURIComponent(since)}`, {cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {events?: unknown; available?: boolean; more?: boolean} | null) => {
                if (disposed) return;
                feedOk = Boolean(body && body.available !== false);
                if (!body || !feedOk) return;
                const events = decodeArkEvents(body.events ?? [], snapshot);
                let newest = from;
                for (const event of events) newest = Math.max(newest, Date.parse(event.at) || 0);
                more = body.more === true && newest > from;
                cursor = newest;
                const incoming: ArkLiteFeedEntry[] = [...arkLiteFeedFromEvents(events, body.events ?? [])];
                // BROODS: the record's brood rows, in the 3D log's words (`brood-lines.ts`): words only, as the escapes below.
                const broodLines = arkLiteFeedBroods(body.events ?? [], {words: sub(words, "broods") as ArkBroodWords | null, text: liveText(), locale, brood: () => null});
                incoming.push(...broodLines);
                // V1: the record's escapes too (the 3D log reads them from the rows, `escape-lines.ts`): "A Plains Zebra got
                // away from an African Lion". Words only here: Ark Lite has no world to act them in.
                const rows = Array.isArray(body.events) ? body.events as Array<{id?: unknown; kind?: unknown; at?: unknown; animal?: {model_slug?: unknown} | null}> : [];
                const escapes = escapeItems(rows, -Infinity, () => false).flatMap((item) => {
                    const row = rows.find((candidate) => candidate && candidate.kind === "escaped" && `event:${String(candidate.id)}` === item.id);
                    return row && typeof row.at === "string" ? [{id: String(item.id), at: row.at, item, slug: typeof row.animal?.model_slug === "string" ? row.animal.model_slug : null}] : [];
                });
                if (escapes.length) {
                    for (const entry of escapes) cursor = Math.max(cursor ?? from, Date.parse(entry.at) || 0);
                    incoming.push(...escapes);
                }
                // A heart a survived attack (`hearts-lines.ts`, behind the server's `hearts_escape`): an animal found starving and
                // taken into care. The same words as the 3D log's; nothing with the switch off.
                const rescues = rescueItems(rows, -Infinity, () => false).flatMap((item) => {
                    const row = rows.find((candidate) => candidate && candidate.kind === "fed" && `event:${String(candidate.id)}` === item.id);
                    return row && typeof row.at === "string" ? [{id: String(item.id), at: row.at, item, slug: typeof row.animal?.model_slug === "string" ? row.animal.model_slug : null}] : [];
                });
                if (rescues.length) {
                    for (const entry of rescues) cursor = Math.max(cursor ?? from, Date.parse(entry.at) || 0);
                    incoming.push(...rescues);
                }
                if (options.survival) {
                    arkLiteFeedWho(rows, who);
                    // Fights and courtships (the record's `contest` / `courting` rows), words as the 3D log's.
                    for (const item of courtItems(rows, -Infinity, () => false)) {
                        const row = rows.find((candidate) => candidate && `event:${String(candidate.id)}` === item.id);
                        if (row && typeof row.at === "string") incoming.push({id: String(item.id), at: row.at, item, slug: typeof row.animal?.model_slug === "string" ? row.animal.model_slug : null});
                    }
                }
                queueFeed(incoming);
            })
            .catch(() => {
                feedOk = false;
            })
            .finally(() => {
                reading = false;
                if (disposed) return;
                renderFeed();
                if (more && again < 3) readFeed(again + 1);
                else readOnce = true;
            });
    }

    const visible = () => shown && !disposed && (typeof document === "undefined" || document.visibilityState !== "hidden");
    // Every 30 s while shown: the record since the newest line, and the lines' times moved on.
    const timer = setInterval(() => {
        if (!visible()) return;
        if (options.eventsUrl) readFeed();
        else renderFeed();
    }, ARK_LITE_FEED_POLL_MS);
    const onVisible = () => {
        if (visible()) readFeed();
    };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);

    // The 3D warning (D2): "Made for computers", over Lite, until a choice; focus goes back to the button after.
    let warning: HTMLElement | null = null;
    const phone = options.phone;
    const warn3d = options.warn3d ?? (phone ? () => arkNeeds3dWarning({phone: phone(), accepted: arkRead3dOk()}) : null);
    const accept3d = options.onAccept3d ?? arkRemember3dOk;
    const computerLink = options.computerLink ?? (() => typeof location !== "undefined" ? arkComputerLink(location.origin, new URLSearchParams(location.search).get("focus")) : arkComputerLink(""));
    function closeWarning(back: HTMLElement | null) {
        warning?.remove();
        warning = null;
        back?.focus?.();
    }
    function showWarning(from: HTMLElement) {
        closeWarning(null);
        const layer = el("div", "arkl-warn");
        layer.dataset.arkLiteWarn = "1";
        const sheet = el("div", "arkl-sheet");
        sheet.setAttribute("role", "dialog");
        sheet.setAttribute("aria-modal", "true");
        const title = el("h2", undefined, warn.warnTitle);
        title.id = "arkl-warn-title";
        sheet.setAttribute("aria-labelledby", title.id);
        sheet.appendChild(title);
        sheet.appendChild(el("p", undefined, warn.warnBody));
        const go = el("button", "go", warn.warnOpen);
        go.type = "button";
        go.dataset.arkLiteWarnOpen = "1";
        go.addEventListener("click", () => {
            accept3d();
            closeWarning(null);
            options.onOpen3d();
        });
        const share = el("button", undefined, warn.warnShare);
        share.type = "button";
        share.dataset.arkLiteWarnShare = "1";
        const done = el("p", "done");
        done.setAttribute("role", "status");
        done.setAttribute("aria-live", "polite");
        share.addEventListener("click", () => {
            const url = computerLink();
            if (options.onShareLink?.(url)) return;
            const nav = typeof navigator !== "undefined" ? navigator : null;
            const copy = () => {
                const write = nav?.clipboard?.writeText?.(url);
                if (write) void write.then(() => { done.textContent = warn.warnCopied; }).catch(() => { done.textContent = url; });
                else done.textContent = url;
            };
            // A phone's own share sheet where there is one (send it to yourself), else the clipboard.
            if (nav && typeof nav.share === "function") void nav.share({title: warn.warnTitle, url}).catch((error: unknown) => {
                if (!(error instanceof DOMException && error.name === "AbortError")) copy();
            });
            else copy();
        });
        const close = el("button", "close", warn.warnClose);
        close.type = "button";
        close.addEventListener("click", () => closeWarning(from));
        sheet.append(go, share, done, close);
        layer.appendChild(sheet);
        layer.addEventListener("click", (event) => {
            if (event.target === layer) closeWarning(from);
        });
        layer.addEventListener("keydown", (event) => {
            if (event.key === "Escape") closeWarning(from);
        });
        root.appendChild(layer);
        warning = layer;
        go.focus();
    }

    // The header's "?" (owner 12-11): what Ark Lite is for, in a small sheet like the warning's; focus goes back to the "?".
    let helpLayer: HTMLElement | null = null;
    function closeHelp(back: HTMLElement | null) {
        helpLayer?.remove();
        helpLayer = null;
        back?.focus?.();
    }
    function showHelp(from: HTMLElement) {
        closeHelp(null);
        closeWarning(null);
        const layer = el("div", "arkl-warn");
        layer.dataset.arkLiteHelp = "1";
        const sheet = el("div", "arkl-sheet help");
        sheet.setAttribute("role", "dialog");
        sheet.setAttribute("aria-modal", "true");
        const title = el("h2", undefined, lite.helpTitle);
        title.id = "arkl-help-title";
        sheet.setAttribute("aria-labelledby", title.id);
        const close = el("button", undefined, str(words?.close, "Close"));
        close.type = "button";
        close.dataset.arkLiteHelpClose = "1";
        close.addEventListener("click", () => closeHelp(from));
        sheet.append(title, el("p", undefined, lite.helpBody), close);
        layer.appendChild(sheet);
        layer.addEventListener("click", (event) => {
            if (event.target === layer) closeHelp(from);
        });
        layer.addEventListener("keydown", (event) => {
            if (event.key === "Escape") closeHelp(from);
        });
        root.appendChild(layer);
        helpLayer = layer;
        close.focus();
    }

    function header(model: ArkLiteModel): HTMLElement {
        const head = el("header", "arkl-head");
        const titleRow = el("div", "arkl-titlerow");
        // (/ark has its own h1 over this; in the apps this page stands alone.)
        titleRow.appendChild(el(document.querySelector("h1:not(.arkl-title)") ? "h2" : "h1", "arkl-title", lite.title));
        const help = el("button", "arkl-help");
        help.type = "button";
        help.dataset.arkLiteHelpOpen = "1";
        help.setAttribute("aria-label", lite.helpTitle);
        help.setAttribute("aria-haspopup", "dialog");
        help.innerHTML = HELP_ICON;
        help.addEventListener("click", () => showHelp(help));
        titleRow.appendChild(help);
        head.appendChild(titleRow);
        head.appendChild(el("p", "arkl-sub", lite.subtitle));
        const loader = sub(words, "loader");
        const chipText = fillArkWords(str(sub(words, "hud").chip ?? loader.chip, "{count} aboard"), {count: number(model.animals)});
        const species = model.species === 1 ? str(words?.speciesOne, "1 species") : fillArkWords(str(words?.speciesOther, "{count} species"), {count: number(model.species)});
        if (snapshot) head.appendChild(el("span", "arkl-chip", `${chipText} · ${species}`));
        const open = el("div", "arkl-open");
        const button = el("button", `arkl-btn${ready ? " ready" : ""}`);
        button.type = "button";
        button.appendChild(el("span", "dot"));
        button.appendChild(el("span", undefined, ready ? lite.ready3d : lite.open3d));
        button.addEventListener("click", () => {
            if (!ready && warn3d?.()) showWarning(button);
            else options.onOpen3d();
        });
        open.appendChild(button);
        if (!ready) open.appendChild(el("p", "arkl-note", lite.slowNote));
        head.appendChild(open);
        if (options.endangeredUrl) {
            const link = el("a", "arkl-endangered", str(sub(words, "endangered").title, "Endangered now"));
            link.href = options.endangeredUrl;
            head.appendChild(link);
        }
        return head;
    }

    function heartsRow(count: number): HTMLElement {
        const row = el("span", "arkl-hearts");
        row.setAttribute("role", "img");
        row.setAttribute("aria-label", heartsAria(str(sub(words, "hearts").label, "{n} of {max} hearts"), count, knownHeartNumbers().max));
        for (let i = 0; i < Math.max(knownHeartNumbers().max ?? 3, count); i++) {
            const fill = heartFill(i, count);
            row.appendChild(el("span", fill === "full" ? undefined : fill === "half" ? "half" : "off", "♥"));
        }
        return row;
    }

    function mineCard(animal: ArkLiteMine): HTMLElement {
        const item = el("li", "arkl-card");
        item.appendChild(icon("arkl-icon", animal.placeholder ? null : animal.slug, options.iconUrl));
        const main = el("div", "arkl-main");
        const nameRow = el("div", "arkl-nmrow");
        nameRow.appendChild(el("span", "arkl-name", animal.name));
        main.appendChild(nameRow);
        const regions = sub(words, "regions");
        const zones = sub(words, "zones");
        const where = [str(regions[animal.region], ""), str(zones[animal.zone], "")].filter(Boolean).join(" · ");
        if (where) main.appendChild(el("span", "arkl-meta", where));
        const origin = animal.origin === "born"
            ? str(sub(words, "life").bornAboard, "Born on the Ark")
            : `${str(words?.arrived, "Arrived")} ${arkAgoText(animal.arrivedAt, new Date(), locale)}`;
        main.appendChild(el("span", "arkl-meta", origin));
        if (animal.hearts !== null) main.appendChild(heartsRow(animal.hearts));
        item.appendChild(main);
        // The life block (decision 389; owner 2026-11-20: every animal): age, life stage and "Estimated time left", drawn by a lazily loaded module.
        const full = snapshot?.animals.find((candidate) => candidate.id === animal.id);
        if (full) {
            const slot = el("div", "arkl-tlslot");
            main.appendChild(slot);
            void import("@/lib/ark-time-left-dom").then(({fillArkTimeLeft}) => fillArkTimeLeft(slot, full, snapshot, words, locale, () => slot.isConnected && !disposed));
        }
        // Talk: a round chat icon at the end of the name line (owner 12-09: "any talk button, make it a chat icon"), as the
        // 3D Ark's box; its words are the button's label for a screen reader.
        const extras = arkSelectionExtras({
            animal: {name: animal.name, model_slug: animal.slug, placeholder: animal.placeholder, origin: animal.origin},
            founder: null,
            words: {talkA: talk?.a ?? null, talkAn: talk?.an ?? null},
            locale: options.linkLocale ?? null
        });
        if (extras.talk) {
            const talk = el("a", "arkl-talk");
            talk.innerHTML = CHAT_ICON;
            talk.setAttribute("aria-label", extras.talk.label);
            talk.title = extras.talk.label;
            talk.href = extras.talk.href;
            talk.addEventListener("click", (event) => {
                if (onTalk?.({id: animal.id, model_slug: animal.slug, name: animal.name})) event.preventDefault();
            });
            nameRow.appendChild(talk);
        }
        return item;
    }

    function byline(animal: {name: string; origin: "arrived" | "born"; handle: string | null}): HTMLElement | null {
        const extras = arkSelectionExtras({
            animal: {name: animal.name, model_slug: "", placeholder: true, origin: animal.origin},
            founder: animal.handle ? {handle: animal.handle} : null,
            words: {broughtBy: str(sub(sub(words, "founders"), "card").broughtBy, ""), bornAboard: str(sub(words, "life").bornAboard, "")},
            locale: options.linkLocale ?? null
        });
        const by = extras.byline;
        if (!by) return null;
        const span = el("span", "by");
        if (by.kind === "text") {
            span.textContent = by.text;
            return span;
        }
        const [before, after = ""] = by.template.split("{name}");
        span.appendChild(document.createTextNode(before));
        const link = el("a", undefined, `@${by.handle}`);
        link.href = by.href;
        link.addEventListener("click", (event) => {
            if (options.onProfile?.(by.handle)) event.preventDefault();
        });
        span.appendChild(link);
        if (after) span.appendChild(document.createTextNode(after));
        return span;
    }

    function whoList(region: string, kind: ArkLiteKind): HTMLElement {
        const list = el("ul", "arkl-who");
        const {animals, more} = arkLiteKindAnimals(snapshot, founders, region, kind.key);
        const now = new Date();
        // E6's read (`animal.state`, none while its flag is off): what one is doing now, said in words as the 3D box says it.
        const states = new Map(arkSeenStates(snapshot).map((state) => [state.id, state]));
        for (const animal of animals) {
            const row = el("li");
            const who = el("span", "w");
            who.appendChild(el("b", undefined, animal.name));
            const by = byline(animal);
            if (by) {
                who.appendChild(document.createTextNode(" · "));
                who.appendChild(by);
            }
            if (animal.mine) who.appendChild(el("span", "you", lite.you));
            // V1 (E3's `lone`, only while the last-animal rules are on): a lone founder, said in words (the card's, `ark.life.lone`).
            if (animal.lone) who.appendChild(el("span", "you", String(sub(words, "life").lone || "Lone founder")));
            const state = states.get(animal.id);
            if (state) who.appendChild(el("span", "you", arkSeenStateText(state, state.kind === "stalking" && state.target ? snapshot?.animals.find((other) => other.id === state.target)?.name ?? null : null, arkSeenWordsOf(words as ArkLiveWordsIn))));
            row.appendChild(who);
            row.appendChild(el("span", "ago", arkAgoText(animal.arrivedAt, now, locale)));
            // Someone else's animal, answering for itself (ark_talk_others): only once the host can open that chat.
            if (onTalk && talkOthers && !animal.mine && arkTalkable({model_slug: kind.slug, placeholder: false})) {
                const extras = arkSelectionExtras({
                    animal: {name: animal.name, model_slug: kind.slug, placeholder: false, origin: animal.origin},
                    founder: null,
                    words: {talkA: talk?.a ?? null, talkAn: talk?.an ?? null},
                    locale: options.linkLocale ?? null
                });
                const button = el("button", "arkl-talk");
                button.type = "button";
                button.innerHTML = CHAT_ICON;
                button.setAttribute("aria-label", extras.talk?.label ?? animal.name);
                button.title = extras.talk?.label ?? animal.name;
                button.addEventListener("click", () => onTalk?.({id: animal.id, model_slug: kind.slug, name: animal.name}));
                row.appendChild(button);
            }
            list.appendChild(row);
        }
        if (more > 0) list.appendChild(el("li", "arkl-more", fillArkWords(lite.animalsMore, {count: number(more)})));
        return list;
    }

    function regionCard(region: ArkLiteModel["regions"][number]): HTMLElement {
        const card = el("li", "arkl-region");
        const top = el("div", "arkl-rtop");
        top.appendChild(el("span", undefined, str(sub(words, "regions")[region.region], region.region)));
        top.appendChild(el("span", "n", number(region.animals)));
        card.appendChild(top);
        const bar = el("div", "arkl-bar");
        const fill = el("span");
        fill.style.width = `${Math.round(region.share * 100)}%`;
        bar.appendChild(fill);
        card.appendChild(bar);
        const kinds = el("div", "arkl-kinds");
        const showAll = allKinds.has(region.region);
        let open: ArkLiteKind | null = null;
        for (const kind of showAll ? [...region.kinds, ...region.rest] : region.kinds) {
            const id = `${region.region}|${kind.key}`;
            if (openKind === id) open = kind;
            const chip = el("button", `arkl-kind${kind.mine > 0 ? " mine" : ""}${openKind === id ? " open" : ""}`);
            chip.type = "button";
            chip.setAttribute("aria-expanded", openKind === id ? "true" : "false");
            chip.appendChild(icon("i", kind.slug || null, options.iconUrl));
            chip.appendChild(el("span", "t", kind.name));
            chip.appendChild(el("span", "c", number(kind.count)));
            chip.addEventListener("click", () => {
                openKind = openKind === id ? null : id;
                render();
            });
            kinds.appendChild(chip);
        }
        if (region.rest.length) {
            const more = el("button", "arkl-more", showAll ? lite.showLess : fillArkWords(lite.kindsMore, {count: number(region.rest.length)}));
            more.type = "button";
            more.addEventListener("click", () => {
                if (showAll) allKinds.delete(region.region);
                else allKinds.add(region.region);
                render();
            });
            kinds.appendChild(more);
        }
        card.appendChild(kinds);
        if (open) card.appendChild(whoList(region.region, open));
        return card;
    }

    function render() {
        const model = arkLiteModel(snapshot, hearts);
        const top = scroll.scrollTop;
        col.replaceChildren();
        if (stage) col.appendChild(stage);
        col.appendChild(header(model));
        col.appendChild(mineBox);
        col.appendChild(rippleBox);
        col.appendChild(feedBox);
        if (model.mine.length) {
            col.appendChild(el("h2", "arkl-h", str(words?.myAnimals, "My animals")));
            const list = el("ul", "arkl-list");
            for (const animal of model.mine) list.appendChild(mineCard(animal));
            col.appendChild(list);
        }
        if (model.regions.length) {
            col.appendChild(el("h2", "arkl-h", lite.where));
            col.appendChild(el("p", "arkl-hint", lite.tapKind));
            const list = el("ul", "arkl-list");
            for (const region of model.regions) list.appendChild(regionCard(region));
            col.appendChild(list);
        }
        scroll.scrollTop = top;
    }

    render();
    readFeed();
    return {
        root,
        update: (next) => {
            snapshot = next;
            // Its newest arrivals and births at once (the record's own reading of them replaces these as it comes).
            feed = arkLiteFeedMerge(feed, arkLiteFeedSeed(next));
            renderFeed();
            render();
            ripple?.update(next);
        },
        select: (animalId) => {
            rippleOn = animalId;
            mineId = animalId;
            renderMine();
            ripple?.select(animalId);
        },
        setHearts: (next) => {
            hearts = next;
            render();
        },
        setWords: (next, nextLocale, nextTalk) => {
            words = next;
            if (nextTalk !== undefined) talk = nextTalk;
            locale = nextLocale || locale;
            lite = arkLiteWords(sub(words, "liteView"));
            warn = arkLiteWarnWords(sub(words, "liteView"));
            ripple?.setWords(words, locale);
            renderFeed();
            render();
        },
        set3dReady: (next) => {
            if (ready === next) return;
            ready = next;
            render();
        },
        setFounders: (next) => {
            founders = next;
            if (openKind) render();
        },
        setOnTalk: (next, others) => {
            onTalk = next ?? null;
            if (others !== undefined) talkOthers = others;
            render();
        },
        setShown: (next) => {
            const was = shown;
            shown = next;
            root.hidden = !next;
            if (!next) {
                closeWarning(null);
                clearStage();
            }
            if (next && !was) readFeed();
        },
        watch: (ask) => {
            // (The first meeting goes on, over the whole screen: this animal, there, does what it is told.)
            if (met && ask?.animal.id === met.id) {
                const {animal, url, acting} = ask;
                const up = met;
                up.still();
                void import("@/ark-scene/lite/order-watch").then(({startLiteOrder}) => {
                    if (disposed || met !== up) return;
                    const order = startLiteOrder({url, island: animal.island, animalId: animal.id, slug: animal.model_slug, length: Math.max(displayLength(animal), 0.02)});
                    up.still = () => order.stop();
                    up.stage.obey(order.now, acting);
                }, () => undefined);
                return;
            }
            clearStage();
            if (!ask) return;
            const {animal, name, modelBase, reducedMotion, visible, covered, url, placed, acting} = ask;
            mineId = animal.id;
            renderMine();
            const at = stageAsk;
            scroll.scrollTop = 0;
            void Promise.all([import("@/ark-scene/lite/arrival-stage"), import("@/ark-scene/lite/order-watch")]).then(([{mountLiteStage}, {startLiteOrder}]) => {
                if (disposed || at !== stageAsk) return;
                const order = startLiteOrder({url, island: animal.island, animalId: animal.id, slug: animal.model_slug, length: Math.max(displayLength(animal), 0.02)});
                const end = mountLiteStage({
                    animal,
                    name: name || animal.name,
                    icon: isArkPlaceholderSlug(animal.model_slug) ? null : options.iconUrl(animal.model_slug) || null,
                    modelBase,
                    reducedMotion,
                    covered,
                    visible: () => shown && visible() && document.visibilityState === "visible",
                    busy: () => openKind !== null,
                    open: (element) => {
                        stage = element;
                        col.prepend(element);
                    },
                    told: () => undefined,
                    act: order.now,
                    placed,
                    acting
                });
                endStage = () => {
                    order.stop();
                    end();
                };
            }, () => undefined);
        },
        arrive: ({animal, name, modelBase, reducedMotion, visible, covered, meet, told}) => {
            clearStage();
            // (Not surely the one in the photo: the app keeps the photo.)
            if (meet && !meetsAsItself(animal)) {
                told("none");
                return;
            }
            const ask = stageAsk;
            const place = meet ? meetPlace(animal.zone) : null;
            // (Asked for before even the stage's own code. One that did not come is asked for again with the model.)
            let picture = meet ? meetPicture(place) : null;
            if (meet) {
                meeting(true);
                scroll.scrollTop = 0;
            }
            const mount = (go: number) => void import("@/ark-scene/lite/arrival-stage").then(({mountLiteStage}) => {
                if (disposed || ask !== stageAsk) {
                    told("none");
                    return;
                }
                let refused = false;
                const mounted = mountLiteStage({
                    refused: () => {
                        refused = true;
                    },
                    animal,
                    name: name || animal.name,
                    icon: isArkPlaceholderSlug(animal.model_slug) ? null : options.iconUrl(animal.model_slug) || null,
                    modelBase,
                    reducedMotion,
                    covered,
                    meet: meet && picture ? {place, picture, tryMs: meetTryMs(go)} : undefined,
                    visible: () => shown && visible() && document.visibilityState === "visible",
                    busy: () => scroll.scrollTop > 40 || openKind !== null || root.querySelector("dialog,[role=dialog]") !== null,
                    open: (element) => {
                        stage = element;
                        col.prepend(element);
                    },
                    told: (state) => {
                        // (Closed again: not put back by the next redraw.)
                        if (state === "none" && ask === stageAsk) stage = null;
                        // (A first meeting that is over takes no more orders.)
                        if (state === "none" && ask === stageAsk) {
                            met?.still();
                            met = null;
                        }
                        if (state === "started" && meet && ask === stageAsk) met = {id: animal.id, stage: mounted, still: () => undefined};
                        // A first meeting whose model did not come (a weak connection) is tried again: the photo is still up.
                        const again = meet && state === "none" && !refused && !disposed && ask === stageAsk ? meetRetryMs(go) : null;
                        if (again === null) {
                            if (state === "none" && ask === stageAsk) meeting(false);
                            told(state);
                            return;
                        }
                        setTimeout(() => {
                            if (disposed || ask !== stageAsk) told("none");
                            else {
                                const before = picture;
                                picture = before && before.then((came) => came ?? meetPicture(place));
                                mount(go + 1);
                            }
                        }, again);
                    }
                });
                endStage = () => {
                    met?.still();
                    met = null;
                    mounted();
                };
            }, () => {
                if (ask === stageAsk) meeting(false);
                told("none");
            });
            mount(0);
        },
        dispose: () => {
            disposed = true;
            clearStage();
            ripple?.dispose();
            clearInterval(timer);
            if (dripTimer) clearTimeout(dripTimer);
            if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
            root.remove();
        }
    };
}

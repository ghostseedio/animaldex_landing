import type {ReactNode} from "react";
import {Capture, Icon, STAGE} from "@/app/[locale]/(composited)/ark/how-it-works/ark-how-visual";
import SeasonSign, {HEART} from "@/components/season/season-signs";
import type {ArkPageWords} from "@/lib/ark-week/page-words";
import type {ArkWeekWords} from "@/lib/ark-week/words";

/**
 * The rules of "Last one standing" as ten drawn scenes, a line each, in the look of the scenes before them (`ark-how-visual.tsx`; the first one
 * stays). Server components, no script: what moves is CSS, and with less motion each scene says the same standing still. Their sizes are pixels and
 * parts of the picture, so somebody with large letters still sees all of each; the line under it grows.
 */

const STYLE = `
@keyframes ark-rules-water { 0%,8% { transform: scale(2.07); opacity: 1 } 78% { transform: scale(1); opacity: 1 } 88%,100% { transform: scale(1); opacity: 0 } }
@keyframes ark-rules-heart { 0%,30% { transform: scale(1); opacity: 1 } 38% { transform: scale(1.3); opacity: 1 } 46%,96% { transform: scale(.4); opacity: 0 } 100% { transform: scale(1); opacity: 1 } }
@keyframes ark-rules-rest { 0%,42% { opacity: 1; transform: none } 52%,70% { opacity: .35; transform: scale(.88) } 80%,100% { opacity: 1; transform: none } }
.ark-rules-water { transform-origin: 496px 272px; animation: ark-rules-water 9s cubic-bezier(.4,0,.3,1) infinite; }
.ark-rules-heart { animation: ark-rules-heart 6s ease-in-out infinite; }
.ark-rules-rest { animation: ark-rules-rest 6s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .ark-rules-water, .ark-rules-heart, .ark-rules-rest { animation: none } .ark-rules-water, .ark-rules-heart { opacity: 0 } }
`;
export const ArkRulesStyle = () => <style dangerouslySetInnerHTML={{__html: STYLE}} />;

const Heart = ({size, className = ""}: {size: number; className?: string}) => <SeasonSign name="heart" size={size} className={`${HEART} ${className}`} />;

/** One heart of the five an animal can hold, and it goes: the animal rests, or is out. */
function Hearts() {
    return (
        <div className={`${STAGE} flex flex-col items-center justify-center gap-[9%]`}>
            <span className="ark-rules-rest"><Icon slug="domestic-cat" size={84} /></span>
            <div className="flex gap-[12px] text-white/20">
                <span className="relative">
                    <SeasonSign name="heart" size={34} />
                    <span className="ark-rules-heart absolute inset-0"><Heart size={34} /></span>
                </span>
                {[2, 3, 4, 5].map((place) => <SeasonSign key={place} name="heart" size={34} />)}
            </div>
        </div>
    );
}

/** Size of a drawing as a part of the scene's width. */
const part = (percent: number) => ({width: `${percent}%`, height: "auto", aspectRatio: "1"});

/** Grass, a rabbit, a fox and an eagle: each is food for the next. */
function Eats() {
    const arrow = (
        <svg viewBox="0 0 60 16" className="w-[7%] shrink-0 text-[#56b4e9] rtl:rotate-180" aria-hidden="true">
            <path d="M2 8h48" stroke="currentColor" strokeWidth={2.5} strokeDasharray="6 6" className="ark-how-dash" />
            <path d="M48 2l8 6-8 6" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
    return (
        <div className={`${STAGE} flex items-center justify-center gap-[2%]`}>
            <svg viewBox="0 0 32 32" className="w-[10%] shrink-0 text-primary-300" fill="currentColor" aria-hidden="true"><path d="M16 30V14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" /><path d="M16 16C8 16 5 10 5 4c7 0 11 4 11 12z" opacity=".9" /><path d="M16 20c6 0 10-4 11-11-6 0-11 3-11 11z" opacity=".7" /></svg>
            {arrow}
            <Icon slug="european-rabbit" size={52} style={part(13)} />
            {arrow}
            <Icon slug="red-fox" size={62} style={part(16)} />
            {arrow}
            <Icon slug="golden-eagle" size={62} style={part(16)} />
        </div>
    );
}

/** The line of the last water in `water.webp` (960 by 600). As the water stood before, it is the same line, wider. */
const SHORE = "M470 176C506 176 560 180 592 188C624 196 644 212 659 224C674 236 678 249 679 261C680 273 674 285 668 297C662 309 652 322 640 334C628 346 611 360 596 370C581 380 571 388 552 393C533 398 504 403 482 403C460 403 439 399 422 393C405 387 393 379 381 369C369 359 359 346 349 334C339 322 328 309 322 297C316 285 313 273 314 261C315 249 316 236 327 224C338 212 353 196 377 188C401 180 434 176 470 176Z";
const WATER = "rgb(52,105,100)";

/** One pool on three days: where the water stood, and what is left of it. */
function Water({days: [first, second, last]}: {days: readonly [string, string, string]}) {
    const stood = (size: number) => (
        <path d={SHORE} transform={`translate(496 272) scale(${size}) translate(-496 -272)`} fill={WATER} fillOpacity={0.34} stroke="rgba(255,255,255,0.6)" strokeWidth={2} strokeDasharray="7 6" vectorEffect="non-scaling-stroke" />
    );
    const tag = (day: string, top: string) => <span className="absolute left-1/2 -translate-x-1/2 rounded-tag bg-black/70 px-[8px] text-[13px] font-bold leading-[22px] text-white" style={{top}}>{day}</span>;
    return (
        <div className={STAGE}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/ark/week/water.webp" alt="" width={960} height={600} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
            <svg viewBox="0 0 960 600" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
                {stood(2.07)}
                {stood(1.5)}
                <path d={SHORE} fill={WATER} fillOpacity={0.94} className="ark-rules-water" />
            </svg>
            {tag(first, "calc(12.5% + 4px)")}
            {tag(second, "calc(21.6% + 10px)")}
            {tag(last, "calc(48% - 11px)")}
        </div>
    );
}

/** The island half in the sun and half in the night, with who is up in each. */
function DayNight() {
    return (
        <div className={STAGE}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ark/poster/wild-wide.webp" alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 bg-[#0a1440]/80 mix-blend-multiply [clip-path:polygon(58%_0,100%_0,100%_100%,42%_100%)]" />
            <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden="true">
                <circle cx="40" cy="36" r="26" fill="#fff6d8" opacity=".28" />
                <circle cx="40" cy="36" r="15" fill="#fff6d8" />
                <path d="M286 22a17 17 0 1 0 14 26a14 14 0 0 1 -14 -26Z" fill="#eef2ff" />
                <g fill="#fff">{[[214, 22, 1.4], [240, 46, 1.1], [255, 16, 1.6], [226, 70, 1], [300, 78, 1.2], [198, 48, 1]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>
            </svg>
            <span className="absolute bottom-[14%] left-[14%]"><Icon slug="meerkat" size={64} /></span>
            <span className="absolute bottom-[14%] right-[14%]"><Icon slug="barn-owl" size={64} /></span>
        </div>
    );
}

/** Two that graze together, and the hunter one of them saw in time. */
function Friends() {
    return (
        <div className={`${STAGE} flex items-center justify-center gap-[9%] px-[6%]`}>
            <span className="opacity-55"><Icon slug="african-lion" size={56} /></span>
            <svg viewBox="0 0 48 12" className="h-[12px] w-[40px] shrink-0 text-white/45" aria-hidden="true"><path d="M2 6h38" stroke="currentColor" strokeWidth={2.5} strokeDasharray="4 5" className="ark-how-dash" /></svg>
            <div className="relative flex -space-x-[12px] rtl:space-x-reverse">
                <Icon slug="ostrich" size={72} />
                <Icon slug="plains-zebra" size={72} />
                <span aria-hidden="true" className="ark-how-bob absolute -left-[8px] -top-[36px] flex h-[36px] w-[36px] items-center justify-center rounded-2xl rounded-br-tag bg-white font-display text-[20px] font-extrabold leading-none text-[#0d120f]">!</span>
                <span className="absolute -bottom-[36px] left-1/2 -translate-x-1/2 text-white"><SeasonSign name="friends" size={26} /></span>
            </div>
        </div>
    );
}

/** Two of a kind and their young: each parent has a heart more. */
function Young() {
    const parent = (
        <span className="relative">
            <Icon slug="plains-zebra" size={76} />
            <span className="ark-how-beat absolute -right-[12px] -top-[16px]"><Heart size={30} /></span>
        </span>
    );
    return (
        <div className={`${STAGE} flex items-end justify-center gap-[12px] pb-[17%]`}>
            {parent}
            <span className="ark-how-bob"><Icon slug="plains-zebra" size={44} /></span>
            {parent}
        </div>
    );
}

/** What somebody tells it, and the answer of an animal that has something else in mind. */
function Tell({say, answer}: {say: string; answer: string}) {
    const bubble = "max-w-[80%] rounded-2xl px-[16px] py-[10px] text-[16px] font-semibold leading-snug";
    return (
        <div className={`${STAGE} flex flex-col justify-center gap-[16px] px-[8%]`}>
            <p className={`${bubble} self-end rounded-br-tag bg-primary-400 text-canvas-950 rtl:rounded-bl-tag rtl:rounded-br-2xl`}>{say}</p>
            <div className="flex items-end gap-[10px]">
                <Icon slug="red-fox" size={52} />
                <p className={`${bubble} rounded-bl-tag bg-white text-[#0d120f] rtl:rounded-bl-2xl rtl:rounded-br-tag`}>{answer}</p>
            </div>
        </div>
    );
}

/** The last ten round the pool, and the one left standing, as it ended in the example week. */
function LastTen() {
    return (
        <div className={STAGE}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/ark/week/day-8.webp" alt="" width={960} height={720} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover [object-position:50%_65%]" />
        </div>
    );
}

/** A rabbit and an elephant level on the scales, and the rest of the island beside them where there is room (two columns wide at lg). */
function Scales() {
    const pan = (slug: string, left: string) => <span className="absolute top-[57%] flex w-[26%] -translate-x-1/2 -translate-y-full justify-center" style={{left}}><Icon slug={slug} size={40} style={part(100)} /></span>;
    return (
        <div className={`${STAGE} flex items-center justify-center gap-[7%] px-[5%] lg:aspect-[33/10]`}>
            <div className="relative aspect-[16/10] h-[62%] shrink-0 sm:h-[58%] md:h-[62%] lg:h-[80%]">
                <svg viewBox="0 0 160 100" className="h-full w-full" aria-hidden="true">
                    <path d="M80 14v70M50 84h60" stroke="rgba(255,255,255,0.75)" strokeWidth="4" strokeLinecap="round" />
                    <path d="M30 30h100" stroke="rgba(255,255,255,0.75)" strokeWidth="4" strokeLinecap="round" />
                    <circle cx="80" cy="14" r="6" fill="#c8fa63" />
                    <path d="M30 30 16 58h28z M130 30l-14 28h28z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="2.5" strokeLinejoin="round" />
                    <path d="M14 58a16 7 0 0 0 32 0z M114 58a16 7 0 0 0 32 0z" fill="#c8fa63" />
                </svg>
                {pan("european-rabbit", "18.75%")}
                {pan("african-bush-elephant", "81.25%")}
            </div>
            <div className="hidden grid-cols-4 gap-[10px] sm:grid md:hidden lg:grid">
                {["red-fox", "plains-zebra", "golden-eagle", "meerkat", "african-lion", "domestic-goat", "great-white-shark", "house-sparrow"].map((slug) => <Icon key={slug} slug={slug} size={44} />)}
            </div>
        </div>
    );
}

export type ArkRulesScene = {id: string; title: string; line: string; picture: ReactNode};

/** `days`: the names of three days of the falling water, Tuesday to Sunday. */
export function arkRulesScenes(how: ArkPageWords["how"], week: ArkWeekWords, days: readonly [string, string, string]): ArkRulesScene[] {
    return [
        {id: "start", title: how.start, line: how.startLine, picture: <Capture />},
        {id: "hearts", title: how.hearts, line: how.heartsLine, picture: <Hearts />},
        {id: "food", title: how.food, line: how.foodLine, picture: <Eats />},
        {id: "water", title: how.water, line: how.waterLine, picture: <Water days={days} />},
        {id: "day", title: how.day, line: how.dayLine, picture: <DayNight />},
        {id: "friends", title: how.friends, line: how.friendsLine, picture: <Friends />},
        {id: "young", title: how.young, line: how.youngLine, picture: <Young />},
        {id: "tell", title: how.tell, line: how.tellLine, picture: <Tell say={week.tellHide} answer={how.no} />},
        {id: "last", title: how.last, line: how.lastLine, picture: <LastTen />},
        {id: "fair", title: how.fair, line: how.fairLine, picture: <Scales />}
    ];
}

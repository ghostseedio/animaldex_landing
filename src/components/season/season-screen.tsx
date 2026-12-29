"use client";

import dynamic from "next/dynamic";

/** The page's room before anything is drawn in it: the circle, all dark, where it will stand. */
const Waiting = () => (
    <div className="relative -mx-4 -my-7 min-h-[80vh] bg-canvas-950 [box-shadow:0_0_0_100vmax_#07100B] [clip-path:inset(0_-100vmax_-100vmax)] sm:-mx-7 lg:-mx-10 lg:-my-10" aria-busy="true">
        <div className="mx-auto w-[296px] pt-[74px] xl:mx-0 xl:w-[452px] xl:pt-[46px] xl:[margin-inline-start:54px]">
            <div className="aspect-square rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.13)_1.2px,transparent_1.6px)] bg-[length:6px_6px]" />
        </div>
    </div>
);

/** Only in the browser: days and times are in the time zone of whoever looks, and what they have seen is kept there. */
const SeasonScreen = dynamic(() => import("@/components/season/season-page"), {ssr: false, loading: Waiting});
export default SeasonScreen;

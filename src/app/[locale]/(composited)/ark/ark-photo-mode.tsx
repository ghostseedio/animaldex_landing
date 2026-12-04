"use client";

import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import type {ArkPhotoApi, ArkPhotoSettings, ArkPhotoSubject} from "@/ark-scene/types";
import {PHOTO_FILTERS, PHOTO_NO_MARK_PRO, type PhotoFilterId} from "@/ark-scene/photo-filters";
import {PHOTO_ASPECTS, finishPhoto, frameIn, loadPhotoMark, photoFile, type PhotoAspectId} from "@/ark-scene/photo-mode";
import {canShareFile, shareFile, shareFileName} from "@/ark-scene/share-image";
import {photoPro, trackPhoto} from "@/ark-scene/photo-pro";

/**
 * Photo mode over the Ark (lane LOOK brief 2, coordinator 70, 2026-12-04): the world held still, every other control
 * hidden (`ark-view.tsx`), a free camera (drag to turn, pinch or wheel to zoom, two fingers or right drag to pan, W A S D
 * Q E to fly on a keyboard), and the look: filters, the hour (this picture only), exposure, the lens, the depth of field
 * on the picked animal, roll, the frame. The shutter takes a photo at up to twice the screen's resolution, with the
 * animal's name and the AnimalDex mark; then share (a phone's share sheet), save, or copy a link to the Ark on that animal.
 *
 * Square panels, capsule buttons (the site's rule); dark glass over the world, as the Ark's own controls.
 */

export type ArkPhotoWords = {
    title: string;
    close: string;
    tapHint: string;
    focusOn: string;
    eye: string;
    thirds: string;
    filters: string;
    light: string;
    lens: string;
    frame: string;
    hour: string;
    now: string;
    exposure: string;
    zoom: string;
    blur: string;
    roll: string;
    caption: string;
    mark: string;
    pro: string;
    shutter: string;
    share: string;
    save: string;
    copyLink: string;
    copied: string;
    back: string;
    seenOn: string;
    filterNames: Record<PhotoFilterId, string>;
    frameNames: Record<PhotoAspectId, string>;
};

export const ARK_PHOTO_WORDS_EN: ArkPhotoWords = {
    title: "Photo",
    close: "Close photo mode",
    tapHint: "Tap an animal to focus on it",
    focusOn: "Focus",
    eye: "Animal's eye",
    thirds: "Grid",
    filters: "Filters",
    light: "Light",
    lens: "Lens",
    frame: "Frame",
    hour: "Time of day",
    now: "Now",
    exposure: "Exposure",
    zoom: "Lens",
    blur: "Background blur",
    roll: "Tilt",
    caption: "Animal's name",
    mark: "AnimalDex mark",
    pro: "Pro",
    shutter: "Take photo",
    share: "Share",
    save: "Save",
    copyLink: "Copy link",
    copied: "Link copied",
    back: "Back",
    seenOn: "Seen on the AnimalDex Ark",
    filterNames: {natural: "Natural", golden: "Golden", bw: "B&W", vivid: "Vivid", film: "Film", misty: "Misty", night: "Night vision"},
    frameNames: {screen: "Full", "9:16": "9:16", "4:5": "4:5", "1:1": "1:1", "16:9": "16:9"}
};

const GLASS = "border border-white/[0.14] bg-[rgba(14,20,14,0.82)] text-[#fffcf4] backdrop-blur-md";
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c8fa63]";
const CHIP = `inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold transition-colors ${FOCUS}`;

/** The lens slider: 0-1 on a log scale from 16 to 200 mm. */
const LENS_MIN = 16;
const LENS_MAX = 200;
const lensOf = (t: number) => LENS_MIN * Math.pow(LENS_MAX / LENS_MIN, t);
const lensT = (mm: number) => Math.log(mm / LENS_MIN) / Math.log(LENS_MAX / LENS_MIN);

const hourLabel = (hours: number) => {
    const h = Math.floor(hours) % 24;
    const m = Math.round((hours - Math.floor(hours)) * 60) % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

function Icon({d, className = "h-[18px] w-[18px]"}: {d: string; className?: string}) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={d} />
        </svg>
    );
}

const LOCK = "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z";

function Slider({label, value, min, max, step, onChange, shown}: {label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void; shown: string}) {
    return (
        <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
            <span className="flex items-baseline justify-between text-[11px] font-bold uppercase tracking-[0.12em] text-white/60">
                {label}
                <span className="font-semibold normal-case tracking-normal tabular-nums text-white/85">{shown}</span>
            </span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="h-8 w-full accent-[#a7f432]" />
        </label>
    );
}

type Props = {
    api: ArkPhotoApi;
    onClose: () => void;
    /** The page's path (with its locale), for the link to the Ark on the animal. */
    localePath: string;
    words?: ArkPhotoWordsIn;
};

type Shot = {file: File; url: string; subject: ArkPhotoSubject | null};

/** The page's `ark.photoMode` words, any key missing (English then). */
export type ArkPhotoWordsIn = Partial<Omit<ArkPhotoWords, "filterNames" | "frameNames">> & {filterNames?: Partial<ArkPhotoWords["filterNames"]>; frameNames?: Partial<ArkPhotoWords["frameNames"]>};

export default function ArkPhotoMode({api, onClose, localePath, words: given}: Props) {
    const words: ArkPhotoWords = given
        ? {...ARK_PHOTO_WORDS_EN, ...given, filterNames: {...ARK_PHOTO_WORDS_EN.filterNames, ...given.filterNames}, frameNames: {...ARK_PHOTO_WORDS_EN.frameNames, ...given.frameNames}}
        : ARK_PHOTO_WORDS_EN;
    const [settings, setSettings] = useState<ArkPhotoSettings>(() => api.settings());
    const [subject, setSubject] = useState<ArkPhotoSubject | null>(null);
    const [tab, setTab] = useState<"filters" | "light" | "lens" | "frame">("filters");
    const [aspect, setAspect] = useState<PhotoAspectId>("screen");
    const [thirds, setThirds] = useState(false);
    const [caption, setCaption] = useState(true);
    const [mark, setMark] = useState(true);
    const [pro, setPro] = useState(() => photoPro.isPro());
    const [shot, setShot] = useState<Shot | null>(null);
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState<string | null>(null);
    const [box, setBox] = useState({width: 0, height: 0});
    const layer = useRef<HTMLDivElement | null>(null);
    const depthOfField = useMemo(() => api.depthOfField(), [api]);

    // In and out: the world held, and let go as the mode closes.
    useEffect(() => {
        api.enter();
        setSettings(api.settings());
        api.listen(setSubject);
        return () => {
            api.listen(null);
            api.exit();
        };
    }, [api]);
    useEffect(() => photoPro.onChange(() => setPro(photoPro.isPro())), []);
    useEffect(() => {
        const element = layer.current;
        if (!element) return;
        const observer = new ResizeObserver(() => setBox({width: element.clientWidth, height: element.clientHeight}));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    useEffect(() => () => {
        if (shot) URL.revokeObjectURL(shot.url);
    }, [shot]);
    useEffect(() => {
        if (!note) return;
        const timer = window.setTimeout(() => setNote(null), 2600);
        return () => window.clearTimeout(timer);
    }, [note]);

    const change = useCallback(
        (next: Partial<ArkPhotoSettings>) => {
            api.set(next);
            setSettings(api.settings());
        },
        [api]
    );

    // The keyboard: Esc closes (the photo first, then the mode); W A S D fly, Q E down and up, Shift faster.
    useEffect(() => {
        const held = new Set<string>();
        let raf = 0;
        let last = 0;
        const tick = (stamp: number) => {
            const dt = last ? Math.min((stamp - last) / 1000, 0.05) : 1 / 60;
            last = stamp;
            const speed = (held.has("ShiftLeft") || held.has("ShiftRight") ? 24 : 6) * dt;
            const axis = (plus: string, minus: string) => (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);
            const right = axis("KeyD", "KeyA");
            const forward = axis("KeyW", "KeyS");
            const up = axis("KeyE", "KeyQ");
            if (right || forward || up) api.fly(right * speed, up * speed, forward * speed);
            raf = held.size ? requestAnimationFrame(tick) : 0;
            if (!raf) last = 0;
        };
        const typing = (target: EventTarget | null) => {
            const element = target as HTMLElement | null;
            return Boolean(element && (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) || element.isContentEditable) && (element as HTMLInputElement).type !== "range");
        };
        const down = (event: KeyboardEvent) => {
            if (event.code === "Escape") {
                event.preventDefault();
                if (shot) setShot(null);
                else onClose();
                return;
            }
            if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
            if (!/^(Key[WASDQE]|Shift(Left|Right))$/.test(event.code)) return;
            held.add(event.code);
            if (!raf) raf = requestAnimationFrame(tick);
        };
        const up = (event: KeyboardEvent) => held.delete(event.code);
        const blur = () => held.clear();
        window.addEventListener("keydown", down);
        window.addEventListener("keyup", up);
        window.addEventListener("blur", blur);
        return () => {
            window.removeEventListener("keydown", down);
            window.removeEventListener("keyup", up);
            window.removeEventListener("blur", blur);
            if (raf) cancelAnimationFrame(raf);
        };
    }, [api, onClose, shot]);

    const ratio = PHOTO_ASPECTS.find((a) => a.id === aspect)?.ratio ?? null;
    const frame = frameIn(box.width, box.height, ratio);
    const filter = PHOTO_FILTERS.find((f) => f.id === settings.filter) ?? PHOTO_FILTERS[0];
    const locked = filter.pro && !pro;

    const link = useCallback(
        (id: string | null) => {
            const url = new URL(localePath, window.location.origin);
            if (id) url.searchParams.set("focus", id);
            url.searchParams.set("from", "photo");
            return url.toString();
        },
        [localePath]
    );

    const takePhoto = async () => {
        if (busy) return;
        if (locked) {
            photoPro.offer("photo_filter");
            return;
        }
        setBusy(true);
        try {
            const canvas = api.capture({aspect: ratio, scale: 2});
            const image = mark || !pro ? await loadPhotoMark() : null;
            finishPhoto(canvas, {mark: image, title: caption && subject ? subject.name : null, line: caption ? words.seenOn : null});
            const file = await photoFile(canvas, shareFileName(`${subject?.name ?? "animaldex ark"} photo`, "png"));
            if (file) {
                setShot({file, url: URL.createObjectURL(file), subject});
                trackPhoto({event: "ark_photo_taken", filter: filter.id, frame: aspect});
            }
        } finally {
            setBusy(false);
        }
    };

    const send = async (how: "share" | "download") => {
        if (!shot) return;
        const outcome = await shareFile({file: shot.file, title: shot.subject?.name ?? words.title, text: words.seenOn, url: link(shot.subject?.id ?? null)}, how);
        if (outcome !== "cancelled") trackPhoto({event: "ark_photo_shared", how: outcome});
    };

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(link(shot?.subject?.id ?? subject?.id ?? null));
            setNote(words.copied);
            trackPhoto({event: "ark_photo_shared", how: "link"});
        } catch {
            // No clipboard: nothing to say.
        }
    };

    const phoneShare = shot ? canShareFile(typeof navigator !== "undefined" ? navigator : null, shot.file) : false;

    return (
        <div ref={layer} data-ark-photo-keep="" data-testid="ark-photo-mode" className="pointer-events-none absolute inset-0 z-[30] select-none">
            {/* The frame: outside it darkened, the rule of thirds inside it on request. */}
            {ratio ? (
                <div aria-hidden="true" className="absolute inset-0">
                    <div className="absolute inset-x-0 top-0 bg-black/55" style={{height: frame.y}} />
                    <div className="absolute inset-x-0 bottom-0 bg-black/55" style={{height: frame.y}} />
                    <div className="absolute left-0 bg-black/55" style={{top: frame.y, height: frame.height, width: frame.x}} />
                    <div className="absolute right-0 bg-black/55" style={{top: frame.y, height: frame.height, width: frame.x}} />
                </div>
            ) : null}
            <div aria-hidden="true" className="absolute border border-white/40" style={{left: frame.x, top: frame.y, width: frame.width, height: frame.height, display: ratio || thirds ? "block" : "none"}}>
                {thirds ? (
                    <>
                        <div className="absolute inset-y-0 left-1/3 w-px bg-white/45" />
                        <div className="absolute inset-y-0 left-2/3 w-px bg-white/45" />
                        <div className="absolute inset-x-0 top-1/3 h-px bg-white/45" />
                        <div className="absolute inset-x-0 top-2/3 h-px bg-white/45" />
                    </>
                ) : null}
            </div>

            {/* Top: close, the subject, the animal's-eye view, the grid. */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-2 p-3">
                <button type="button" onClick={onClose} aria-label={words.close} title={words.close} className={`${GLASS} pointer-events-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${FOCUS}`}>
                    <Icon d="M6 6l12 12M18 6L6 18" />
                </button>
                <p className={`${GLASS} pointer-events-auto flex h-10 min-w-0 items-center gap-2 px-3 text-[12.5px] font-semibold`} role="status">
                    <Icon d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3 12h2M19 12h2M12 3v2M12 19v2" className="h-4 w-4 shrink-0 text-[#c8fa63]" />
                    <span className="truncate">{subject ? `${words.focusOn}: ${subject.name}` : words.tapHint}</span>
                </p>
                <span className="flex-1" />
                <button type="button" onClick={() => api.animalEye()} className={`${GLASS} ${CHIP} pointer-events-auto`}>
                    <Icon d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" className="h-4 w-4" />
                    <span className="hidden sm:inline">{words.eye}</span>
                </button>
                <button type="button" aria-pressed={thirds} onClick={() => setThirds(!thirds)} className={`${GLASS} ${CHIP} pointer-events-auto ${thirds ? "!bg-[#a7f432] !text-canvas-950" : ""}`}>
                    <Icon d="M4 4h16v16H4zM9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" className="h-4 w-4" />
                    <span className="hidden sm:inline">{words.thirds}</span>
                </button>
            </div>

            {/* Bottom: the tabs and their controls, and the shutter. */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 p-3">
                <button type="button" onClick={() => void takePhoto()} disabled={busy} aria-label={words.shutter} title={words.shutter} data-testid="ark-photo-shutter" className={`pointer-events-auto relative flex h-[4.25rem] w-[4.25rem] items-center justify-center rounded-full border-[3px] border-white bg-white/25 shadow-xl transition-transform active:scale-95 disabled:opacity-60 ${FOCUS}`}>
                    <span className="h-[3.25rem] w-[3.25rem] rounded-full bg-white" />
                    {locked ? (
                        <span className="absolute -right-1 -top-1 flex h-6 items-center gap-0.5 rounded-full bg-[#a7f432] px-1.5 text-[10px] font-black text-canvas-950">
                            <Icon d={LOCK} className="h-3 w-3" />
                            {words.pro}
                        </span>
                    ) : null}
                </button>
                <div className={`${GLASS} pointer-events-auto w-full max-w-[44rem]`}>
                    <div role="tablist" className="flex border-b border-white/10">
                        {(["filters", "light", "lens", "frame"] as const).map((id) => (
                            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`h-10 flex-1 text-[12px] font-bold uppercase tracking-[0.1em] ${FOCUS} ${tab === id ? "text-[#c8fa63] shadow-[inset_0_-2px_0_#c8fa63]" : "text-white/65 hover:text-white"}`}>
                                {words[id]}
                            </button>
                        ))}
                    </div>
                    <div className="flex min-h-[4.5rem] flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                        {tab === "filters" ? (
                            <div className="-mx-1 flex w-full gap-1.5 overflow-x-auto px-1 pb-0.5">
                                {PHOTO_FILTERS.map((f) => (
                                    <button key={f.id} type="button" aria-pressed={settings.filter === f.id} onClick={() => change({filter: f.id})} className={`${CHIP} ${settings.filter === f.id ? "bg-[#a7f432] text-canvas-950" : "bg-white/10 text-white hover:bg-white/20"}`}>
                                        {words.filterNames[f.id]}
                                        {f.pro && !pro ? <Icon d={LOCK} className="h-3.5 w-3.5 opacity-80" /> : null}
                                    </button>
                                ))}
                            </div>
                        ) : null}
                        {tab === "light" ? (
                            <>
                                <Slider label={words.hour} value={settings.hours ?? 12} min={0} max={24} step={0.25} onChange={(hours) => change({hours})} shown={settings.hours === null ? words.now : hourLabel(settings.hours)} />
                                {settings.hours !== null ? (
                                    <button type="button" onClick={() => change({hours: null})} className={`${CHIP} bg-white/10 hover:bg-white/20`}>
                                        {words.now}
                                    </button>
                                ) : null}
                                <Slider label={words.exposure} value={settings.stops} min={-2} max={2} step={0.1} onChange={(stops) => change({stops})} shown={`${settings.stops > 0 ? "+" : ""}${settings.stops.toFixed(1)}`} />
                            </>
                        ) : null}
                        {tab === "lens" ? (
                            <>
                                <Slider label={words.zoom} value={lensT(settings.lensMm)} min={0} max={1} step={0.005} onChange={(t) => change({lensMm: Math.round(lensOf(t))})} shown={`${Math.round(settings.lensMm)} mm`} />
                                {depthOfField ? <Slider label={words.blur} value={settings.aperture} min={0} max={1} step={0.01} onChange={(aperture) => change({aperture})} shown={`${Math.round(settings.aperture * 100)}%`} /> : null}
                                <Slider label={words.roll} value={settings.roll} min={-30} max={30} step={0.5} onChange={(roll) => change({roll})} shown={`${settings.roll.toFixed(1)}°`} />
                            </>
                        ) : null}
                        {tab === "frame" ? (
                            <div className="flex w-full flex-wrap items-center gap-1.5">
                                {PHOTO_ASPECTS.map((a) => (
                                    <button key={a.id} type="button" aria-pressed={aspect === a.id} onClick={() => setAspect(a.id)} className={`${CHIP} ${aspect === a.id ? "bg-[#a7f432] text-canvas-950" : "bg-white/10 text-white hover:bg-white/20"}`}>
                                        {words.frameNames[a.id]}
                                    </button>
                                ))}
                                <span className="mx-1 h-6 w-px bg-white/15" />
                                <button type="button" aria-pressed={caption} onClick={() => setCaption(!caption)} className={`${CHIP} ${caption ? "bg-white/25" : "bg-white/10"} hover:bg-white/30`}>
                                    {words.caption}
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={mark || !pro}
                                    onClick={() => {
                                        if (PHOTO_NO_MARK_PRO && !pro) photoPro.offer("photo_watermark");
                                        else setMark(!mark);
                                    }}
                                    className={`${CHIP} ${mark || !pro ? "bg-white/25" : "bg-white/10"} hover:bg-white/30`}
                                >
                                    {words.mark}
                                    {!pro ? <Icon d={LOCK} className="h-3.5 w-3.5 opacity-80" /> : null}
                                </button>
                            </div>
                        ) : null}
                    </div>
                </div>
            </div>

            {/* The photo taken: share, save, copy the link, or back to frame another. */}
            {shot ? (
                <div className="pointer-events-auto absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/80 p-4" role="dialog" aria-label={words.title}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={shot.url} alt={shot.subject?.name ?? words.title} className="max-h-[70%] max-w-full border border-white/20 object-contain shadow-2xl" />
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        {phoneShare ? (
                            <button type="button" onClick={() => void send("share")} className={`${CHIP} h-11 bg-[#a7f432] px-5 text-canvas-950`}>
                                {words.share}
                            </button>
                        ) : null}
                        <button type="button" onClick={() => void send("download")} className={`${CHIP} h-11 px-5 ${phoneShare ? "bg-white/15 text-white" : "bg-[#a7f432] text-canvas-950"}`}>
                            {words.save}
                        </button>
                        <button type="button" onClick={() => void copyLink()} className={`${CHIP} h-11 bg-white/15 px-5 text-white`}>
                            {words.copyLink}
                        </button>
                        <button type="button" onClick={() => setShot(null)} className={`${CHIP} h-11 bg-white/15 px-5 text-white`}>
                            {words.back}
                        </button>
                    </div>
                </div>
            ) : null}
            {note ? (
                <p role="status" className="pointer-events-none absolute inset-x-4 top-16 z-20 mx-auto max-w-sm border border-white/10 bg-[#141414] px-4 py-2.5 text-center text-sm font-semibold text-white">
                    {note}
                </p>
            ) : null}
        </div>
    );
}

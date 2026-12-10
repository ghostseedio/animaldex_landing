"use client";

import {useEffect, useMemo, useState} from "react";
import {useRouter} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import GuideAgentPanel from "@/components/wildlife-guides/guide-agent-panel";
import {
    GUIDE_BAND,
    GUIDE_NEON,
    GuideBandHeader,
    GuideGlyph,
    GuidePhoto,
    GuideSwitch,
    RarityLabel
} from "@/components/wildlife-guides/guide-ui";
import {
    GUIDE_FIELD_LIMITS,
    GUIDE_MAX_CONTACTS,
    GUIDE_NOTE_MAX,
    GUIDE_PRICE_STEPS,
    buildGuidePatch,
    formatGuidePrice,
    guideFormFrom,
    guideGalleryMedia,
    guideHeroMedia,
    guidePath,
    guideMonthRange,
    guideValidationProblem,
    type GuideContact,
    type GuideDetail,
    type GuideForm,
    type GuideMedia,
    type GuideSpecies
} from "@/lib/virtual-wildlife-guides";
import {SaveGlyph} from "@/components/ui/icon-buttons";
import {APP_GUIDES_WORDS_EN, fillGuideWords, guideRarityWord, type AppGuidesWords} from "@/lib/app-guides-words";

/**
 * Editing a guide AnimalDex built (iOS WildlifeGuideEditorView). Text, price,
 * sharing, contacts and notes are saved together, sending only what changed;
 * the banner, uploaded photos, hiding an animal or a photo, and an animal's
 * note save straight away. Anything the author writes is never overwritten
 * by the generator again.
 */

type ContactRow = GuideContact & {key: string};

let contactSeed = 0;
const withKey = (contact: GuideContact): ContactRow => ({...contact, key: `contact-${(contactSeed += 1)}`});

const inputClass = "w-full border border-white/15 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:border-white/40 focus:outline-none";

async function patchGuide(id: string, body: Record<string, unknown>, words: AppGuidesWords): Promise<GuideDetail> {
    const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify(body)
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.guide) throw new Error(payload.error || words.saveGuideFailed);
    return payload.guide as GuideDetail;
}

/** A picked photo as the JPEG the upload function takes: at most 2048 px, base64. */
/** The video's length and a cover frame (JPEG base64, at most 1280 px), read in the browser. */
async function videoDetails(file: File, words: AppGuidesWords): Promise<{durationSeconds: number; poster: string}> {
    const url = URL.createObjectURL(file);
    try {
        const video = document.createElement("video");
        video.muted = true;
        video.playsInline = true;
        video.preload = "auto";
        video.src = url;
        await new Promise<void>((resolve, reject) => {
            video.onloadedmetadata = () => resolve();
            video.onerror = () => reject(new Error(words.videoUnreadable));
        });
        const durationSeconds = video.duration;
        video.currentTime = Math.min(1, durationSeconds / 2);
        await new Promise<void>((resolve, reject) => {
            video.onseeked = () => resolve();
            video.onerror = () => reject(new Error(words.videoUnreadable));
        });
        const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
        const poster = canvas.toDataURL("image/jpeg", 0.82).split(",")[1] ?? "";
        if (!poster) throw new Error(words.videoUnreadable);
        return {durationSeconds, poster};
    } finally {
        URL.revokeObjectURL(url);
    }
}

async function preparedJpeg(file: File, words: AppGuidesWords): Promise<string> {
    const bitmap = await createImageBitmap(file, {imageOrientation: "from-image"} as unknown as ImageBitmapOptions).catch(() => null);
    if (!bitmap) throw new Error(words.photoLoadFailed);
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error(words.photoLoadFailed);
    context.fillStyle = "#000";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.55]) {
        const data = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
        if (data.length * 0.75 < 3_500_000) return data;
    }
    throw new Error(words.photoTooLarge);
}

function ownerStatusText(guide: GuideDetail, words: AppGuidesWords) {
    const owner = guide.owner;
    if (!owner) return {text: words.statusYourGuide, live: false};
    if (owner.generationStatus === "pending") return {text: words.statusWriting, live: false};
    if (owner.status === "published") {
        if (!owner.publiclyVisible) return {text: words.statusReadyNotPublic, live: false};
        return owner.salesPausedAt ? {text: words.statusPublicPaused, live: false} : {text: words.statusPublic, live: true};
    }
    if (owner.status === "paused") return {text: owner.pausedBy === "author_off" ? words.statusNotShared : words.statusPaused, live: false};
    return {text: words.statusHidden, live: false};
}

/** "5 species · 2 rare · 3 days there · Mar – Oct 2026" (lib guideStatsLine), in the reader's words. */
function statsLine(guide: Pick<GuideDetail, "speciesCount" | "rareSpeciesCount" | "stats">, words: AppGuidesWords) {
    const species = guide.speciesCount === 1 ? words.statSpeciesOne : fillGuideWords(words.statSpeciesOther, {count: guide.speciesCount});
    const parts = [guide.rareSpeciesCount > 0 ? `${species} · ${fillGuideWords(words.statRare, {count: guide.rareSpeciesCount})}` : species];
    const days = guide.stats?.visitDayCount ?? 0;
    if (days > 0) parts.push(days === 1 ? words.statDayOne : fillGuideWords(words.statDayOther, {count: days}));
    const range = guideMonthRange(guide.stats?.firstVisitMonth, guide.stats?.lastVisitMonth);
    if (range) parts.push(range);
    return parts.join(" · ");
}

/** "Bought once. Buyers see this page. ..." (lib guideSalesLine), in the reader's words. */
function salesLine(salesCount: number | null | undefined, words: AppGuidesWords) {
    if (!salesCount || salesCount <= 0) return words.salesBase;
    return `${salesCount === 1 ? words.salesOnce : fillGuideWords(words.salesTimes, {count: salesCount})} ${words.salesBase}`;
}

/** The form's problem line (lib guideValidationProblem) in the reader's words; a line it doesn't know stays as it came. */
function problemText(problem: string | null, words: AppGuidesWords) {
    if (!problem) return problem;
    const known: Record<string, string> = {
        "The title needs 5 to 100 characters.": words.problemTitle,
        "The place needs 2 to 120 characters.": words.problemPlace,
        "The search summary needs 20 to 500 characters.": words.problemSummary,
        "About this place needs 40 to 5,000 characters.": words.problemOverview,
        "Best time can be at most 300 characters.": words.problemSeason,
        "Notes for buyers can be at most 4,000 characters.": words.problemNotes,
        "A guide can have at most 10 contacts.": words.problemContactsMax,
        "Every contact needs a name.": words.problemContactName,
        "Choose one of the guide prices.": words.problemPrice
    };
    return known[problem] ?? problem;
}

export default function GuideEditorClient({initial, words = APP_GUIDES_WORDS_EN, guideSales = true}: {initial: GuideDetail; words?: AppGuidesWords; /** C34-PROFILE §9: off, nothing is for sale: the price waits, with one line. */ guideSales?: boolean}) {
    const router = useRouter();
    const [guide, setGuide] = useState(initial);
    const [form, setForm] = useState<GuideForm>(() => guideFormFrom(initial));
    const [contacts, setContacts] = useState<ContactRow[]>(() => form.contacts.map(withKey));
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<{tone: "error" | "ok"; text: string} | null>(null);
    const [busyItem, setBusyItem] = useState<string | null>(null);
    const [editingNote, setEditingNote] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [askOpen, setAskOpen] = useState(false);
    const [resuming, setResuming] = useState(false);
    const [uploadsInFlight, setUploadsInFlight] = useState(0);
    const [choosingBanner, setChoosingBanner] = useState(false);
    const uploads = guide.uploads ?? [];
    const maxUploads = guide.owner?.maxUploads ?? 20;
    const hero = guideHeroMedia(guide);
    const [videoStep, setVideoStep] = useState<string | null>(null);
    // C34-PROFILE §4a: the upload's progress (0-100 while the file goes up) and the server's refusal, said on the row.
    const [videoPct, setVideoPct] = useState<number | null>(null);
    const [videoRefusal, setVideoRefusal] = useState<string | null>(null);
    const promoMaxSeconds = guide.owner?.promoMaxSeconds ?? 60;

    const currentForm = useMemo<GuideForm>(() => ({...form, contacts: contacts.map(({name, role, contact, note}) => ({name, role, contact, note}))}), [form, contacts]);
    const problem = problemText(guideValidationProblem(currentForm), words);
    const patch = useMemo(() => buildGuidePatch(guide, currentForm), [guide, currentForm]);
    const dirty = Object.keys(patch).length > 0;
    const status = ownerStatusText(guide, words);

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const set = <K extends keyof GuideForm>(key: K, value: GuideForm[K]) => {
        setMessage(null);
        setForm((current) => ({...current, [key]: value}));
    };

    /** After Ask AnimalDex changed guides: reload this one, keeping any unsaved edits. */
    async function reloadFromServer() {
        try {
            const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(guide.id)}?owner=1`, {cache: "no-store"});
            const payload = await response.json().catch(() => ({}));
            // Deleted from the chat: back to the list.
            if (response.status === 404 || /no longer available/i.test(payload.error ?? "")) {
                router.push("/app/guides");
                router.refresh();
                return;
            }
            if (!response.ok || !payload.guide) return;
            const fresh = payload.guide as GuideDetail;
            setGuide(fresh);
            if (!dirty) {
                const nextForm = guideFormFrom(fresh);
                setForm(nextForm);
                setContacts(nextForm.contacts.map(withKey));
            }
        } catch {
            // The editor keeps what it has; the next save reports any problem.
        }
    }

    async function save() {
        if (problem) {
            setMessage({tone: "error", text: problem});
            return;
        }
        if (!dirty) return;
        setSaving(true);
        setMessage(null);
        try {
            const updated = await patchGuide(guide.id, patch, words);
            const nextForm = guideFormFrom(updated);
            setGuide(updated);
            setForm(nextForm);
            setContacts(nextForm.contacts.map(withKey));
            setMessage({tone: "ok", text: words.saved});
            router.refresh();
        } catch (caught) {
            setMessage({tone: "error", text: caught instanceof Error ? caught.message : words.saveGuideFailed});
        } finally {
            setSaving(false);
        }
    }

    /** Animals, notes and photos save straight away; the text form keeps its edits. */
    async function saveNow(itemKey: string, body: Record<string, unknown>) {
        setBusyItem(itemKey);
        setMessage(null);
        try {
            setGuide(await patchGuide(guide.id, body, words));
            return true;
        } catch (caught) {
            setMessage({tone: "error", text: caught instanceof Error ? caught.message : words.saveChangeFailed});
            return false;
        } finally {
            setBusyItem(null);
        }
    }

    /** Selling stopped after a missed reply; the author says they can answer again. */
    async function resumeSales() {
        setResuming(true);
        setMessage(null);
        try {
            const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(guide.id)}/resume-sales`, {method: "POST"});
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || !payload.guide) throw new Error(payload.error || words.resumeFailed);
            setGuide(payload.guide as GuideDetail);
            router.refresh();
        } catch (caught) {
            setMessage({tone: "error", text: caught instanceof Error ? caught.message : words.resumeFailed});
        } finally {
            setResuming(false);
        }
    }

    /** Each photo is checked on the server before it is kept; refusals are gathered into one message. */
    async function upload(files: File[], asBanner: boolean) {
        if (files.length === 0) return;
        setUploadsInFlight(files.length);
        setMessage(null);
        const refusals: string[] = [];
        for (const file of files) {
            try {
                const image = await preparedJpeg(file, words);
                const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(guide.id)}/photos`, {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({image, asBanner})
                });
                const payload = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(payload.error || words.photoUploadFailed);
                if (payload.removed) refusals.push(payload.message || words.photoRefused);
                else if (payload.guide) setGuide(payload.guide as GuideDetail);
            } catch (caught) {
                refusals.push(caught instanceof Error ? caught.message : words.photoUploadFailed);
                break;
            } finally {
                setUploadsInFlight((count) => Math.max(0, count - 1));
            }
        }
        setUploadsInFlight(0);
        if (refusals.length > 0) setMessage({tone: "error", text: Array.from(new Set(refusals)).join(" ")});
        router.refresh();
    }

    /**
     * The browser cannot re-encode, so the file goes up as it is: the server
     * refuses one that still carries where it was filmed.
     */
    async function uploadPromoVideo(file: File) {
        setMessage(null);
        setVideoRefusal(null);
        if (file.size > 50 * 1024 * 1024) {
            setMessage({tone: "error", text: words.videoTooLarge});
            return;
        }
        setVideoStep(words.videoPreparing);
        try {
            const {durationSeconds, poster} = await videoDetails(file, words);
            if (durationSeconds > promoMaxSeconds + 1) throw new Error(fillGuideWords(words.s34TrimFirst, {seconds: Math.round(durationSeconds)}));
            const endpoint = `/api/app/wildlife-guides/${encodeURIComponent(guide.id)}/video`;
            const started = await fetch(endpoint, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({step: "start"})});
            const slot = await started.json().catch(() => ({}));
            if (!started.ok || !slot.uploadUrl || !slot.uploadId) throw new Error(slot.error || words.videoUploadFailed);
            setVideoStep(words.videoUploading);
            setVideoPct(0);
            // XHR, not fetch: only XHR reports upload progress (the bar under the row).
            const putOk = await new Promise<boolean>((resolve) => {
                const xhr = new XMLHttpRequest();
                xhr.open("PUT", slot.uploadUrl);
                xhr.setRequestHeader("Content-Type", file.type === "video/quicktime" ? "video/quicktime" : "video/mp4");
                xhr.upload.onprogress = (event) => {
                    if (event.lengthComputable) setVideoPct(Math.min(100, Math.round((event.loaded / event.total) * 100)));
                };
                xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
                xhr.onerror = () => resolve(false);
                xhr.send(file);
            });
            setVideoPct(null);
            if (!putOk) throw new Error(words.videoUploadFailed);
            setVideoStep(words.s34StatusChecking);
            const finished = await fetch(endpoint, {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({step: "finish", uploadId: slot.uploadId, poster})
            });
            const payload = await finished.json().catch(() => ({}));
            if (!finished.ok) throw new Error(payload.error || words.videoUploadFailed);
            if (payload.removed) setVideoRefusal(payload.message || words.videoRefused);
            else if (payload.guide) setGuide(payload.guide as GuideDetail);
            router.refresh();
        } catch (caught) {
            setMessage({tone: "error", text: caught instanceof Error ? caught.message : words.videoUploadFailed});
        } finally {
            setVideoStep(null);
            setVideoPct(null);
        }
    }

    async function removePromoVideo() {
        if (!window.confirm(words.videoRemoveConfirm)) return;
        setVideoStep(words.videoRemoving);
        try {
            const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(guide.id)}/video`, {method: "DELETE"});
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || !payload.guide) throw new Error(payload.error || words.videoRemoveFailed);
            setGuide(payload.guide as GuideDetail);
        } catch (caught) {
            setMessage({tone: "error", text: caught instanceof Error ? caught.message : words.videoRemoveFailed});
        } finally {
            setVideoStep(null);
        }
    }

    async function removeUpload(media: GuideMedia) {
        if (!media.id) return;
        setBusyItem(media.id);
        setMessage(null);
        try {
            const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(guide.id)}/photos`, {
                method: "DELETE",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({mediaId: media.id})
            });
            const payload = await response.json().catch(() => ({}));
            if (!response.ok || !payload.guide) throw new Error(payload.error || words.photoRemoveFailed);
            setGuide(payload.guide as GuideDetail);
        } catch (caught) {
            setMessage({tone: "error", text: caught instanceof Error ? caught.message : words.photoRemoveFailed});
        } finally {
            setBusyItem(null);
        }
    }

    async function deleteGuide() {
        setDeleting(true);
        setMessage(null);
        try {
            const response = await fetch(`/api/app/wildlife-guides/${encodeURIComponent(guide.id)}`, {method: "DELETE"});
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(payload.error || words.deleteFailed);
            router.push("/app/guides");
            router.refresh();
        } catch (caught) {
            setDeleting(false);
            setMessage({tone: "error", text: caught instanceof Error ? caught.message : words.deleteFailed});
        }
    }

    const priceValue = form.priceAuto ? "auto" : String(form.amountMinor);

    return (
        <div className="mx-auto w-full max-w-3xl pb-6">
            <div className="px-[18px] pb-5 pt-6">
                <Link href="/app/guides" className="text-sm font-semibold text-white/55 hover:text-white">{words.backToGuides}</Link>
                <p className="mt-4 text-[0.68rem] font-black uppercase tracking-[0.2em]" style={{color: GUIDE_NEON}}>{words.editGuide}</p>
                <h1 className="mt-2 font-display text-3xl font-bold text-white md:text-4xl">{guide.title}</h1>
                <p className="mt-2 text-sm text-white/60">{guide.areaLabel}</p>
                <p className="mt-1 text-xs text-white/40">{statsLine(guide, words)}</p>
            </div>

            <div className={`${GUIDE_BAND} px-[18px] py-3.5`} style={{backgroundColor: "rgba(31,31,31,0.6)"}}>
                <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold" style={{color: status.live ? GUIDE_NEON : "#fff"}}>{status.text}</span>
                    <span className="text-sm font-bold text-white">{formatGuidePrice(guide.amountMinor, guide.currencyCode)}</span>
                </div>
                <p className="mt-1 text-xs leading-5 text-white/60">
                    {guide.owner?.generationStatus === "pending"
                        ? words.writingNote
                        : salesLine(guide.owner?.salesCount, words)}
                </p>
                {guide.owner?.pausedBy === "moderation" && guide.owner.moderationNote ? (
                    <p className="mt-1.5 text-xs font-semibold leading-5 text-[#FFCC00]">{fillGuideWords(words.hiddenByAnimalDex, {note: guide.owner.moderationNote})}</p>
                ) : guide.owner?.salesPausedAt ? (
                    <div className="mt-2">
                        <p className="text-xs font-semibold leading-5 text-[#FFCC00]">
                            {words.salesPausedNote}
                        </p>
                        <button
                            type="button"
                            disabled={resuming}
                            onClick={() => void resumeSales()}
                            className="mt-2 rounded-full px-4 py-2 text-xs font-extrabold text-black transition hover:opacity-90 disabled:opacity-50"
                            style={{backgroundColor: GUIDE_NEON}}
                        >
                            {resuming ? words.resuming : words.resumeSales}
                        </button>
                    </div>
                ) : guide.owner?.authorTermsAccepted === false ? (
                    <p className="mt-1.5 text-xs font-semibold leading-5 text-[#FFCC00]">{words.authorTermsNote}</p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                    {guide.owner?.generationStatus !== "pending" && !askOpen ? (
                        <button type="button" onClick={() => setAskOpen(true)} className="flex items-center gap-1.5 text-xs font-semibold hover:underline" style={{color: GUIDE_NEON}}>
                            <GuideGlyph name="sparkles" className="h-3.5 w-3.5" />
                            {words.askChange}
                        </button>
                    ) : null}
                    {guide.owner?.publiclyVisible ? (
                        <Link href={guidePath(guide)} className="inline-block text-xs font-semibold hover:underline" style={{color: GUIDE_NEON}}>
                            {words.viewPublic}
                        </Link>
                    ) : null}
                </div>
            </div>
            {askOpen ? (
                <GuideAgentPanel words={words} guideTitle={guide.title} onChange={() => void reloadFromServer()} onClose={() => setAskOpen(false)} />
            ) : null}

            <GuideBandHeader title={words.nameHeader} />
            <TextField words={words} id="guide-guide-name" label={words.fieldName} value={form.title} onChange={(value) => set("title", value)} limits={GUIDE_FIELD_LIMITS.title} />
            <p className={`${GUIDE_BAND} -mt-px px-[18px] pb-3 text-xs leading-5 text-white/55`}>
                {words.nameHint}
            </p>

            <GuideBandHeader title={words.bannerHeader} />
            <div className={`${GUIDE_BAND} px-[18px] py-3.5`}>
                <div className="relative h-48 overflow-hidden bg-[#2A2A2A] md:h-64">
                    {hero ? <GuidePhoto media={hero} size="hero" alt={words.bannerHeader} className="h-full w-full" /> : null}
                    {!guide.banner ? (
                        <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-1 text-[11px] font-semibold text-white">{words.usingFirstPhoto}</span>
                    ) : null}
                </div>
                <div className="mt-3 flex flex-wrap gap-2.5">
                    <label className={`cursor-pointer rounded-full px-4 py-2 text-xs font-extrabold text-black transition hover:opacity-90 ${uploadsInFlight > 0 || uploads.length >= maxUploads ? "pointer-events-none opacity-50" : ""}`} style={{backgroundColor: GUIDE_NEON}}>
                        {words.uploadBanner}
                        <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/heic"
                            className="sr-only"
                            onChange={(event) => {
                                const files = Array.from(event.target.files ?? []).slice(0, 1);
                                event.target.value = "";
                                void upload(files, true);
                            }}
                        />
                    </label>
                    <button
                        type="button"
                        disabled={guideGalleryMedia(guide).length === 0}
                        onClick={() => setChoosingBanner((value) => !value)}
                        className="rounded-full border border-white/20 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-white/[0.06] disabled:opacity-50"
                    >
                        {words.choosePhoto}
                    </button>
                    {guide.banner ? (
                        <button type="button" onClick={() => void saveNow("banner", {bannerMediaId: null})} className="px-2 py-2 text-xs font-semibold text-white/60 hover:text-white">
                            {words.useFirstPhoto}
                        </button>
                    ) : null}
                </div>
                {choosingBanner ? (
                    <div className="mt-3 grid grid-cols-3 gap-1 sm:grid-cols-4">
                        {guideGalleryMedia(guide).map((media, index) => (
                            <button
                                key={media.id ?? index}
                                type="button"
                                disabled={!media.id || busyItem === "banner"}
                                onClick={async () => {
                                    if (await saveNow("banner", {bannerMediaId: media.id})) setChoosingBanner(false);
                                }}
                                className="relative aspect-[4/3] overflow-hidden bg-[#2A2A2A] disabled:opacity-50"
                                aria-label={fillGuideWords(words.useAsBanner, {number: index + 1})}
                            >
                                <GuidePhoto media={media} size="thumb" className="h-full w-full" />
                                {media.id === hero?.id ? <span className="absolute right-1 top-1 rounded-full px-1.5 text-[10px] font-extrabold text-black" style={{backgroundColor: GUIDE_NEON}}>✓</span> : null}
                            </button>
                        ))}
                    </div>
                ) : null}
                <p className="mt-2 text-xs leading-5 text-white/55">{words.bannerHint}</p>
            </div>

            {/* C34-PROFILE §4a: one row per video (poster, length, "Checking…" / "Live" / "Not approved" and why), a bar while it uploads, Remove with a confirm. */}
            <GuideBandHeader title={words.s34Videos} />
            <div className={`${GUIDE_BAND} px-[18px] py-3.5`} data-testid="guide-videos">
                <p className="text-[13px] leading-5 text-white/60">{words.s34VideoNote}</p>
                {guide.promoVideo || videoStep || videoRefusal ? (
                    <div className="mt-3 flex items-center gap-3 rounded-card bg-white/[0.06] p-2.5" data-testid="guide-video-row">
                        <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-panel bg-black">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {guide.promoVideo?.posterUrl ? <img src={guide.promoVideo.posterUrl} alt="" className="h-full w-full object-cover" /> : null}
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                                {guide.promoVideo?.durationMs ? <span className="text-[15px] font-semibold tabular-nums text-white">{`${Math.floor(Math.round(guide.promoVideo.durationMs / 1000) / 60)}:${String(Math.round(guide.promoVideo.durationMs / 1000) % 60).padStart(2, "0")}`}</span> : null}
                                <span
                                    className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${videoRefusal ? "bg-red-500/20 text-red-200" : videoStep ? "bg-white/10 text-white/70" : "bg-primary-400/15 text-primary-300"}`}
                                    data-testid="guide-video-status"
                                >
                                    {videoRefusal ? words.s34StatusNotApproved : videoStep ? (videoPct !== null ? fillGuideWords(words.s34Uploading, {pct: videoPct}) : videoStep) : words.s34StatusLive}
                                </span>
                            </span>
                            {videoRefusal ? <span className="mt-1 block text-[13px] leading-5 text-red-200/90">{videoRefusal}</span> : null}
                            {videoPct !== null ? (
                                <span className="mt-2 block h-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={videoPct} aria-valuemin={0} aria-valuemax={100}>
                                    <span className="block h-full rounded-full bg-primary-400 transition-[width]" style={{width: `${videoPct}%`}} />
                                </span>
                            ) : null}
                        </span>
                        {guide.promoVideo && !videoStep ? (
                            <button type="button" onClick={() => void removePromoVideo()} className="min-h-11 shrink-0 rounded-full bg-white/[0.1] px-4 text-[15px] font-semibold text-white hover:bg-white/[0.14]">
                                {words.s34Remove}
                            </button>
                        ) : null}
                    </div>
                ) : null}
                {guide.promoVideo ? (
                    <video
                        src={guide.promoVideo.url}
                        poster={guide.promoVideo.posterUrl}
                        controls
                        playsInline
                        preload="none"
                        className="mt-3 block max-h-80 w-full rounded-card bg-black"
                    />
                ) : null}
                {videoStep ? null : (
                    <label className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full bg-white/[0.1] px-5 text-[15px] font-semibold text-white transition hover:bg-white/[0.14]">
                        {guide.promoVideo ? words.replaceVideo : words.s34AddVideo}
                        <input
                            type="file"
                            accept="video/*"
                            className="sr-only"
                            data-testid="guide-video-input"
                            onChange={(event) => {
                                const file = event.target.files?.[0];
                                event.target.value = "";
                                if (file) void uploadPromoVideo(file);
                            }}
                        />
                    </label>
                )}
            </div>

            <GuideBandHeader title={words.yourPhotosHeader} trailing={<span className="text-[11px] text-white/40">{uploads.length}/{maxUploads}</span>} />
            <div className={`${GUIDE_BAND} px-[18px] py-3.5`}>
                <p className="text-xs leading-5 text-white/60">
                    {words.yourPhotosHint}
                </p>
                {uploads.length > 0 ? (
                    <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                        {uploads.map((media) => (
                            <div key={media.id} className={`relative aspect-square overflow-hidden bg-[#2A2A2A] ${media.hidden ? "opacity-40" : ""}`}>
                                <GuidePhoto media={media} size="thumb" className="h-full w-full" />
                                <button
                                    type="button"
                                    disabled={busyItem === media.id}
                                    onClick={() => {
                                        if (window.confirm(words.photoRemoveConfirm)) void removeUpload(media);
                                    }}
                                    className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/65 text-white"
                                    aria-label={words.photoRemoveAria}
                                >
                                    ×
                                </button>
                                {media.id === guide.banner?.id ? (
                                    <span className="absolute bottom-1 left-1 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold text-black" style={{backgroundColor: GUIDE_NEON}}>{words.bannerHeader}</span>
                                ) : null}
                            </div>
                        ))}
                    </div>
                ) : null}
                <div className="mt-3 flex items-center gap-3">
                    <label className={`cursor-pointer text-sm font-semibold hover:underline ${uploadsInFlight > 0 || uploads.length >= maxUploads ? "pointer-events-none opacity-50" : ""}`} style={{color: GUIDE_NEON}}>
                        {words.addPhotos}
                        <input
                            type="file"
                            multiple
                            accept="image/jpeg,image/png,image/webp,image/heic"
                            className="sr-only"
                            onChange={(event) => {
                                const files = Array.from(event.target.files ?? []).slice(0, Math.max(0, Math.min(5, maxUploads - uploads.length)));
                                event.target.value = "";
                                void upload(files, false);
                            }}
                        />
                    </label>
                    {uploadsInFlight > 0 ? <span className="text-xs text-white/55">{words.checkingPhotos}</span> : null}
                </div>
            </div>

            <GuideBandHeader title={words.sharingHeader} />
            <label className={`${GUIDE_BAND} flex cursor-pointer items-center gap-3 px-[18px] py-3.5`}>
                <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-white">{words.shareGuide}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-white/60">{words.shareNote}</span>
                </span>
                <GuideSwitch checked={form.isShared} label={words.shareGuide} onChange={(next) => set("isShared", next)} />
            </label>

            <GuideBandHeader title={words.priceHeader} />
            <div className={`${GUIDE_BAND} px-[18px] py-3.5`}>
                <div className="flex items-center justify-between gap-3">
                    <label htmlFor="guide-price" className="text-sm font-semibold text-white">{words.guidePrice}</label>
                    <select
                        id="guide-price"
                        disabled={!guideSales}
                        value={priceValue}
                        onChange={(event) => {
                            const value = event.target.value;
                            setMessage(null);
                            setForm((current) => value === "auto"
                                ? {...current, priceAuto: true}
                                : {...current, priceAuto: false, amountMinor: Number(value)});
                        }}
                        className="border border-white/15 bg-black/30 px-3 py-2 text-sm text-white focus:border-white/40 focus:outline-none"
                    >
                        <option value="auto">{words.automatic}</option>
                        {GUIDE_PRICE_STEPS.map((step) => (
                            <option key={step} value={String(step)}>{formatGuidePrice(step, guide.currencyCode)}</option>
                        ))}
                    </select>
                </div>
                <p className="mt-2 text-xs leading-5 text-white/60" data-testid={guideSales ? undefined : "guide-sales-soon"}>
                    {!guideSales
                        ? words.s34SalesOpenSoon
                        : form.priceAuto
                            ? fillGuideWords(words.priceAutoNote, {price: formatGuidePrice(guide.amountMinor, guide.currencyCode)})
                            : words.priceManualNote}
                </p>
            </div>

            <GuideBandHeader title={words.publicPageHeader} />
            <TextField words={words} id="guide-place" label={words.fieldPlace} value={form.areaLabel} onChange={(value) => set("areaLabel", value)} limits={GUIDE_FIELD_LIMITS.areaLabel} />
            <TextField words={words} id="guide-search-summary" label={words.fieldSummary} value={form.summary} onChange={(value) => set("summary", value)} limits={GUIDE_FIELD_LIMITS.summary} rows={3} />
            <TextField words={words} id="guide-about-this-place" label={words.aboutPlace} value={form.overview} onChange={(value) => set("overview", value)} limits={GUIDE_FIELD_LIMITS.overview} rows={9} />
            <TextField words={words} id="guide-best-time" label={words.bestTime} value={form.seasonLine} onChange={(value) => set("seasonLine", value)} limits={GUIDE_FIELD_LIMITS.seasonLine} rows={2} />

            <GuideBandHeader title={fillGuideWords(words.animalsEditHeader, {count: guide.species.filter((species) => !species.hidden).length})} />
            {guide.species.map((species) => (
                <SpeciesRow
                    key={species.speciesProfileId}
                    species={species}
                    words={words}
                    busy={busyItem === species.speciesProfileId}
                    editing={editingNote === species.speciesProfileId}
                    onEdit={() => setEditingNote(editingNote === species.speciesProfileId ? null : species.speciesProfileId)}
                    onToggle={(visible) => void saveNow(species.speciesProfileId, {speciesProfileId: species.speciesProfileId, hidden: !visible})}
                    onSaveNote={async (note) => {
                        const trimmedNote = note.trim();
                        const saved = await saveNow(species.speciesProfileId, {speciesProfileId: species.speciesProfileId, note: trimmedNote ? trimmedNote : null});
                        if (saved) setEditingNote(null);
                    }}
                />
            ))}

            <GuideBandHeader title={words.capturePhotosHeader} trailing={<span className="text-[11px] text-white/40">{words.tapToggle}</span>} />
            {guide.media.length > 0 ? (
                <div className={`${GUIDE_BAND} grid grid-cols-3 gap-px bg-white/10 sm:grid-cols-4 md:grid-cols-5`}>
                    {guide.media.map((media, index) => (
                        <MediaTile
                            key={media.id ?? `${media.captureId}-${index}`}
                            media={media}
                            words={words}
                            busy={busyItem === media.id}
                            onToggle={() => media.id ? void saveNow(media.id, {mediaId: media.id, hidden: !media.hidden}) : undefined}
                        />
                    ))}
                </div>
            ) : (
                <p className={`${GUIDE_BAND} px-[18px] py-3.5 text-xs text-white/50`}>{words.noPhotos}</p>
            )}

            <GuideBandHeader title={words.buyersOnlyHeader} />
            <div className={`${GUIDE_BAND} px-[18px] py-3.5`}>
                <p className="text-xs leading-5 text-white/60">
                    {words.contactsHint}
                </p>
            </div>
            {contacts.map((contact, index) => (
                <fieldset key={contact.key} className={`${GUIDE_BAND} grid gap-2 px-[18px] py-3.5`}>
                    <legend className="sr-only">{fillGuideWords(words.contactLegend, {number: index + 1})}</legend>
                    <div className="flex items-center gap-2">
                        <input
                            aria-label={fillGuideWords(words.contactNameAria, {number: index + 1})}
                            placeholder={words.contactNamePlaceholder}
                            value={contact.name}
                            maxLength={120}
                            onChange={(event) => {
                                const value = event.target.value;
                                setMessage(null);
                                setContacts((rows) => rows.map((row) => row.key === contact.key ? {...row, name: value} : row));
                            }}
                            className={`${inputClass} font-semibold`}
                        />
                        <button
                            type="button"
                            onClick={() => setContacts((rows) => rows.filter((row) => row.key !== contact.key))}
                            className="shrink-0 px-2 py-2 text-xs font-semibold text-white/50 hover:text-red-300"
                            aria-label={fillGuideWords(words.contactRemoveAria, {number: index + 1})}
                        >
                            {words.remove}
                        </button>
                    </div>
                    {([["role", words.contactRolePlaceholder, words.contactRoleAria], ["contact", words.contactReachPlaceholder, words.contactReachAria], ["note", words.contactNotePlaceholder, words.contactNoteAria]] as const).map(([key, placeholder, ariaLabel]) => (
                        <input
                            key={key}
                            aria-label={fillGuideWords(ariaLabel, {number: index + 1})}
                            placeholder={placeholder}
                            value={contact[key] ?? ""}
                            maxLength={500}
                            onChange={(event) => {
                                const value = event.target.value;
                                setMessage(null);
                                setContacts((rows) => rows.map((row) => row.key === contact.key ? {...row, [key]: value} : row));
                            }}
                            className={inputClass}
                        />
                    ))}
                </fieldset>
            ))}
            {contacts.length < GUIDE_MAX_CONTACTS ? (
                <button
                    type="button"
                    onClick={() => setContacts((rows) => [...rows, withKey({name: ""})])}
                    className={`${GUIDE_BAND} block px-[18px] py-3 text-left text-sm font-semibold hover:bg-[#262626]`}
                    style={{color: GUIDE_NEON}}
                >
                    {words.addContact}
                </button>
            ) : (
                <p className={`${GUIDE_BAND} px-[18px] py-3 text-xs text-white/45`}>{words.maxContacts}</p>
            )}
            <TextField
                words={words}
                id="guide-notes-for-buyers"
                label={words.fieldNotes}
                value={form.privateNotes}
                onChange={(value) => set("privateNotes", value)}
                limits={GUIDE_FIELD_LIMITS.privateNotes}
                rows={5}
                placeholder={words.notesPlaceholder}
            />

            <GuideBandHeader title={words.deleteHeader} />
            {confirmDelete ? (
                <div className={`${GUIDE_BAND} px-[18px] py-4`}>
                    <p className="text-sm font-semibold text-white">{words.deleteQuestion}</p>
                    <p className="mt-1 text-xs leading-5 text-white/60">{words.deleteNote}</p>
                    <div className="mt-3 flex gap-2.5">
                        <button
                            type="button"
                            disabled={deleting}
                            onClick={() => void deleteGuide()}
                            className="rounded-full bg-red-500 px-4 py-2 text-xs font-extrabold text-white hover:bg-red-400 disabled:opacity-50"
                        >
                            {deleting ? words.deleting : words.deleteGuide}
                        </button>
                        <button
                            type="button"
                            disabled={deleting}
                            onClick={() => setConfirmDelete(false)}
                            className="rounded-full border border-white/20 px-4 py-2 text-xs font-extrabold text-white hover:bg-white/[0.06]"
                        >
                            {words.cancel}
                        </button>
                    </div>
                </div>
            ) : (
                <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className={`${GUIDE_BAND} block px-[18px] py-4 text-left text-sm font-semibold text-red-400 hover:bg-[#262626]`}
                >
                    {words.deleteGuide}
                </button>
            )}

            {/* Sticky in the content column, above the mobile tab bar, so it never sits under the shell's navigation. */}
            <div className="sticky bottom-[5.25rem] z-30 mt-6 border-y border-white/10 bg-[#121212]/95 backdrop-blur-sm lg:bottom-0">
                <div className="flex items-center gap-3 px-[18px] py-3">
                    <p
                        role={message?.tone === "error" ? "alert" : "status"}
                        className={`min-w-0 flex-1 text-xs leading-5 ${message?.tone === "error" ? "text-red-300" : message ? "text-white/70" : problem && dirty ? "text-amber-200" : "text-white/45"}`}
                    >
                        {message?.text ?? (dirty ? problem ?? words.unsaved : words.allSaved)}
                    </p>
                    <button
                        type="button"
                        disabled={saving || !dirty || Boolean(problem)}
                        onClick={() => void save()}
                        className="shrink-0 rounded-full px-5 py-2.5 text-sm font-extrabold text-black transition hover:opacity-90 disabled:opacity-40"
                        style={{backgroundColor: GUIDE_NEON}}
                    >
                        <span className="inline-flex items-center gap-1.5"><SaveGlyph />{saving ? words.saving : words.save}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}

function TextField({id, label, value, onChange, limits, rows = 1, placeholder, words}: {
    /** The field's element id (kept apart from the label, which is the reader's words). */
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    limits: {min: number; max: number};
    rows?: number;
    placeholder?: string;
    words: AppGuidesWords;
}) {
    const length = value.trim().length;
    const invalid = length > limits.max || (limits.min > 0 && length < limits.min);
    return (
        <div className={`${GUIDE_BAND} px-[18px] py-3`}>
            <div className="mb-1.5 flex items-center justify-between gap-3">
                <label htmlFor={id} className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-white/45">{label}</label>
                <span className={`text-[11px] tabular-nums ${invalid ? "text-red-300" : "text-white/35"}`}>
                    {length}/{limits.max.toLocaleString("en")}
                    {limits.min > 0 && length < limits.min ? ` · ${fillGuideWords(words.atLeast, {min: limits.min})}` : ""}
                </span>
            </div>
            {rows > 1 ? (
                <textarea id={id} rows={rows} value={value} placeholder={placeholder ?? label} onChange={(event) => onChange(event.target.value)} className={`${inputClass} resize-y leading-6`} />
            ) : (
                <input id={id} value={value} placeholder={placeholder ?? label} onChange={(event) => onChange(event.target.value)} className={inputClass} />
            )}
        </div>
    );
}

function SpeciesRow({species, words, busy, editing, onEdit, onToggle, onSaveNote}: {
    species: GuideSpecies;
    words: AppGuidesWords;
    busy: boolean;
    editing: boolean;
    onEdit: () => void;
    onToggle: (visible: boolean) => void;
    onSaveNote: (note: string) => Promise<void>;
}) {
    const [note, setNote] = useState(species.note ?? "");
    useEffect(() => {
        if (!editing) setNote(species.note ?? "");
    }, [editing, species.note]);
    const action = species.threatened
        ? words.speciesThreatened
        : species.noteIsDraft ? words.speciesCheckDraft : species.note ? words.speciesEditNote : words.speciesAddNote;
    return (
        <div className={`${GUIDE_BAND} px-[18px] py-2.5`}>
            <div className="flex items-center gap-3">
                <span className="h-11 w-11 shrink-0 overflow-hidden bg-[#2A2A2A]">
                    {species.photo ? <GuidePhoto media={species.photo} size="thumb" className={`h-full w-full ${species.hidden ? "opacity-40" : ""}`} /> : (
                        <span className="grid h-full w-full place-items-center text-white/35"><GuideGlyph name="paw" className="h-5 w-5" /></span>
                    )}
                </span>
                <span className="min-w-0 flex-1">
                    <span className={`flex items-center gap-2 ${species.hidden ? "text-white/40" : "text-white"}`}>
                        <span className="truncate text-sm font-semibold">{species.name}</span>
                        <RarityLabel rarity={species.rarity} label={guideRarityWord(words, species.rarity)} />
                    </span>
                    <button
                        type="button"
                        onClick={onEdit}
                        className="mt-0.5 block text-left text-xs font-semibold hover:underline"
                        style={{color: species.noteIsDraft && !species.threatened ? "#FFCC00" : GUIDE_NEON}}
                    >
                        {editing ? words.speciesCloseNote : action}
                    </button>
                </span>
                <GuideSwitch checked={!species.hidden} disabled={busy} label={fillGuideWords(words.showInGuide, {name: species.name})} onChange={onToggle} />
            </div>
            {!editing && species.note ? (
                <p className="mt-2 line-clamp-2 pl-14 text-xs leading-5 text-white/50">
                    {species.noteIsDraft ? <span className="mr-1 font-extrabold uppercase tracking-[0.06em] text-[#FFCC00]">{words.draftBadge}</span> : null}
                    {species.note}
                </p>
            ) : null}
            {editing ? (
                <div className="mt-3 grid gap-2 pb-1">
                    <p className={`text-xs leading-5 ${species.threatened ? "text-[#FF9F0A]" : "text-white/60"}`}>
                        {species.threatened
                            ? words.threatenedNote
                            : words.noteHint}
                    </p>
                    <textarea
                        aria-label={fillGuideWords(words.noteAria, {name: species.name})}
                        rows={6}
                        value={note}
                        placeholder={words.notePlaceholder}
                        onChange={(event) => setNote(event.target.value)}
                        className={`${inputClass} resize-y leading-6`}
                    />
                    <div className="flex items-center justify-between gap-3">
                        <span className={`text-[11px] ${note.length > GUIDE_NOTE_MAX ? "text-red-300" : "text-white/35"}`}>
                            {note.trim() ? `${note.trim().length}/${GUIDE_NOTE_MAX.toLocaleString("en")}` : words.noteEmptyHint}
                        </span>
                        <span className="flex shrink-0 gap-2">
                            <button type="button" onClick={onEdit} className="rounded-full border border-white/20 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-white/[0.06]">{words.cancel}</button>
                            <button
                                type="button"
                                disabled={busy || note.trim().length > GUIDE_NOTE_MAX}
                                onClick={() => void onSaveNote(note)}
                                className="rounded-full px-3.5 py-1.5 text-xs font-extrabold text-black disabled:opacity-40"
                                style={{backgroundColor: GUIDE_NEON}}
                            >
                                {busy ? words.saving : words.saveNote}
                            </button>
                        </span>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

function MediaTile({media, words, busy, onToggle}: {media: GuideMedia; words: AppGuidesWords; busy: boolean; onToggle: () => void}) {
    return (
        <button
            type="button"
            disabled={busy || !media.id}
            onClick={onToggle}
            aria-label={media.hidden ? words.tileHidden : words.tileShown}
            aria-pressed={!media.hidden}
            className="relative aspect-square overflow-hidden bg-[#1F1F1F] disabled:cursor-wait"
        >
            <GuidePhoto media={media} size="thumb" className={`h-full w-full transition ${media.hidden ? "opacity-30" : ""}`} />
            <span className="absolute right-1.5 top-1.5" style={{color: media.hidden ? "rgba(255,255,255,0.55)" : GUIDE_NEON}}>
                <GuideGlyph name={media.hidden ? "eye-off" : "check"} className="h-5 w-5 drop-shadow" />
            </span>
            {media.kind && media.kind !== "photo" ? (
                <span className="absolute bottom-1.5 left-1.5 bg-black/70 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">{media.kind}</span>
            ) : null}
        </button>
    );
}

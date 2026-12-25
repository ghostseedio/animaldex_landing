/**
 * iOS `ProfileCaptureGridGrouping`: one grid cell per AnimalDex index, newest
 * capture first; captures without an index each keep their own cell.
 */

import type {ProfileCaptureGridSort} from "@/lib/profile-editor";

/** A phone's first screen of the grid (three rows): asked for at once; the rest when they come near. */
export const PROFILE_FIRST_PICTURES = 9;

export type ProfileGridCapture = {
    id: string;
    animalName: string;
    capturedAt: string | null;
    href: string;
    imageSrc: string;
    animalDexNumber: number | null;
    isMovingMedia: boolean;
    level?: number;
    /** The server's stored star score (GRADING-4); null/absent sorts after every scored card. */
    starScore?: number | null;
    /** The stored community stars, 1-5, for the tile's chip (every tile, whatever the sort); null/absent: no chip. */
    captureStars?: number | null;
    /** The stored grade (GRADING-1): the tie-break within a star score. */
    captureGrade?: number | null;
};

export type ProfileGridItem<T extends ProfileGridCapture = ProfileGridCapture> = {
    id: string;
    representative: T;
    animalDexNumber: number | null;
    captureCount: number;
    /** Level of the capture the cell opens (iOS `ProfileCaptureGridItem.level`). */
    level: number;
    isMovingMedia: boolean;
};

const time = (value: string | null) => (value ? Date.parse(value) || 0 : 0);

/** iOS pads to three digits: #007, #042, #1234. */
export function formatAnimalDexNumber(value: number) {
    return `#${String(value).padStart(3, "0")}`;
}

/**
 * The grid in the owner's order. Recent and index group by AnimalDex index;
 * custom (iOS `customOrderedSnapshot`) is one cell per chosen capture, in the
 * order they were tapped, and nothing else. Star order is the stored star
 * score (highest first), then the stored grade, then newest; cards with no
 * stored score come last.
 */
export function buildProfileGridItems<T extends ProfileGridCapture>(
    captures: T[],
    sort: ProfileCaptureGridSort,
    customCaptureIds: string[] = []
): ProfileGridItem<T>[] {
    if (sort === "custom") {
        const byId = new Map(captures.map((capture) => [capture.id.toLowerCase(), capture] as const));
        const seen = new Set<string>();
        return customCaptureIds.flatMap((raw) => {
            const id = raw.toLowerCase();
            const capture = byId.get(id);
            if (!capture || seen.has(id)) return [];
            seen.add(id);
            return [{
                id: `capture:${id}`,
                representative: capture,
                animalDexNumber: capture.animalDexNumber,
                captureCount: 1,
                level: capture.level ?? 1,
                isMovingMedia: capture.isMovingMedia
            }];
        });
    }

    const groups = new Map<string, T[]>();
    for (const capture of captures) {
        const key = capture.animalDexNumber != null ? `index:${capture.animalDexNumber}` : `capture:${capture.id.toLowerCase()}`;
        const group = groups.get(key);
        if (group) group.push(capture);
        else groups.set(key, [capture]);
    }

    const items = Array.from(groups, ([id, group]) => {
        const sorted = [...group].sort((a, b) => time(b.capturedAt) - time(a.capturedAt));
        const representative = sorted[0];
        return {
            id,
            representative,
            animalDexNumber: representative.animalDexNumber,
            captureCount: group.length,
            level: representative.level ?? 1,
            isMovingMedia: representative.isMovingMedia
        };
    });

    return items.sort((a, b) => {
        if (sort === "stars") {
            const left = a.representative.starScore ?? Number.NEGATIVE_INFINITY;
            const right = b.representative.starScore ?? Number.NEGATIVE_INFINITY;
            if (left !== right) return right - left;
            const byGrade = (b.representative.captureGrade ?? 0) - (a.representative.captureGrade ?? 0);
            if (byGrade) return byGrade;
        }
        if (sort === "index") {
            const left = a.animalDexNumber ?? Number.POSITIVE_INFINITY;
            const right = b.animalDexNumber ?? Number.POSITIVE_INFINITY;
            if (left !== right) return left - right;
        }
        const byTime = time(b.representative.capturedAt) - time(a.representative.capturedAt);
        return byTime || a.id.localeCompare(b.id);
    });
}

export type ProfileGridSortWords = {
    gridSortedByIndex: string;
    gridSortedByStars: string;
    gridHandPicked: string;
    /** "Visitors see: {line}" */
    gridVisitorsSee: string;
};

/**
 * The one quiet line under the last grid row that says how the owner ordered
 * or narrowed the public grid (iOS `ProfileCaptureGridSort.publicCaption`), so
 * a visitor is not left guessing. null for the default order. On your own
 * profile it reads as what visitors see. Custom is the owner's own pick.
 */
export function profileGridSortCaption(
    sort: ProfileCaptureGridSort,
    isOwner: boolean,
    words: ProfileGridSortWords
): string | null {
    const line = sort === "index" ? words.gridSortedByIndex
        : sort === "stars" ? words.gridSortedByStars
        : sort === "custom" ? words.gridHandPicked
        : null;
    if (!line) return null;
    return isOwner ? words.gridVisitorsSee.replace("{line}", line) : line;
}

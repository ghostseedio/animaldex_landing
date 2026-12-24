export type CaptureSettingLabel = "Wild" | "Zoo" | "Domestic" | "Farm";

export type CaptureSettingRow = {
    zoo_or_wild?: string | null;
    human_context?: string | null;
};

/** True for the word the analysis stores when nobody could tell ("Unknown"), in any case or spacing. */
export function isUnknownCaptureLabel(value: string | null | undefined) {
    return value?.trim().toLowerCase() === "unknown";
}

/**
 * The first of a capture's setting and how the animal lives with people that says something, as stored. "Unknown" and
 * empty say nothing, so the chip, the line or the part of the sentence is left out (null).
 */
export function knownCaptureLabel(...values: Array<string | null | undefined>): string | null {
    for (const value of values) {
        const label = value?.trim();
        if (label && !isUnknownCaptureLabel(label)) return label;
    }
    return null;
}

/**
 * A Discover post's setting as it may be shown. Its own label can read "Unknown", or Wild for a setting nobody could
 * tell; neither is said.
 */
export function shownDiscoverSetting(item: {contextLabel?: string | null; settingTag?: string | null; humanContext?: string | null}): string | null {
    if (isUnknownCaptureLabel(item.settingTag)) {
        return parseCaptureSettingLabel({zoo_or_wild: item.settingTag, human_context: item.humanContext});
    }
    return knownCaptureLabel(item.contextLabel);
}

/**
 * iOS `parseSettingTag` / `SettingTag.fromLegacyStorageString`, except that a setting stored as "Unknown" is never
 * Wild: "Free-ranging" alone does not say where the animal lives.
 */
export function parseCaptureSettingLabel(row: CaptureSettingRow): CaptureSettingLabel | null {
    const raw = row.zoo_or_wild?.trim() ?? "";

    if (raw) {
        if (raw === "Wild" || raw === "Zoo" || raw === "Domestic" || raw === "Farm") {
            return raw;
        }

        const lower = raw.toLowerCase();
        if (lower.includes("zoo")) return "Zoo";
        if (lower.includes("wild")) return "Wild";
        if (lower.includes("domestic")) return "Domestic";
        if (lower.includes("farm")) return "Farm";
        if (!isUnknownCaptureLabel(raw)) {
            return null;
        }
    }

    switch (row.human_context?.trim()) {
        case "Pet":
            return "Domestic";
        case "Livestock":
            return "Farm";
        case "Captive":
            return "Zoo";
        case "Free-ranging":
            return raw ? null : "Wild";
        default:
            return null;
    }
}

export function isDomesticCaptureSetting(label: CaptureSettingLabel | null) {
    return label === "Domestic" || label === "Farm";
}

export function countCaptureSettingLabels(rows: CaptureSettingRow[]) {
    let wild = 0;
    let zoo = 0;
    let domestic = 0;
    let farm = 0;

    for (const row of rows) {
        const label = parseCaptureSettingLabel(row);
        if (label === "Wild") wild += 1;
        else if (label === "Zoo") zoo += 1;
        else if (label === "Domestic") domestic += 1;
        else if (label === "Farm") farm += 1;
    }

    return {wild, zoo, domestic, farm};
}

/** Display label for capture cards (Farm stays Farm; unknown becomes null). */
export function getCaptureContextLabel(row: CaptureSettingRow) {
    return parseCaptureSettingLabel(row);
}

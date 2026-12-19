"use client";

/**
 * ANIMAL-POST's three switches (owner idea 2026-12-19; `ark_animal_post_settings_v1` / `_set_v1`), among how the animals talk with the
 * person (the chat's memory and settings panel): "Animals can carry messages for me", "Let friends' people message me directly",
 * "Animals may mention a topic we both like". Shown only where the server says the feature is theirs (`available`); until then, and
 * where it is off, nothing is drawn.
 */

import React, {useState} from "react";
import type {ArkPostWords} from "@/lib/ark-animal-post-words";
import {useAnimalPostSettings} from "@/components/ask-animaldex/use-animal-post";

/** One switch, drawn as the chat's other preference rows are. */
export function AnimalPostSwitch({title, detail, value, disabled, onChange}: {
    title: string;
    detail: string | null;
    value: boolean;
    disabled: boolean;
    onChange: (value: boolean) => void;
}) {
    return (
        <label className="flex cursor-pointer items-start gap-3 border-b border-white/[0.06] px-4 py-3 last:border-b-0">
            <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-white">{title}</span>
                {detail ? <span className="mt-0.5 block text-[11px] leading-4 text-ink-400">{detail}</span> : null}
            </span>
            <input
                type="checkbox"
                role="switch"
                checked={value}
                disabled={disabled}
                onChange={(event) => onChange(event.target.checked)}
                className="peer sr-only"
            />
            <span
                aria-hidden="true"
                className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary-300 ${value ? "bg-primary-400" : "bg-white/15"} ${disabled ? "opacity-50" : ""}`}
            >
                <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${value ? "left-[18px]" : "left-0.5"}`} />
            </span>
        </label>
    );
}

/** The three rows, or nothing. */
export function AnimalPostSettingsRows({words, failed}: {words: ArkPostWords; failed?: string}) {
    const {settings, change} = useAnimalPostSettings();
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState(false);
    if (!settings) return null;
    const set = async (next: {enabled?: boolean; directOk?: boolean; interests?: boolean}) => {
        setSaving(true);
        setProblem(false);
        const ok = await change(next);
        setSaving(false);
        if (!ok) setProblem(true);
    };
    return (
        <div data-testid="animal-post-settings">
            <p className="px-4 pb-1 pt-3 text-xs font-bold uppercase tracking-[0.06em] text-ink-400" data-testid="animal-post-settings-title">{words.settingsSection}</p>
            <AnimalPostSwitch title={words.enableTitle} detail={words.enableDetail} value={settings.enabled} disabled={saving} onChange={(value) => void set({enabled: value})} />
            <AnimalPostSwitch title={words.directSettingTitle} detail={words.directSettingDetail} value={settings.directOk} disabled={saving} onChange={(value) => void set({directOk: value})} />
            <AnimalPostSwitch title={words.interestsTitle} detail={words.interestsDetail} value={settings.interests} disabled={saving} onChange={(value) => void set({interests: value})} />
            {problem ? <p className="px-4 pb-3 text-[11px] text-ink-400" role="alert">{failed ?? words.failed}</p> : null}
        </div>
    );
}

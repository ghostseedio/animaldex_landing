"use client";

/**
 * "Others can talk to my Ark animals" (ark-talk-others DESIGN §9): for all of
 * them, one by one, and the daily line about it. The database enforces each
 * (`ark_talk_context_v1`), so an older app cannot get round them. Nothing is
 * drawn until the account's answer is in.
 */

import {useEffect, useState} from "react";
import {SettingsDivider, SettingsIcons, SettingsSection, SettingsActionRow, SettingsToggleRow} from "@/app/[locale]/(authenticated)/app/settings/_components/settings-ui";
import {decodeArkTalkSettings, type ArkTalkSettings, type ArkTalkWords} from "@/lib/ark-talk";
import {smallPhoto} from "@/lib/small-photo";

type OwnAnimal = {captureId: string; name: string; imageSrc: string | null};

export default function ArkTalkSection({words, digest}: {words: ArkTalkWords; digest: boolean}) {
    const [settings, setSettings] = useState<ArkTalkSettings | null>(null);
    const [animals, setAnimals] = useState<OwnAnimal[] | "loading" | "failed" | null>(null);
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        void fetch("/api/ark/talk/settings", {headers: {Accept: "application/json"}})
            .then((response) => (response.ok ? response.json() as Promise<{settings?: unknown}> : null))
            .then((payload) => {
                const read = decodeArkTalkSettings(payload?.settings);
                if (!cancelled && read) setSettings(read);
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, []);

    async function change(body: Record<string, unknown>, next: ArkTalkSettings) {
        const previous = settings;
        setSettings(next);
        setSaving(true);
        setFailed(false);
        try {
            const response = await fetch("/api/ark/talk/settings", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
            const payload = await response.json().catch(() => null) as {settings?: unknown} | null;
            const saved = response.ok ? decodeArkTalkSettings(payload?.settings) : null;
            if (!saved) throw new Error(String(response.status));
            setSettings(saved);
        } catch {
            setSettings(previous);
            setFailed(true);
        } finally {
            setSaving(false);
        }
    }

    function openAnimals() {
        setAnimals("loading");
        void fetch("/api/ark/talk/settings?animals=1", {headers: {Accept: "application/json"}})
            .then((response) => (response.ok ? response.json() as Promise<{animals?: OwnAnimal[]}> : null))
            .then((payload) => setAnimals(payload?.animals ?? "failed"))
            .catch(() => setAnimals("failed"));
    }

    if (!settings) return null;
    return (
        <SettingsSection footer={failed ? words.settingsFailed : words.settingsAllowNote}>
            <SettingsToggleRow
                icon={SettingsIcons.cloud}
                title={words.settingsAllow}
                checked={settings.enabled}
                onChange={(enabled) => void change({enabled}, {...settings, enabled})}
                disabled={saving}
            />
            {digest ? (
                <>
                    <SettingsDivider />
                    <SettingsToggleRow
                        icon={SettingsIcons.bell}
                        title={words.settingsDigest}
                        subtitle={words.settingsDigestNote}
                        checked={settings.digestEnabled}
                        onChange={(digestEnabled) => void change({digestEnabled}, {...settings, digestEnabled})}
                        disabled={saving}
                    />
                </>
            ) : null}
            {settings.enabled ? (
                <>
                    <SettingsDivider />
                    {Array.isArray(animals) ? (
                        animals.length === 0 ? (
                            <p className="px-4 py-3 text-[13px] leading-5 text-white/60">{words.settingsNone}</p>
                        ) : (
                            <ul className="max-h-[26rem] overflow-y-auto" data-testid="ark-talk-animals">
                                {animals.map((animal) => {
                                    const open = !settings.closedCaptureIds.includes(animal.captureId);
                                    return (
                                        <li key={animal.captureId}>
                                            <SettingsToggleRow
                                                icon={animal.imageSrc
                                                    // eslint-disable-next-line @next/next/no-img-element -- the reader's own photo, already sized
                                                    ? <img loading="lazy" src={smallPhoto(animal.imageSrc)} alt="" className="h-7 w-7 object-cover" />
                                                    : SettingsIcons.person}
                                                title={animal.name}
                                                checked={open}
                                                onChange={(allow) => void change({captureId: animal.captureId, allow}, {
                                                    ...settings,
                                                    closedCaptureIds: allow
                                                        ? settings.closedCaptureIds.filter((id) => id !== animal.captureId)
                                                        : [...settings.closedCaptureIds, animal.captureId]
                                                })}
                                                disabled={saving}
                                            />
                                        </li>
                                    );
                                })}
                            </ul>
                        )
                    ) : (
                        <SettingsActionRow
                            icon={SettingsIcons.person}
                            title={animals === "failed" ? words.loadFailed : words.settingsChoose}
                            subtitle={animals === "failed" ? words.tryAgain : undefined}
                            onClick={openAnimals}
                            disabled={animals === "loading"}
                        />
                    )}
                </>
            ) : null}
        </SettingsSection>
    );
}

"use client";

import {useEffect, useState} from "react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";

type Settings = {opted_in: boolean; prompt_dismissed: boolean; commission_bps: number; live_count: number; eligible_hint: number};
type Words = {title: string; detail: string; on: string; notNow: string; isOn: string};

/**
 * One-tap opt-in for "Sell T-shirts of my best captures" (opt-in, off by default). Shows only to a signed-in person
 * who has public grade 8+ captures, hasn't opted in and hasn't dismissed it. Renders nothing while signed out or
 * before the server piece exists (the RPC errors), so it falls back cleanly.
 */
export function SellTeesPrompt({words}: {words: Words}) {
    const [settings, setSettings] = useState<Settings | null>(null);
    const [busy, setBusy] = useState(false);
    const [justOn, setJustOn] = useState(false);
    const [hidden, setHidden] = useState(false);

    useEffect(() => {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) return;
        let alive = true;
        supabase.auth.getSession().then(({data}) => {
            if (!data.session || !alive) return;
            supabase.rpc("my_merch_settings_v1").then(({data: value, error}) => {
                if (alive && !error && value) setSettings(value as Settings);
            });
        });
        return () => {
            alive = false;
        };
    }, []);

    if (hidden || !settings) return null;
    if (!justOn && (settings.opted_in || settings.prompt_dismissed || settings.eligible_hint < 1)) return null;

    const percent = Math.round(settings.commission_bps / 100);
    const act = async (on: boolean) => {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) return;
        setBusy(true);
        const {error} = on ? await supabase.rpc("set_my_merch_opt_in_v1", {p_opt_in: true}) : await supabase.rpc("dismiss_my_merch_prompt_v1");
        setBusy(false);
        if (error) return;
        if (on) setJustOn(true);
        else setHidden(true);
    };

    return (
        <section className="box flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
                <h2 className="part-title-sm">{words.title}</h2>
                <p className="mt-1.5 text-base text-ink-200">{justOn ? words.isOn : words.detail.replace("{percent}", String(percent))}</p>
            </div>
            {justOn ? null : (
                <div className="flex shrink-0 gap-2">
                    <button type="button" disabled={busy} onClick={() => act(true)} className="btn btn-second btn-sm">{words.on}</button>
                    <button type="button" disabled={busy} onClick={() => act(false)} className="btn btn-text btn-sm">{words.notNow}</button>
                </div>
            )}
        </section>
    );
}

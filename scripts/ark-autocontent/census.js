// Ark auto content (lane C34-AUTOCONTENT): the episode census, run in the social-clips page with --eval after the world
// is up. `__AC` (set by the generated prefix): {slugs: [...], ids: [id prefixes to pin], slots, from}. Returns, per
// species, every episode its scheduled animals act in the window: recipe, start, the keys (block, times, catch).
(async () => {
    const AC = window.__AC;
    const S = window.__social;
    const debug = window.__arkDebug;
    if (AC.ids?.length) {
        await S.pin(AC.ids);
        for (let k = 0; k < 20; k++) { await S.tick(0.1, 1); await new Promise((r) => setTimeout(r, 400)); }
    }
    const out = {};
    for (const slug of AC.slugs) {
        const entries = debug.entries().filter((e) => e.animal.model_slug === slug);
        const rows = [];
        for (const e of entries) {
            if (!e.sched) continue;
            const seen = new Set();
            for (let k = 0; k < AC.slots; k++) {
                let got = null;
                try { got = debug.episodeOf(e.animal.id, AC.from + k * 80 + 1); } catch { got = null; }
                const ep = got?.ep;
                if (!ep || seen.has(ep.t0)) continue;
                seen.add(ep.t0);
                rows.push({id: e.animal.id, island: e.animal.island ?? null, container: e.animal.container ?? null, length: e.length, recipe: ep.recipe, t0: ep.t0, t1: ep.t1, other: ep.other ?? null,
                    keys: ep.keys.map((x) => ({b: x.b, t0: +(x.t0 - ep.t0).toFixed(2), t1: +(x.t1 - ep.t0).toFixed(2), caught: x.caught, from: x.from ? {x: +x.from.x.toFixed(1), y: +x.from.y.toFixed(1), z: +x.from.z.toFixed(1)} : null}))});
            }
        }
        out[slug] = {drawn: entries.length, scheduled: entries.filter((e) => e.sched).length, episodes: rows};
    }
    return JSON.stringify(out);
})()

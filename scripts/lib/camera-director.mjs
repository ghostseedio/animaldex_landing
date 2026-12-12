/**
 * The film camera director's line-of-sight logic (lane C34-VIRAL, owner 12-12: "the brick-wall gull"): pure, no page
 * access. A harness gives it the plan's view for each frame and a `test(views)` that says, per view, whether the animal
 * is hidden from that eye (`__social.clear` in src/ark-scene/social-entry.ts: the engine's own close-up sight lines plus
 * rays from the animal to the eye). Shared by scripts/ark-social-clips.mjs and the C34-TALES harness.
 *
 * Grammar: the plan's view costs least. Every `every` frames its line of sight is tested; hidden on two tests running
 * (or on the first frame) the nearest clear view of a ring round the animal is chosen (round it, closer, higher, a
 * little further) and the camera CUTS there, never gliding through a wall. While on another view it tries the plan's
 * own view again every `back` frames and cuts back once that has been clear on two tests running. A shot is held at
 * least `hold` frames after a cut (no flicker of cuts), unless the view in use is hidden for good.
 *
 *   const d = createDirector();
 *   const view = await d.frame(i, baseView, test);   // the view to set this frame; d.cuts: frame indices of cuts
 */

/** Offsets round the plan's view: azimuth (rad), polar (rad, negative = higher), distance scale; cost-ordered. */
export function directorRing() {
    const ring = [];
    for (const daz of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4, 1.8, -1.8, 2.3, -2.3, 2.8, -2.8, Math.PI])
        for (const ds of [1, 0.72, 0.5, 1.35])
            for (const dpol of [0, -0.22, -0.45])
                if (daz || ds !== 1 || dpol) ring.push({daz, dpol, ds, cost: Math.abs(daz) + Math.abs(dpol) * 1.6 + Math.abs(1 - ds) * 1.4});
    return ring.sort((a, b) => a.cost - b.cost);
}

const PLAN = Object.freeze({daz: 0, dpol: 0, ds: 1});
const same = (a, b) => a.daz === b.daz && a.dpol === b.dpol && a.ds === b.ds;
const isPlan = (o) => same(o, PLAN);

/** The plan's view moved by an offset (polar kept between 0.3 and 1.56 rad: never under the ground, never straight down). */
export function offView(base, o) {
    return {...base, distance: base.distance * o.ds, polar: Math.min(1.56, Math.max(0.3, base.polar + o.dpol)), azimuth: base.azimuth + o.daz};
}

export function createDirector({every = 3, back = 45, hold = 30, log = () => {}} = {}) {
    const ring = directorRing();
    const d = {
        off: {...PLAN},
        cuts: [],
        cutSinceLog: false,
        hidden: 0,
        planClear: 0,
        lastWhat: "",
        lastCut: -1e9,
        /** The offset now as a short label, or "" on the plan's own view. */
        label: () => (isPlan(d.off) ? "" : `${d.off.daz.toFixed(2)},${d.off.dpol},${d.off.ds}`),
        /** The view for frame `i` (and a cut when the plan's view, or the one in use, is hidden). */
        async frame(i, base, test) {
            const cut = (o, why) => {
                d.off = {daz: o.daz, dpol: o.dpol, ds: o.ds};
                d.hidden = 0;
                d.planClear = 0;
                if (i > 0) { d.cuts.push(i); d.cutSinceLog = true; d.lastCut = i; }
                log(`${i ? "cut" : "start"} at frame ${i}: ${why}; view offset ${d.label() || "the plan's own"}`);
            };
            if (i % every === 0) {
                const asks = [offView(base, d.off)];
                const tryBack = !isPlan(d.off) && i % back === 0;
                if (tryBack) asks.push(base);
                const r = (await test(asks)) ?? [];
                const now = r[0];
                d.hidden = now?.blocked ? d.hidden + 1 : 0;
                if (tryBack) d.planClear = r[1] && !r[1].blocked ? d.planClear + 1 : 0;
                // (A shot held at least `hold` frames after a cut: a cut away from a view hidden on two tests waits for it
                // unless the view stays hidden (four tests running, or no place for an eye at all); a cut back never hurries.)
                const settled = i - d.lastCut >= hold;
                const stuck = d.hidden >= 4 || /no place for an eye/.test(now?.what || "");
                if (now?.blocked && (i === 0 || (d.hidden >= 2 && (settled || stuck)))) {
                    d.lastWhat = now.what || "";
                    const cands = ring.filter((c) => !same(c, d.off));
                    if (!isPlan(d.off)) cands.unshift({...PLAN, cost: 0});
                    const rs = (await test(cands.map((c) => offView(base, c)))) ?? [];
                    const k = rs.findIndex((q) => q && !q.blocked);
                    if (k >= 0) cut(cands[k], `${now.what || "something"} hides it`);
                    else log(`frame ${i}: hidden (${now.what || "?"}) and no clear view in the ring`);
                } else if (d.planClear >= 2 && settled) cut(PLAN, "the plan's own view is clear again");
            }
            return offView(base, d.off);
        }
    };
    return d;
}

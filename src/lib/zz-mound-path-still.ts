// Probe (never commit): a slumped mound from above: drawn mesh over shin height, old circle (foot) vs new (reach), a wild path across.
import "@/lib/ark-world-v3-first";
import sharp from "sharp";
import {Matrix4, Vector3} from "three";
import {worldSampler} from "@/ark-scene/world-sampler";
import {scheduleWorld} from "@/ark-scene/behaviour-schedule";
import {savannaMounds} from "@/ark-scene/mounds";
import {moundMesh} from "@/ark-scene/mound-shapes";
import {moundMatrix} from "@/ark-scene/props/mound-batch";
import {MOUND_SHIN} from "@/ark-scene/collide/mound-reach";
const world = scheduleWorld(worldSampler());
const nav = world.nav;
const ms = savannaMounds();
const picks = [6, 9];
const W = 520, H = 560, S = 70;
const panels: string[] = [];
for (const k of picks) {
    const m = ms[k];
    const c = nav.colliders!.list.find((q) => q.id === `mound:${k}`)!;
    const X = (x: number) => W / 2 + (x - m.x) * S, Y = (z: number) => H / 2 + 20 + (z - m.z) * S;
    let svg = `<rect width="${W}" height="${H}" fill="#e9e2cf"/>`;
    const p = moundMesh(m.form, m.variant, 1).positions; const m4 = moundMatrix(m, new Matrix4()); const v = new Vector3();
    for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m4); if (v.y > m.y + MOUND_SHIN) svg += `<circle cx="${X(v.x).toFixed(1)}" cy="${Y(v.z).toFixed(1)}" r="1.6" fill="#8a6a4a"/>`; }
    svg += `<circle cx="${X(m.x)}" cy="${Y(m.z)}" r="${m.foot * S}" fill="none" stroke="#d0281e" stroke-width="3" stroke-dasharray="9,6"/>`;
    svg += `<circle cx="${X(m.x)}" cy="${Y(m.z)}" r="${c.r * S}" fill="none" stroke="#1aa52a" stroke-width="3"/>`;
    const a = {x: m.x - c.r - 2.5, z: m.z}, b = {x: m.x + c.r + 2.5, z: m.z};
    const path = nav.path(a, b, "walk", 0.5, 900, undefined, 0.3);
    svg += `<polyline points="${path.map((q) => `${X(q.x).toFixed(1)},${Y(q.z).toFixed(1)}`).join(" ")}" fill="none" stroke="#1a4fd0" stroke-width="3"/>`;
    svg += `<line x1="${X(a.x)}" y1="${Y(a.z)}" x2="${X(b.x)}" y2="${Y(b.z)}" stroke="#d0281e" stroke-width="1.5" stroke-dasharray="4,4"/>`;
    svg += `<rect width="${W}" height="40" fill="rgba(0,0,0,.65)"/><text x="10" y="26" font-family="Helvetica" font-size="15" fill="#fff">mound ${k} (${m.form}): foot ${m.foot.toFixed(2)} m → drawn reach ${c.r.toFixed(2)} m</text>`;
    panels.push(svg);
}
const full = `<svg width="${W * panels.length}" height="${H + 50}" xmlns="http://www.w3.org/2000/svg">${panels.map((s, i) => `<g transform="translate(${i * W},0)">${s}</g>`).join("")}
<rect y="${H}" width="${W * panels.length}" height="50" fill="#222"/><text x="10" y="${H + 30}" font-family="Helvetica" font-size="15" fill="#fff">From above. Brown: the mound as drawn over 0.3 m. Red dashed: its circle before (the site's foot, the zebra walked in); green: now (its drawn reach). Blue: a wild walker's way across, round it.</text></svg>`;
void sharp(Buffer.from(full)).png().toFile(process.argv[2]).then(() => console.log("written"));
console.log("ok");

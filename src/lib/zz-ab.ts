import {abilitiesOf} from "@/ark-control/species";
for (const s of (process.env.S ?? "").split(",")) { try { const a = abilitiesOf(s); console.log(s, a.canClimb, a.height.toFixed(3), a.D, a.radius.toFixed(3)); } catch (e) { console.log(s, "?", String(e).slice(0, 60)); } }

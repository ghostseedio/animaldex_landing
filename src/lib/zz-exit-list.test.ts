import test from "node:test";
import {exitJumpOf} from "@/ark-control/jump";
import {abilitiesOf} from "@/ark-control/species";
test("x", () => { for (const s of ["asian-small-clawed-otter","european-otter","california-sea-lion","grey-seal","harbor-seal","leopard-seal","weddell-seal","walrus","brown-bear","polar-bear","chimpanzee","ring-tailed-lemur","mallard","red-fox","gentoo-penguin"]) { const a = abilitiesOf(s) as any; const j = exitJumpOf(a); console.log(s, "h", a.height.toFixed(2), "exit", j ? `${j.height.toFixed(2)}/${j.length.toFixed(2)}` : "none"); } });

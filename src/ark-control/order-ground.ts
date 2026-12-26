/**
 * The ground an ordered animal goes about on, where the island's own cells don't have it: in a tank (they are the building's
 * the tank stands in), and on the water's bed for a kind that lives there (a sea star, an urchin, a river snail: under more
 * water than it could wade, and it neither swims nor flies). To a swimmer it is the tank's water, to a crawler the bed, dry
 * to it, as practice has it (`ark-practice/room.ts` keptTerrain); past the glass, or out of its water, a wall. The order's
 * script, its mover and the room's check of its poses all read this one. Pure.
 */
import type {Abilities} from "@/ark-control/species";
import {CELL, WATER_KIND, type Terrain, type TerrainCell} from "@/ark-control/terrain";
import {TankIndex, type WaterTank} from "@/ark-control/water-tanks";

/** Water this shallow is dry to it (m; as the rules have it for a walker). */
const DRY_M = 0.05;

/** Whether a kind lives on the bed there: only its feet to go on, and more water over it than it wades. */
export const livesOnBed = (a: Abilities, depth: number): boolean => a.land && !a.canSwim && !a.paddles && !a.canFly && depth > a.wadeDepth + DRY_M;

const FLOOR = CELL.BLOCKED | CELL.ROOF | CELL.CLIMB | CELL.SOIL | CELL.SHORE | CELL.DECK | CELL.WATER;
const wall = (cell: TerrainCell, over: number): TerrainCell => ({...cell, depth: 0, water: WATER_KIND.NONE, surface: cell.height, floor: over, climbTop: 0, flags: (cell.flags | CELL.BLOCKED) & ~(CELL.WALK | CELL.WATER | CELL.CLIMB)});
/** What holds a body there is the ground's own: none of the island's solids, rooms and tanks, and no water but its cells'. */
const OWN = {exactWater: true, solids: null, rocks: null, pools: null, indoors: null, tanks: null, roofs: null, depthAt: undefined, bedHeight: undefined} as const;

/** A body's margin from a tank's glass (m): its radius, never more than leaves it a little room. */
export const tankMargin = (tank: WaterTank, radius: number): number => Math.max(0, Math.min(radius, Math.min(tank.hw, tank.hd) - 0.03));

/** In a tank: its water to a swimmer, its bed to a crawler. `pen`: its own (a hall's tank stands over cells of no pen). */
export function tankGround(base: Terrain, tank: WaterTank, wet: boolean, margin: number, pen: number | null): Terrain {
    const inside = (x: number, z: number) => TankIndex.inside(tank, x, z, margin - 1e-6);
    return Object.assign(Object.create(base) as Terrain, OWN, {
        height: (x: number, z: number): number => (inside(x, z) ? tank.floor : base.height(x, z)),
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell) return null;
            if (!inside(x, z)) return wall(cell, tank.top + 1000);
            const {deck: _deck, roof: _roof, perch: _perch, canopy: _canopy, ...bare} = cell;
            void _deck, _roof, _perch, _canopy;
            return {
                ...bare, height: tank.floor, depth: wet ? tank.top - tank.floor : 0, water: !wet ? WATER_KIND.NONE : tank.salt ? WATER_KIND.SALT : WATER_KIND.FRESH, surface: wet ? tank.top : tank.floor,
                floor: wet ? tank.top : tank.floor, pen: pen ?? cell.pen, slope: 0, climbTop: 0, flags: (cell.flags & ~FLOOR) | (wet ? CELL.WATER : CELL.WALK), tank: tank.id
            };
        }
    });
}

/** The nearest point of a tank's water with that margin from its glass. */
export function inTank(tank: WaterTank, x: number, z: number, margin: number): {x: number; z: number} {
    const {lx, lz} = TankIndex.local(tank, x, z);
    const w = Math.max(tank.hw - margin, 0), d = Math.max(tank.hd - margin, 0);
    const cx = Math.min(Math.max(lx, -w), w), cz = Math.min(Math.max(lz, -d), d);
    const c = Math.cos(tank.rot), s = Math.sin(tank.rot);
    return {x: tank.x + cx * c - cz * s, z: tank.z + cx * s + cz * c};
}

/** On the island's own beds: every cell under water its floor, the land a wall. */
export function bedGround(base: Terrain): Terrain {
    return Object.assign(Object.create(base) as Terrain, {exactWater: true, depthAt: undefined}, {
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell) return null;
            if (cell.depth <= DRY_M) return wall(cell, cell.floor ?? cell.height);
            return {...cell, depth: 0, water: WATER_KIND.NONE, surface: cell.height, floor: cell.height, climbTop: 0, flags: (cell.flags & ~(CELL.WATER | CELL.SHORE)) | CELL.WALK};
        }
    });
}

/**
 * A pen this ground has none of, opened since it was made: its floor as far as its fence, bare (what stood on the plot before is
 * no longer drawn there), a wall past it.
 */
export function penGround(base: Terrain, keep: (x: number, z: number) => boolean, pen: number): Terrain {
    return Object.assign(Object.create(base) as Terrain, OWN, {
        cell(x: number, z: number): TerrainCell | null {
            const cell = base.cell(x, z);
            if (!cell) return null;
            if (!keep(x, z)) return wall(cell, cell.floor ?? cell.height);
            const {deck: _deck, roof: _roof, perch: _perch, canopy: _canopy, ...bare} = cell;
            void _deck, _roof, _perch, _canopy;
            return {...bare, depth: 0, water: WATER_KIND.NONE, surface: cell.height, floor: cell.height, pen, climbTop: 0, flags: (cell.flags & ~FLOOR) | CELL.WALK};
        }
    });
}

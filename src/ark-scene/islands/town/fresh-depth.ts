/** The town's fresh water carries its depth in its vertex colour's green, this many metres to 1 (`render/scenery.ts`
 * writes it in the worker, `render/water.ts` reads it): a module of its own so the worker takes no three with it. */
export const FRESH_DEPTH_SCALE = 4;

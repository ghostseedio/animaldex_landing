/**
 * SPIKE (three r187, branch only): the TSL names the ports were written against (r170) on r187. r176+ renamed the view
 * and world normals: r170's `normalView` (the geometry's, before normalNode) is r187's `normalViewGeometry`, r170's
 * `transformedNormalView` (the final one) is r187's `normalView`; likewise the world ones. `atan2(y, x)` is `atan(y, x)`.
 */
export * from "three/tsl";
export {atan as atan2, normalViewGeometry as normalView, normalView as transformedNormalView, normalWorldGeometry as normalWorld, normalWorld as transformedNormalWorld} from "three/tsl";

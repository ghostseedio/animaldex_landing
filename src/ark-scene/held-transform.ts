import type {Object3D} from "three";

/**
 * PERF 12-04: three composes every object's matrix and multiplies it into its world matrix on every render
 * (`updateMatrixWorld`, ~5% of a drag's main thread at CPU x2), though nearly everything in the Ark never moves after
 * it is made. An object held here keeps the matrix it has now, and three skips it unless an ancestor moved. Only for an
 * object whose position, rotation and scale nothing sets again (the scene's root, the instanced animal bodies and
 * their shadow twins, the asset rocks, floor and trees, all placed by their instances): one moved later would stay
 * where it was. The world matrix is the same, so nothing drawn changes.
 */
export function holdTransform<T extends Object3D>(object: T): T {
    object.updateMatrix();
    object.matrixAutoUpdate = false;
    return object;
}

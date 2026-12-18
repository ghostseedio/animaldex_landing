/**
 * Blooms drawn on the scene's own materials (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §13, amendment C1):
 * the GLSL the environment layer's hooks (`drought-look.ts` hookEnvironment) put into the ground, the grass tufts and the
 * trees, reading the bloom map (`env-uniforms.ts` ARK_BLOOM_MAP: R blossom, G nuts and seeds, B a desert's carpet of
 * flowers, A fruit; `bloom-look.ts` writes it from the record's mast years, general flowerings and superblooms).
 *
 *   - Ground: a desert superbloom's carpet (single flowers, a few centimetres across, in drifts of one colour: sand
 *     verbena's purple, desert sunflower's and dandelion's yellow, gold poppy's orange, primrose white, lupine blue; a wash
 *     of the drift's colour where a flower is under a pixel), its seed heads drying gold after; a mast year's litter of nuts
 *     (acorn and beech-nut brown in the woods, cones' brown on the mountain); windfalls of fruit under a fruiting forest.
 *   - Grass: in a superbloom a share of the desert's tufts are flowering clumps, the rest lush.
 *   - Trees: the crowns of a flowering forest dotted with blossom (each tree its own colour, a share not flowering), then
 *     fruit; a mast year's crowns flecked with nuts. Leaves only (bark untouched), dots near, a tint far off.
 *
 * Pure strings: no three.js. Nothing here runs until a bloom is shown with the app switch `ark_environment` on: the
 * hooks are made only then, and the map is empty (A rect.w 0) until a bloom is written into it.
 */

/** The map's uniforms and its reading at a point (0 off the wild island's square or before any bloom). */
export const BLOOM_PARS = `
uniform sampler2D arkBloomMap;
// (The blooms' colours are written as seen, sRGB; the shaders work in linear light.)
vec3 arkSrgb(vec3 c) { return pow(c, vec3(2.2)); }
uniform vec4 arkBloomRect;
vec4 arkBloomAt(vec2 xz) {
    if (arkBloomRect.w < 0.5) return vec4(0.0);
    vec2 uv = (xz - arkBloomRect.xy) / arkBloomRect.z;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);
    return texture2D(arkBloomMap, uv);
}
`;

/**
 * The ground's blooms (after the drought's and the fire's terms in `drought-look.ts` groundGlsl): needs the terrain
 * fragment's `world`, `p`, `ground`, `arkPixel`, `arkAboveWater`, `sandW`, `snowW` and the noise helpers.
 */
export const BLOOM_GROUND_GLSL = `
    // The environment layer's blooms (\`bloom-glsl.ts\`): a desert's carpet of flowers, seed heads, nut litter, windfalls.
    {
        vec4 arkBloom = arkBloomAt(world.xz);
        float arkBloomLand = arkAboveWater * (1.0 - snowW);
        if ((arkBloom.b > 0.003 || arkBloom.g > 0.003 || arkBloom.a > 0.003) && arkBloomLand > 0.01) {
            // Flowers come out where a dot is at least a few pixels across; a wash of their colour beyond.
            float arkSharp = 1.0 - smoothstep(0.012, 0.045, arkPixel);
            float arkDrift = arkFbm(p * 0.09 - 5.0);
            float arkPatch = arkFbm(p * 0.045 + 11.0);
            if (arkBloom.b > 0.003) {
                // A superbloom: drifts of one kind each, the gaps between them sparse.
                float arkCarpet = arkBloom.b * smoothstep(0.18, 0.55, arkPatch + 0.3 * arkBloom.b) * arkBloomLand;
                vec3 arkYellow = arkSrgb(vec3(0.97, 0.79, 0.1));
                vec3 arkOrange = arkSrgb(vec3(0.98, 0.52, 0.07));
                vec3 arkPurple = arkSrgb(vec3(0.62, 0.28, 0.72));
                vec3 arkWhite = arkSrgb(vec3(0.95, 0.93, 0.85));
                vec3 arkBlue = arkSrgb(vec3(0.36, 0.4, 0.86));
                vec3 arkWash = mix(arkYellow, arkOrange, smoothstep(0.5, 0.66, arkDrift));
                arkWash = mix(arkWash, arkPurple, smoothstep(0.6, 0.78, arkFbm(p * 0.07 + 3.0)));
                arkWash = mix(arkWash, arkBlue, smoothstep(0.7, 0.85, arkFbm(p * 0.05 - 9.0)) * 0.8);
                // Green leaves under them (the rain that made them greened the ground first).
                ground = mix(ground, ground * vec3(0.72, 1.0, 0.55) + vec3(0.004, 0.012, 0.0), arkCarpet * 0.45);
                // Far off, a wash of the drift's colour (the ground showing through the sparse patches); nearer, clumps of
                // flowers half a metre across, then single flowers.
                float arkMid = 1.0 - smoothstep(0.06, 0.2, arkPixel);
                ground = mix(ground, arkWash * (0.75 + 0.5 * arkNoise(p * 1.7)), arkCarpet * mix(0.55, 0.3, arkMid) * (1.0 - arkSharp));
                if (arkMid > 0.01) {
                    vec2 qc = p * 2.2;
                    vec2 cc = floor(qc);
                    float rc = length(fract(qc) - 0.5 - (vec2(arkHash(cc + 5.1), arkHash(cc + 9.3)) - 0.5) * 0.4);
                    float hasC = step(arkHash(cc + 13.7), arkCarpet * 0.8);
                    float pickC = arkHash(cc + 21.9);
                    vec3 clump = pickC < 0.75 ? arkWash : pickC < 0.88 ? arkWhite : arkPurple;
                    ground = mix(ground, clump * (0.8 + 0.4 * arkHash(cc + 2.0)), hasC * (1.0 - smoothstep(0.22, 0.38, rc)) * arkMid * (1.0 - arkSharp) * 0.85);
                }
                if (arkSharp > 0.01) {
                    vec2 q = p * 5.0;
                    vec2 ci = floor(q);
                    vec2 off = (vec2(arkHash(ci + 3.1), arkHash(ci + 7.7)) - 0.5) * 0.55;
                    float r = length(fract(q) - 0.5 - off);
                    float has = step(arkHash(ci + 17.3), arkCarpet * 0.95);
                    float pick = arkHash(ci + 29.1);
                    vec3 own = pick < 0.72 ? arkWash : pick < 0.82 ? arkWhite : pick < 0.91 ? arkPurple : arkYellow;
                    // A flower: its petals, a darker eye.
                    float petals = 1.0 - smoothstep(0.17, 0.27, r);
                    own = mix(own * 0.45, own, smoothstep(0.03, 0.09, r));
                    ground = mix(ground, own * (0.9 + 0.2 * arkHash(ci + 41.0)), has * petals * arkSharp);
                    // A second, smaller kind between them.
                    vec2 q2 = p * 9.0 + 0.37;
                    vec2 c2 = floor(q2);
                    float r2 = length(fract(q2) - 0.5 - (vec2(arkHash(c2 + 1.3), arkHash(c2 + 5.9)) - 0.5) * 0.5);
                    float has2 = step(arkHash(c2 + 9.4), arkCarpet * 0.6);
                    ground = mix(ground, mix(arkWash, arkWhite, step(0.6, arkHash(c2 + 2.2))), has2 * (1.0 - smoothstep(0.14, 0.24, r2)) * arkSharp);
                }
            }
            if (arkBloom.g > 0.003) {
                // Nuts and seeds: on sand, the superbloom's seed heads drying gold; elsewhere the mast's litter of nuts.
                float arkSeeds = arkBloom.g * smoothstep(0.2, 0.6, arkFbm(p * 0.08 + 4.0) + 0.3 * arkBloom.g) * arkBloomLand;
                vec3 arkGold = arkSrgb(vec3(0.74, 0.6, 0.3));
                vec3 arkNut = mix(arkSrgb(vec3(0.56, 0.39, 0.16)), arkSrgb(vec3(0.72, 0.54, 0.25)), arkHash(floor(p * 3.0)));
                float arkSand = smoothstep(0.3, 0.7, sandW);
                ground = mix(ground, mix(ground * vec3(1.02, 0.92, 0.75), arkGold, 0.55), arkSeeds * arkSand * 0.7);
                // The fallen nuts: a dark leaf litter with them (the mast falls with the leaves), each nut 2-3 cm.
                float arkLitter = arkSeeds * (1.0 - arkSand);
                ground = mix(ground, ground * vec3(0.78, 0.66, 0.5), arkLitter * 0.5);
                if (arkSharp > 0.01 && arkLitter > 0.003) {
                    vec2 q = p * 9.0;
                    vec2 ci = floor(q);
                    vec2 off = (vec2(arkHash(ci + 4.4), arkHash(ci + 8.8)) - 0.5) * 0.6;
                    vec2 d = fract(q) - 0.5 - off;
                    // An acorn: a little longer than wide, its cap darker.
                    float r = length(d * vec2(1.0, 0.72));
                    float has = step(arkHash(ci + 12.1), arkLitter * 0.45);
                    vec3 nut = mix(arkNut * 0.6, arkNut, smoothstep(-0.12, 0.02, d.y));
                    ground = mix(ground, nut * (0.75 + 0.5 * arkHash(ci + 3.3)) * (1.0 + 0.35 * smoothstep(0.08, 0.0, length(d - vec2(-0.04, 0.05)))), has * (1.0 - smoothstep(0.1 + 0.05 * arkHash(ci + 8.1), 0.17 + 0.05 * arkHash(ci + 8.1), r)) * arkSharp);
                }
            }
            if (arkBloom.a > 0.003) {
                // Windfalls under a fruiting forest: figs, mangos, rambutans, in a darker, wetter litter.
                float arkFall = arkBloom.a * smoothstep(0.25, 0.6, arkPatch + 0.2 * arkBloom.a) * arkBloomLand;
                ground = mix(ground, ground * vec3(0.75, 0.62, 0.55), arkFall * 0.35);
                if (arkSharp > 0.01) {
                    vec2 q = p * 4.0 + 0.71;
                    vec2 ci = floor(q);
                    float r = length(fract(q) - 0.5 - (vec2(arkHash(ci + 6.6), arkHash(ci + 2.4)) - 0.5) * 0.5);
                    float has = step(arkHash(ci + 15.5), arkFall * 0.7);
                    float pick = arkHash(ci + 33.3);
                    vec3 fruit = pick < 0.4 ? arkSrgb(vec3(0.86, 0.36, 0.08)) : pick < 0.7 ? arkSrgb(vec3(0.62, 0.1, 0.12)) : pick < 0.88 ? arkSrgb(vec3(0.35, 0.12, 0.32)) : arkSrgb(vec3(0.86, 0.72, 0.2));
                    ground = mix(ground, fruit * (0.85 + 0.3 * smoothstep(0.12, 0.0, r)), has * (1.0 - smoothstep(0.14, 0.22, r)) * arkSharp);
                }
            }
        }
    }
`;

/**
 * The grass tufts' blooms (vertex, `USE_INSTANCING`, after the drought's and the fire's): in a superbloom a share of the
 * desert's tufts flower (each tuft its drift's colour or another), the rest turn a lush green; then the seed heads gold.
 * Needs `arkBloomAt` (BLOOM_PARS) and the tuft's root `droughtRoot`.
 */
export const BLOOM_GRASS_GLSL = `
    {
        vec4 bloomAt = arkBloomAt(droughtRoot);
        if (bloomAt.b > 0.003 || bloomAt.g > 0.003) {
            float bloomHash = fract(sin(dot(droughtRoot, vec2(27.17, 91.31))) * 15731.743);
            float bloomFlower = step(bloomHash, bloomAt.b * 0.75);
            // A flowering clump stands a little taller; the leaves of the rest grow out lush.
            transformed.y *= 1.0 + 0.25 * bloomAt.b;
            #ifdef USE_COLOR
            float bloomPick = fract(bloomHash * 7.13);
            vec3 bloomColour = bloomPick < 0.38 ? arkSrgb(vec3(0.97, 0.79, 0.12)) : bloomPick < 0.6 ? arkSrgb(vec3(0.98, 0.52, 0.08)) : bloomPick < 0.82 ? arkSrgb(vec3(0.66, 0.32, 0.76)) : arkSrgb(vec3(0.95, 0.93, 0.86));
            // Only the blades' tips flower (a tuft's blades stand 0.14-0.64 m): the base stays leaf.
            float bloomTop = smoothstep(0.08, 0.3, position.y);
            vColor.rgb = mix(vColor.rgb, vColor.rgb * vec3(0.78, 1.1, 0.6) + vec3(0.0, 0.006, 0.0), bloomAt.b * 0.6);
            vColor.rgb = mix(vColor.rgb, bloomColour, bloomFlower * bloomTop * smoothstep(0.0, 0.3, bloomAt.b));
            vColor.rgb = mix(vColor.rgb, vec3(dot(vColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.3, 1.1, 0.62), bloomAt.g * 0.6);
            #endif
        }
    }
`;

/** The trees' blooms, vertex: the tree's root and the point in the world, for the fragment (after `vArkLocal = position;`). */
export const BLOOM_TREE_VERTEX = `
    vArkBloomRoot = (modelMatrix * vec4(root, 1.0)).xyz;
    vArkBloomWorld = arkSeenFrom;`;

/**
 * The trees' blooms, fragment (after the bark and needle colouring in `asset-trees.ts`): blossom, nuts and fruit on the
 * leaves by the bloom map at the tree's root. Each a dot in the world's own space (cells a hand to a forearm across, a
 * jittered point in each: on a leaf they cut discs of different sizes), the same from every side; where a dot would be
 * under a few pixels, a tint of the crown by how many there are.
 */
export const BLOOM_TREE_FRAGMENT = `
{
    vec4 arkBl = arkBloomAt(vArkBloomRoot.xz);
    if ((arkBl.r > 0.003 || arkBl.g > 0.003 || arkBl.a > 0.003) && arkLeafyF > 0.01) {
        float arkTreeH = fract(sin(dot(vArkBloomRoot.xz, vec2(12.9898, 78.233))) * 43758.5453);
        float arkDist = length(vViewPosition);
        // Blossom (a general flowering: most crowns, each its own colour; some trees sit it out).
        if (arkBl.r > 0.003) {
            vec3 arkPetal = arkTreeH < 0.34 ? vec3(0.98, 0.97, 0.92) : arkTreeH < 0.56 ? vec3(0.99, 0.93, 0.68) : arkTreeH < 0.74 ? vec3(0.98, 0.74, 0.84) : arkTreeH < 0.86 ? vec3(0.9, 0.36, 0.42) : vec3(0.82, 0.66, 0.94);
            arkPetal = arkSrgb(arkPetal);
            float arkFlowers = step(arkTreeH, 0.9) * arkBl.r;
            vec3 q = vArkBloomWorld * 4.0;
            vec3 ci = floor(q);
            float h = fract(sin(dot(ci, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            vec3 off = vec3(fract(h * 13.1), fract(h * 71.7), fract(h * 37.3)) * 0.5 + 0.25;
            float dotB = (1.0 - smoothstep(0.2, 0.3, length(fract(q) - off))) * step(h, 0.75);
            float sharp = 1.0 - smoothstep(10.0, 40.0, arkDist);
            diffuseColor.rgb = mix(diffuseColor.rgb, arkPetal, arkFlowers * mix(0.3, dotB, sharp) * arkLeafyF);
        }
        // Nuts or cones (a mast year): small brown flecks through the crown, the crown a little warmer far off.
        if (arkBl.g > 0.003) {
            vec3 q = vArkBloomWorld * 7.0;
            vec3 ci = floor(q);
            float h = fract(sin(dot(ci, vec3(41.7, 289.1, 17.3))) * 43758.5453);
            vec3 off = vec3(fract(h * 19.1), fract(h * 53.7), fract(h * 29.3)) * 0.5 + 0.25;
            float dotN = (1.0 - smoothstep(0.16, 0.24, length(fract(q) - off))) * step(h, 0.45);
            vec3 arkNut = arkSrgb(mix(vec3(0.6, 0.42, 0.16), vec3(0.72, 0.55, 0.24), arkTreeH));
            float sharp = 1.0 - smoothstep(6.0, 25.0, arkDist);
            diffuseColor.rgb = mix(diffuseColor.rgb, arkNut, arkBl.g * mix(0.25, dotN, sharp) * arkLeafyF);
        }
        // Fruit (a fruiting forest): orange, red and purple clusters.
        if (arkBl.a > 0.003) {
            vec3 q = vArkBloomWorld * 3.0;
            vec3 ci = floor(q);
            float h = fract(sin(dot(ci, vec3(7.7, 157.3, 113.9))) * 43758.5453);
            vec3 off = vec3(fract(h * 23.1), fract(h * 61.7), fract(h * 31.3)) * 0.5 + 0.25;
            float dotF = (1.0 - smoothstep(0.17, 0.26, length(fract(q) - off))) * step(h, 0.5);
            vec3 arkFruit = arkSrgb(arkTreeH < 0.35 ? vec3(0.92, 0.45, 0.08) : arkTreeH < 0.65 ? vec3(0.75, 0.12, 0.12) : vec3(0.45, 0.14, 0.4));
            float sharp = 1.0 - smoothstep(10.0, 40.0, arkDist);
            diffuseColor.rgb = mix(diffuseColor.rgb, arkFruit, arkBl.a * step(arkTreeH, 0.85) * mix(0.12, dotF, sharp) * arkLeafyF);
        }
    }
}
`;

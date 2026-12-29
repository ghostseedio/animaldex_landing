/**
 * What the wildlife map of a guide is drawn from: short rows instead of objects, because every row is stored in the page
 * twice (once as data for the browser), and the arithmetic that keeps the pins readable.
 */

/** A place you can visit: name, kind of place, position, animals you may see there. */
export type MapPlacePin = [name: string, kind: string, lat: number, lng: number, animals: string];
/** A public AnimalDex capture: animal, rounded position, "Wild · Oct 2026", address of the post. */
export type MapCapturePin = [animal: string, lat: number, lng: number, detail: string, href: string];
/** An animal recorded in the area. The picture is only there when it is not the species' own (/img/species/<slug>.webp). */
export type MapSightingPin = [slug: string, name: string, lat: number, lng: number, picture?: string];

/** Fiji and the Bering Sea lie on both sides of the date line: the copy of a longitude that is nearest to the middle. */
export function besideLongitude(lng: number, middle: number): number {
    return lng - Math.round((lng - middle) / 360) * 360;
}

export type Spot = {x: number; y: number};

const SPREAD_ROUNDS = 80;

/**
 * Where the picture pins stand so that nobody's face is covered: each as near to its own spot as it can be, `size` from
 * the next picture and `clear` from the dots of the places, which do not move. All in pixels of the current zoom.
 */
export function spreadPins(spots: Spot[], size: number, dots: Spot[] = [], clear = size): Spot[] {
    // Two animals recorded in the same rounded place start in different directions, always the same ones.
    const pins = spots.map((spot, index) => ({x: spot.x + Math.cos(index * 2.4) * 0.5, y: spot.y + Math.sin(index * 2.4) * 0.5}));
    for (let round = 0; round < SPREAD_ROUNDS; round += 1) {
        let moved = false;
        pins.forEach((pin, index) => {
            for (let other = index + 1; other < pins.length; other += 1) {
                const [dx, dy] = [pins[other].x - pin.x, pins[other].y - pin.y];
                const distance = Math.hypot(dx, dy) || 0.01;
                if (distance >= size) continue;
                const push = (size - distance) / 2 / distance;
                pin.x -= dx * push;
                pin.y -= dy * push;
                pins[other].x += dx * push;
                pins[other].y += dy * push;
                moved = true;
            }
            for (const dot of dots) {
                const [dx, dy] = [pin.x - dot.x, pin.y - dot.y];
                const distance = Math.hypot(dx, dy) || 0.01;
                if (distance >= clear) continue;
                pin.x += dx * (clear / distance - 1);
                pin.y += dy * (clear / distance - 1);
                moved = true;
            }
        });
        if (!moved) break;
    }
    return pins.map((pin, index) => Math.hypot(pin.x - spots[index].x, pin.y - spots[index].y) < 1 ? spots[index] : pin);
}

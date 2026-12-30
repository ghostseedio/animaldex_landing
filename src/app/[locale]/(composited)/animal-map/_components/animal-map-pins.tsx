"use client";

import {forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState} from "react";
import "leaflet/dist/leaflet.css";
import type {CircleMarker, Map as LeafletMap, Tooltip} from "leaflet";
import {mapAnimals, type MapAnimal} from "@/app/[locale]/(composited)/animal-map/_components/animal-map-animals";
import {animalMapKind, boxAroundMost, mostInOneBox, pinRadius, type AnimalMapKind, type AnimalMapPlace, type MapPoint} from "@/lib/animal-map";
import {meantAt, roomAtZooms, worldSpot, type AnimalSpot} from "@/lib/animal-map-room";
import {MAP_DARK_TILE_CLASS, MAP_TILE_ATTRIBUTION, MAP_TILE_URL} from "@/lib/map-tiles";

/**
 * One colour for each kind of place. Checked to stay apart in every pair for people with red-green and blue-yellow
 * colour blindness, on the dark sea and land of the basemap (which is dark in both themes, like every map here). The
 * countries are pale rings, so that the places inside them show through.
 */
export const PIN_COLOR: Record<AnimalMapKind, string> = {
    country: "#f8fafc",
    region: "#fbbf24",
    island: "#38bdf8",
    city: "#a855f7",
    park: "#16a34a"
};

const EDGE = "#07100b";
/** A finger on a heap of dots comes closer first, until the map is this close. */
const CLOSE = 6;
/** On a map with animals the dots are smaller: the animals come first. The one under an animal is no bigger than this. */
const BESIDE_ANIMALS = 0.8;
const UNDER_AN_ANIMAL = 4;
/** The middle of the first view: from here both polar regions are in it. */
const WORLD: [number, number] = [14.5, 8];
/** What stays free around the places when the map moves to them, in pixels: above them there is an animal's height. */
const FREE = {paddingTopLeft: [28, 56] as [number, number], paddingBottomRight: [28, 16] as [number, number]};
/** The same when a phone cannot show all of them at once. Then the sides need no more than a dot. */
const FREE_WHEN_FULL = {x: 16, y: 56};

export type AnimalMapPinsHandle = {
    /** Bring one place into view, close enough to tell it from its neighbours. */
    showPlace: (slug: string) => void;
    /** Fit these places into view; none means the whole world. `most`: a few far-off ones may stay outside if that brings the map closer. */
    showPlaces: (slugs: string[], most?: boolean) => void;
};

type AnimalMapPinsProps = {
    places: AnimalMapPlace[];
    /** The places the filters leave. */
    shown: ReadonlySet<string>;
    /** With an animal chosen: the places it lives in; the others fade. */
    lit: ReadonlySet<string> | null;
    selected: string | null;
    /** What a pin's size stands for. */
    sizeOf: (place: AnimalMapPlace) => number;
    /** The animals that may stand on the map, in the order in which they get room. A place without one is a dot. */
    animals: readonly AnimalSpot[];
    /** What the label says; `animal`: the one that is pointed at, or stands on the dot now. */
    describe: (place: AnimalMapPlace, animal: string | null) => {name: string; detail: string};
    onPick: (slug: string) => void;
    /** The places in view after every move, for the list beside the map. */
    onView: (slugs: string[]) => void;
    label: string;
    helpId: string;
    zoomInLabel: string;
    zoomOutLabel: string;
};

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The places themselves. Every one has its dot, all on one canvas, so 640 of them cost the browser one element; and an animal
 * stands on as many of them as there is room for.
 */
const AnimalMapPins = forwardRef<AnimalMapPinsHandle, AnimalMapPinsProps>(function AnimalMapPins(props, handle) {
    const {places, shown, lit, selected, sizeOf, animals, label, helpId, zoomInLabel, zoomOutLabel} = props;
    const container = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<LeafletMap | null>(null);
    const markers = useRef<Map<string, CircleMarker>>(new Map());
    const standing = useRef<ReturnType<typeof mapAnimals> | null>(null);
    const latest = useRef(props);
    latest.current = props;
    const [ready, setReady] = useState(false);

    const bySlug = useMemo(() => new Map(places.map((place) => [place.slug, place])), [places]);
    const most = useMemo(() => Math.max(1, ...places.map(sizeOf)), [places, sizeOf]);
    const mostRef = useRef(most);
    mostRef.current = most;

    /** The animals that have room at the map's zoom, by their ids. */
    const withRoom = useMemo(() => {
        const spots = animals.map((spot) => worldSpot(spot));
        let smallest = -1;
        let atZoom: ReturnType<typeof roomAtZooms> | null = null;
        return (map: LeafletMap) => {
            if (!atZoom || map.getMinZoom() !== smallest) {
                smallest = map.getMinZoom();
                atZoom = roomAtZooms(spots, smallest, map.getMaxZoom(), (zoom) => map.options.crs?.scale(zoom) ?? 0);
            }
            return atZoom(map.getZoom());
        };
    }, [animals]);

    // The map, once. Everything that can change afterwards is read from `latest`.
    useEffect(() => {
        let gone = false;
        let cleanUp: (() => void) | null = null;

        (async () => {
            const leaflet = await import("leaflet");
            const element = container.current;
            if (gone || !element) return;

            // The first view is one world from side to side. The tiles are drawn a little smaller or bigger than their 256
            // pixels to make that fit: a zoom between two steps would do it too, but leaves thin lines between them. On a
            // phone the world is wider than the box, or all its pins would lie on one heap.
            const width = element.clientWidth;
            const worldZoom = Math.max(1, Math.ceil(Math.log2(width / 340)));
            const tileSize = width < 512 ? 256 : Math.ceil(width / 2 ** worldZoom);
            const map = leaflet.map(element, {
                crs: leaflet.extend({}, leaflet.CRS.EPSG3857, {
                    scale: (zoom: number) => tileSize * 2 ** zoom,
                    zoom: (scale: number) => Math.log2(scale / tileSize)
                }),
                zoomControl: false,
                scrollWheelZoom: false,
                minZoom: worldZoom,
                maxZoom: 12,
                maxBounds: [[-84, -180], [85, 180]],
                maxBoundsViscosity: 1,
                center: WORLD,
                zoom: worldZoom
            });
            const buttons = leaflet.control.zoom({zoomInTitle: latest.current.zoomInLabel, zoomOutTitle: latest.current.zoomOutLabel}).addTo(map);
            // One world only: without `bounds` the tiles east of the date line are asked for too, and there are none.
            leaflet.tileLayer(MAP_TILE_URL, {
                tileSize,
                maxZoom: 12,
                noWrap: true,
                bounds: [[-85.06, -180], [85.06, 180]],
                attribution: MAP_TILE_ATTRIBUTION
            }).addTo(map);

            const renderer = leaflet.canvas({padding: 0.4});
            // Countries first and big before small, so that a small pin always lies on top.
            const order = [...latest.current.places].sort((a, b) =>
                Number(b.type === "country") - Number(a.type === "country") || b.animals - a.animals);
            for (const place of order) {
                markers.current.set(place.slug, leaflet.circleMarker([place.lat, place.lng], {renderer, interactive: false, radius: 4}).addTo(map));
            }

            const onTheMap = mapAnimals(leaflet, map);

            /** The dots that can be chosen now, and where they are. On a canvas they have no elements of their own to click. */
            const dotsNow = (): (MapPoint & {place: string})[] => {
                const {shown: now, lit: litNow, places: all} = latest.current;
                return all.filter(({slug}) => now.has(slug) && (!litNow || litNow.has(slug))).map((place) => {
                    const {x, y} = map.latLngToContainerPoint([place.lat, place.lng]);
                    return {place: place.slug, x, y, radius: markers.current.get(place.slug)?.getRadius() ?? 4};
                });
            };

            /** The map flies, or somebody took hold of it on the way. */
            const betweenZooms = () => !Number.isInteger(map.getZoom());
            /**
             * A flight that was stopped on its way leaves the dots beside their places and most animals out, so the map goes on
             * to the nearest zoom. If the zoom still changes with the next frames, nobody stopped it, and it arrives by itself.
             */
            const settle = () => {
                const zoom = map.getZoom();
                if (!betweenZooms()) return;
                window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
                    if (map.getZoom() === zoom) map.setView(map.getCenter(), Math.round(zoom), {animate: false});
                }));
            };

            const tip: Tooltip = leaflet.tooltip({direction: "top", opacity: 1, className: "animal-map-tip"});
            let tipFor: string | null = null;
            const hideTip = () => {
                if (tipFor) map.closeTooltip(tip);
                tipFor = null;
                element.style.cursor = "";
            };
            /**
             * The label stands above its animal or dot: below it where the map ends first, and further in where it would stick
             * out at a side or lie under the zoom buttons.
             */
            const showTip = (spot: {lat: number; lng: number}, text: HTMLElement, height: number, radius: number) => {
                const put = (direction: "top" | "bottom", aside: number) => {
                    tip.options.direction = direction;
                    tip.options.offset = leaflet.point(aside, direction === "top" ? -height : radius);
                    tip.update();
                    return tip.getElement()?.getBoundingClientRect() ?? new DOMRect();
                };
                map.openTooltip(tip.setLatLng([spot.lat, spot.lng]).setContent(text));
                const box = element.getBoundingClientRect();
                const zoom = buttons.getContainer()?.getBoundingClientRect() ?? new DOMRect();
                const above = put("top", 0);
                const side = above.top < box.top ? "bottom" : "top";
                const label = side === "top" ? above : put(side, 0);
                const left = label.top < zoom.bottom && label.bottom > zoom.top ? zoom.right : box.left;
                const aside = Math.max(0, left + 4 - label.left) - Math.max(0, label.right + 4 - box.right);
                if (aside) put(side, aside);
            };
            map.on("click", (event) => {
                // On its way the map shows no place yet, and it is there in a moment.
                if (betweenZooms()) return;
                const {pointerType} = event.originalEvent as unknown as {pointerType?: string};
                const finger = pointerType ? pointerType !== "mouse" : window.matchMedia("(pointer: coarse)").matches;
                const {x, y} = event.containerPoint;
                const zoom = map.getZoom();
                const {place, closer} = meantAt({x, y, finger, canComeCloser: zoom < CLOSE}, onTheMap.now(), dotsNow());
                if (closer) map.flyTo(event.latlng, zoom + 2, calm() ? {animate: false} : {duration: 0.5});
                if (!place) return;
                hideTip();
                latest.current.onPick(place);
            });
            map.on("mousemove", (event) => {
                if (betweenZooms() || (event.originalEvent.target as Element).closest(".leaflet-control")) return hideTip();
                const {x, y} = event.containerPoint;
                const meant = meantAt({x, y, finger: false, canComeCloser: false}, onTheMap.now(), dotsNow());
                const place = latest.current.places.find(({slug}) => slug === meant.place);
                if (!place) return hideTip();
                // The animal on the dot of a place has the place's slug for an id.
                const at = meant.animal ?? place.slug;
                if (tipFor === at) return;
                const animal = onTheMap.of(at);
                const {name, detail} = latest.current.describe(place, animal?.animal ?? null);
                const text = document.createElement("span");
                const strong = document.createElement("strong");
                strong.textContent = name;
                text.append(strong, document.createElement("br"), detail);
                const radius = markers.current.get(at)?.getRadius() ?? 4;
                showTip(animal ?? place, text, animal?.height ?? radius, radius);
                tipFor = at;
                element.style.cursor = "pointer";
            });
            map.on("movestart", hideTip);
            // Not Leaflet's own mouseout: that one stays out when the pointer leaves the map from a dot.
            element.addEventListener("mouseleave", hideTip);
            // Two fingers stop a flight too, and if they do not move the map, no moveend follows.
            element.addEventListener("touchend", settle);
            element.addEventListener("touchcancel", settle);

            // A very big place is in view with any of its animals.
            const tellView = () => {
                const bounds = map.getBounds();
                const inView = ({more = [], ...place}: AnimalMapPlace) => [place, ...more].some(({lat, lng}) => bounds.contains([lat, lng]));
                latest.current.onView(latest.current.places.filter(inView).map((place) => place.slug));
            };
            map.on("moveend", tellView);
            map.on("moveend", settle);

            // A phone turned on its side, a window made wider: the middle of the map stays the middle, and whoever saw the
            // whole world still does.
            const watcher = new ResizeObserver(() => {
                // Not "or below": a flight starts with a dip under the smallest zoom, and this would end it.
                const wholeWorld = map.getZoom() === map.getMinZoom();
                const smallest = Math.max(1, Math.round(Math.log2(element.clientWidth / tileSize)));
                map.invalidateSize();
                map.setMinZoom(smallest);
                if (wholeWorld && map.getZoom() !== smallest) map.setView(WORLD, smallest, {animate: false});
            });
            watcher.observe(element);

            mapRef.current = map;
            standing.current = onTheMap;
            const pins = markers.current;
            cleanUp = () => {
                watcher.disconnect();
                element.removeEventListener("mouseleave", hideTip);
                element.removeEventListener("touchend", settle);
                element.removeEventListener("touchcancel", settle);
                onTheMap.leave();
                map.off();
                // Leaflet ends a zoom with a timer of a quarter of a second, and that needs the map to be there still.
                window.setTimeout(() => map.remove(), 400);
                mapRef.current = null;
                standing.current = null;
                pins.clear();
            };
            tellView();
            setReady(true);
        })();

        return () => {
            gone = true;
            cleanUp?.();
        };
        // The places never change while a map is open: a new data file mounts a new map (see the key in animal-world-map).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // How every pin looks now.
    useEffect(() => {
        const map = mapRef.current;
        if (!ready || !map) return;

        const paint = () => {
            const zoom = map.getZoom();
            const edge = zoom < 4 ? 0.75 : 1.25;
            const room = withRoom(map);
            const now = animals.flatMap((spot): MapAnimal[] => {
                const chosen = spot.place === selected;
                return (chosen && !spot.more) || room.has(spot.id) ? [{...spot, chosen}] : [];
            });
            const under = new Set(now.map(({id}) => id));
            standing.current?.show(now);
            for (const place of latest.current.places) {
                const marker = markers.current.get(place.slug);
                if (!marker) continue;
                const chosen = place.slug === selected;
                const visible = shown.has(place.slug) || chosen;
                const faded = Boolean(lit && !lit.has(place.slug));
                const size = sizeOf(place);
                const ring = place.type === "country";
                const color = PIN_COLOR[animalMapKind(place.type)];
                const radius = pinRadius(size, mostRef.current, zoom) * (faded ? 0.6 : 1) * (animals.length > 0 ? BESIDE_ANIMALS : 1);
                marker.setRadius(under.has(place.slug) ? Math.min(radius, UNDER_AN_ANIMAL) + (chosen ? 1 : 0) : radius + (chosen ? 3 : 0));
                marker.setStyle({
                    color: chosen ? "#ffffff" : ring ? color : EDGE,
                    weight: chosen ? 3 : ring ? edge + 0.5 : edge,
                    opacity: !visible ? 0 : faded && !chosen ? 0.25 : 0.95,
                    fillColor: color,
                    fillOpacity: !visible ? 0 : chosen ? 1 : faded ? 0.18 : ring ? 0.2 : 0.92
                });
            }
        };
        paint();
        if (lit) Array.from(lit).forEach((slug) => markers.current.get(slug)?.bringToFront());
        if (selected) markers.current.get(selected)?.bringToFront();
        map.on("zoomend", paint);
        return () => {
            map.off("zoomend", paint);
        };
    }, [animals, lit, ready, selected, shown, sizeOf, withRoom]);

    useImperativeHandle(handle, () => ({
        showPlace(slug) {
            const map = mapRef.current;
            const place = bySlug.get(slug);
            if (!map || !place) return;
            const close = place.type === "country" ? 4 : place.type === "city" || place.type === "zoo" ? 7 : 6;
            const zoom = Math.max(Math.round(map.getZoom()), close);
            if (calm()) map.setView([place.lat, place.lng], zoom, {animate: false});
            else map.flyTo([place.lat, place.lng], zoom, {duration: 0.8});
        },
        showPlaces(slugs, most) {
            const map = mapRef.current;
            if (!map) return;
            const options = calm() ? {animate: false} : {duration: 0.8};
            const smallest = map.getMinZoom();
            const spots = slugs.flatMap((slug) => {
                const place = bySlug.get(slug);
                if (!place) return [];
                const point: [number, number] = [place.lat, place.lng];
                const {x, y} = map.project(point, smallest);
                return [{x, y, point}];
            });
            if (spots.length === 0) {
                map.flyTo(WORLD, smallest, options);
                return;
            }
            const {x: width, y: height} = map.getSize();
            const allFit = mostInOneBox(spots, width, height).length === spots.length;
            const points = (allFit ? spots : mostInOneBox(spots, width - FREE_WHEN_FULL.x, height - FREE_WHEN_FULL.y)).map(({point}) => point);
            const box = boxAroundMost(points);
            const [left, top] = FREE.paddingTopLeft;
            const [right, bottom] = FREE.paddingBottomRight;
            const free = Object.assign(map.getSize(), {x: left + right, y: top + bottom});
            const closer = most && map.getBoundsZoom(box, false, free) > map.getBoundsZoom(points, false, free);
            map.flyToBounds(closer ? box : points, {...options, ...FREE, maxZoom: 6});
        }
    }), [bySlug]);

    // The box has the colour of the sea, so nobody sees where the tiles end. The hand cursor is off: the site's own cursor draws a wide
    // "PULL" disc over anything that can be dragged, and here that would cover the pins under it.
    return (
        <div className={`relative isolate h-full w-full overflow-hidden rounded-control bg-[#2a434a] ${MAP_DARK_TILE_CLASS} [&_.leaflet-container]:bg-transparent [&_.leaflet-grab]:cursor-default [&_.animal-map-tip]:rounded-none [&_.animal-map-tip]:border-0 [&_.animal-map-tip]:bg-[#07100b] [&_.animal-map-tip]:text-xs [&_.animal-map-tip]:leading-5 [&_.animal-map-tip]:text-[#ffffff] [&_.animal-map-tip:before]:hidden`}>
            <div ref={container} role="region" aria-label={label} aria-describedby={helpId} className="h-full w-full" />
        </div>
    );
});

export default AnimalMapPins;

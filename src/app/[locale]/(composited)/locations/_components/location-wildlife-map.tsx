"use client";

import {useEffect, useRef} from "react";
import "leaflet/dist/leaflet.css";
import type {Map as LeafletMap} from "leaflet";
import {escapeHtml} from "@/lib/location-animal-list";
import {besideLongitude, spreadPins, type MapCapturePin, type MapPlacePin, type MapSightingPin} from "@/lib/location-map-pins";
import {MAP_DARK_TILE_CLASS, MAP_TILE_ATTRIBUTION, MAP_TILE_MAX_ZOOM, MAP_TILE_URL} from "@/lib/map-tiles";
import {speciesImagePath} from "@/lib/species-image-path";

type LocationWildlifeMapProps = {
    center: {lat: number; lng: number};
    zoom: number;
    /** Places you can visit. */
    places: MapPlacePin[];
    /** Animals recorded in the area, one picture pin each. */
    sightings: MapSightingPin[];
    /** Public AnimalDex captures, drawn as smaller pins under the others. */
    captures: MapCapturePin[];
    labels: {
        legend: string;
        places: string;
        sightings: string;
        captures: string;
        recordedNear: string;
        openAnimal: string;
        openCapture: string;
    };
};

const CAPTURE_COLOR = "#f472b6";
const SIGHTING_COLOR = "#a7f432";
const PLACE_COLOR = "#21C05E";
const SIGHTING_SIZE = 34;
const PLACE_SIZE = 18;
/** What a finger needs at least: the dots are smaller and stand in the middle of it. */
const TOUCH_SIZE = 24;

const KIND_COLOR: Record<string, string> = {
    zoo: "#38bdf8",
    aquarium: "#22d3ee",
    safari_park: "#f59e0b",
    wildlife_park: "#f59e0b",
    animal_sanctuary: "#a78bfa",
    wetland: "#2dd4bf",
    birding_site: "#fbbf24"
};
const placeColor = (kind: string) => KIND_COLOR[kind] ?? PLACE_COLOR;

const dot = (color: string, size: number, ring: number) =>
    `<span style="display:grid;place-items:center;width:${TOUCH_SIZE}px;height:${TOUCH_SIZE}px"><span style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};box-shadow:0 0 0 ${ring}px rgba(4,20,10,.75)"></span></span>`;

const popup = (title: string, detail: string, link?: {href: string; label: string}) => `
    <div style="min-width:170px">
        <strong style="display:block;font-size:14px;margin-bottom:2px">${escapeHtml(title)}</strong>
        ${detail ? `<span style="display:block;font-size:13px;line-height:1.5">${escapeHtml(detail)}</span>` : ""}
        ${link ? `<a href="${escapeHtml(link.href)}" style="display:inline-block;margin-top:6px;font-size:13px;font-weight:700">${escapeHtml(link.label)}</a>` : ""}
    </div>`;

export default function LocationWildlifeMap({center, zoom, places, sightings, captures, labels}: LocationWildlifeMapProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const latest = useRef({center, zoom, places, sightings, captures, labels});

    // Everything on the map is fixed when the page is built, so it is drawn once: when the reader comes near it. Most
    // people never scroll this far, and they need neither the map library nor its tiles.
    useEffect(() => {
        const element = containerRef.current;
        if (!element) return;
        let gone = false;
        let map: LeafletMap | null = null;

        const draw = async () => {
            const leaflet = await import("leaflet");
            if (gone) return;
            const {center: middle, labels: words, ...pins} = latest.current;
            map = leaflet.map(element, {zoomControl: true, scrollWheelZoom: false});
            leaflet.tileLayer(MAP_TILE_URL, {maxZoom: MAP_TILE_MAX_ZOOM, attribution: MAP_TILE_ATTRIBUTION}).addTo(map);
            const at = (lat: number, lng: number): [number, number] => [lat, besideLongitude(lng, middle.lng)];
            const dotIcon = (html: string) => leaflet.divIcon({className: "", html, iconSize: [TOUCH_SIZE, TOUCH_SIZE], iconAnchor: [TOUCH_SIZE / 2, TOUCH_SIZE / 2]});

            for (const [animal, lat, lng, detail, href] of pins.captures) {
                leaflet.marker(at(lat, lng), {icon: dotIcon(dot(CAPTURE_COLOR, 11, 2)), title: animal, zIndexOffset: -1000}).addTo(map).bindPopup(popup(animal, detail, {href, label: words.openCapture}));
            }

            for (const [name, kind, lat, lng, animals] of pins.places) {
                leaflet.marker(at(lat, lng), {icon: dotIcon(dot(placeColor(kind), PLACE_SIZE, 3)), title: name}).addTo(map).bindPopup(popup(name, animals));
            }

            const half = SIGHTING_SIZE / 2;
            const pictures = pins.sightings.map(([slug, name, lat, lng, picture]) => {
                const icon = leaflet.divIcon({
                    className: "",
                    html: `<img src="${escapeHtml(picture ?? speciesImagePath(slug))}" alt="" width="${SIGHTING_SIZE}" height="${SIGHTING_SIZE}" style="display:block;width:${SIGHTING_SIZE}px;height:${SIGHTING_SIZE}px;border-radius:9999px;object-fit:cover;background:#0d1a12;box-shadow:0 0 0 2px ${SIGHTING_COLOR},0 0 0 4px rgba(4,20,10,.75)">`,
                    iconSize: [SIGHTING_SIZE, SIGHTING_SIZE],
                    iconAnchor: [half, half],
                    popupAnchor: [0, -half]
                });
                const spot = at(lat, lng);
                return {
                    spot,
                    // From a picture that had to step aside back to where the animal was recorded.
                    lead: leaflet.polyline([spot, spot], {color: SIGHTING_COLOR, weight: 1.5, opacity: 0.8, interactive: false}).addTo(map as LeafletMap),
                    marker: leaflet.marker(spot, {icon, title: name, riseOnHover: true, zIndexOffset: 1000}).addTo(map as LeafletMap)
                        .bindPopup(popup(name, words.recordedNear, {href: `/animals/${slug}`, label: words.openAnimal}))
                };
            });
            const arrange = () => {
                if (!map) return;
                const drawn = map;
                const pixels = (spot: [number, number]) => drawn.latLngToLayerPoint(spot);
                const places = pins.places.map(([, , lat, lng]) => pixels(at(lat, lng)));
                spreadPins(pictures.map(({spot}) => pixels(spot)), SIGHTING_SIZE + 6, places, half + PLACE_SIZE / 2 + 7).forEach(({x, y}, index) => {
                    const stands = drawn.layerPointToLatLng([x, y]);
                    pictures[index].marker.setLatLng(stands);
                    pictures[index].lead.setLatLngs([pictures[index].spot, stands]);
                });
            };
            map.on("zoomend", arrange);

            const framed = [...pins.places.map(([, , lat, lng]) => at(lat, lng)), ...pins.sightings.map(([, , lat, lng]) => at(lat, lng))];
            const frame = framed.length ? framed : pins.captures.map(([, lat, lng]) => at(lat, lng));
            if (frame.length > 1) map.fitBounds(leaflet.latLngBounds(frame), {padding: [44, 44], maxZoom: 12});
            else if (pins.places.length === 1) map.setView(frame[0], Math.max(pins.zoom, 10));
            else map.setView([middle.lat, middle.lng], pins.zoom);
            arrange();
        };

        const watcher = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            watcher?.disconnect();
            void draw();
        }, {rootMargin: "600px 0px"});
        if (watcher) watcher.observe(element);
        else void draw();

        return () => {
            gone = true;
            watcher?.disconnect();
            map?.remove();
        };
    }, []);

    const placeColors = Array.from(new Set(places.map(([, kind]) => placeColor(kind))));
    const legend: [label: string, colors: string[], ring: boolean][] = [];
    if (sightings.length) legend.push([labels.sightings, [SIGHTING_COLOR], true]);
    if (places.length) legend.push([labels.places, placeColors, false]);
    if (captures.length) legend.push([labels.captures, [CAPTURE_COLOR], false]);

    return (
        <div>
            <div className={`isolate h-[24rem] w-full overflow-hidden rounded-control bg-white/[0.06] md:h-[30rem] ${MAP_DARK_TILE_CLASS}`}>
                <div ref={containerRef} className="h-full w-full" />
            </div>
            {legend.length ? (
                <ul aria-label={labels.legend} className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[0.9375rem] text-ink-200 [&>li]:flex [&>li]:items-center [&>li]:gap-2 [&_i]:h-3 [&_i]:w-3 [&_i]:shrink-0 [&_i]:rounded-full">
                    {legend.map(([label, colors, ring]) => (
                        <li key={label}>
                            <span aria-hidden="true" className="flex gap-1">
                                {colors.map((color) => <i key={color} style={ring ? {boxShadow: `inset 0 0 0 3px ${color}`} : {background: color}} />)}
                            </span>
                            {label}
                        </li>
                    ))}
                </ul>
            ) : null}
        </div>
    );
}

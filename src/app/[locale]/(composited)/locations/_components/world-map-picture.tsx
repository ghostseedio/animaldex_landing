import {NATIVE_RANGE_WORLD_BASE_ASSET} from "@/data/native-range";

type Position = {lat: number; lng: number};

/** The size of the drawn world, and its units to a radian: Natural Earth, as scripts/generateNativeRangeWebAssets.mjs draws it. */
const WIDTH = 900;
const HEIGHT = 540;
const SCALE = 155.74;

function dot({lat, lng}: Position): string {
    const y = lat * Math.PI / 180;
    const y2 = y * y;
    const y4 = y2 * y2;
    const right = lng * Math.PI / 180 * (0.8707 - 0.131979 * y2 + y4 * (-0.013791 + y4 * (0.003971 * y2 - 0.001529 * y4)));
    const up = y * (1.007226 + y2 * (0.015085 + y4 * (-0.044475 + 0.028874 * y2 - 0.005916 * y4)));
    return `M${Math.round(WIDTH / 2 + SCALE * right)} ${Math.round(HEIGHT / 2 - SCALE * up)}h.1`;
}

/** The world with a dot for every place: a picture, no script. Its poles are cut off. */
export default function WorldMapPicture({places}: {places: Position[]}) {
    return (
        <span aria-hidden="true" className="relative block aspect-[2/1] w-full overflow-hidden rounded-control bg-white/[0.06]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={NATIVE_RANGE_WORLD_BASE_ASSET} alt="" width={WIDTH} height={HEIGHT} loading="lazy" className="h-full w-full object-cover opacity-20 invert light:invert-0" />
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full text-primary-400">
                <path d={Array.from(new Set(places.map(dot))).join("")} stroke="currentColor" strokeWidth={5} strokeLinecap="round" />
            </svg>
        </span>
    );
}

import type {WildlifePlace} from "@/data/location-places";
import PlaceCard, {type PlaceCardLabels} from "./place-card";

/** The places of one guide, seven at the most: all of them at once, two beside each other on a wide screen. */
export default function PlacesList({places, labels}: {places: WildlifePlace[]; labels: PlaceCardLabels}) {
    return (
        <div className="mt-6 grid gap-x-12 gap-y-8 md:grid-cols-2">
            {places.map((place) => <PlaceCard key={`${place.name}-${place.locationName}`} place={place} labels={labels} />)}
        </div>
    );
}

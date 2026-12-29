import {Metadata} from "next";
import {buildLocationPlacesMetadata, LocationPlacesRouteProps, locationPlacesParams, renderLocationPlacesPage} from "../_components/location-places-route";

export const revalidate = 86400;
export const dynamicParams = false;

export function generateStaticParams() {
    return locationPlacesParams("wildlife-reserves");
}

export function generateMetadata(props: LocationPlacesRouteProps): Promise<Metadata> {
    return buildLocationPlacesMetadata(props, "wildlife-reserves");
}

export default function LocationWildlifeReservesPage(props: LocationPlacesRouteProps) {
    return renderLocationPlacesPage(props, "wildlife-reserves");
}

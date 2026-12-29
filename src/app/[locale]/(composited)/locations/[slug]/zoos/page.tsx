import {Metadata} from "next";
import {buildLocationPlacesMetadata, LocationPlacesRouteProps, locationPlacesParams, renderLocationPlacesPage} from "../_components/location-places-route";

export const revalidate = 86400;
export const dynamicParams = false;

export function generateStaticParams() {
    return locationPlacesParams("zoos");
}

export function generateMetadata(props: LocationPlacesRouteProps): Promise<Metadata> {
    return buildLocationPlacesMetadata(props, "zoos");
}

export default function LocationZoosPage(props: LocationPlacesRouteProps) {
    return renderLocationPlacesPage(props, "zoos");
}

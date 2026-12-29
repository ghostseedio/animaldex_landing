"use client";

import {animalItemListSchema, schemaScript} from "@/lib/location-structured-data";

type LocationAnimalsSchemaProps = Parameters<typeof animalItemListSchema>[0];

/**
 * The guide's ItemList for search engines, written from the packed names: 1 KB of page data instead of 8. A client
 * component only for that; see location-recorded-animals.tsx.
 */
export default function LocationAnimalsSchema(props: LocationAnimalsSchemaProps) {
    return <script type="application/ld+json" dangerouslySetInnerHTML={{__html: schemaScript(animalItemListSchema(props))}} />;
}

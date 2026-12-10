import {abilitiesOf} from "@/ark-control/species";
const a: any = abilitiesOf("common-buzzard"); console.log(JSON.stringify({hover: a.hover, fly: a.fly, flyCruise: a.flyCruise, minAir: a.minAir, stall: a.stall, altitude: a.altitude, flightCeiling: a.flightCeiling}));

import {setSeaLevelSource} from "@/ark-control/sea-level";
setSeaLevelSource(() => Number(process.env.ZZ_SEA ?? 0.3));

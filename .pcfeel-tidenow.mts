import {ARK_SEA, seaLevelAt} from "@/lib/ark-clock";
console.log(seaLevelAt(Date.now(), ARK_SEA).toFixed(3), seaLevelAt(Date.now() - 3600e3, ARK_SEA).toFixed(3));

import {seaLevelAt} from "@/lib/ark-clock";
const t = new Date(2026, 11, 5, 7, 11).getTime();
for (let h = -2; h <= 10; h++) console.log(new Date(t + h * 3600e3).toString().slice(0, 21), seaLevelAt(t + h * 3600e3, {mean: 0, springRange: 0.7}).toFixed(3));

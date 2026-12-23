/** Clips whose feet are not on the ground (or that place the body themselves): no planting. */
export const CLIP_NO_PLANT: ReadonlySet<string> = new Set([
    "leap", "takeoff", "land", "flap", "glide", "soar", "bank_l", "bank_r", "hover", "enter_water", "exit_water", "dive", "plunge", "upend", "paddle", "swim", "surface",
    "slither", "climb", "hang", "perch", "burrow", "emerge", "bound", "drop", "rise", "sleep_hang", "sleep_float", "roll", "wallow", "lie", "lie_down", "get_up", "get_up_fast",
    "side_down", "side_up", "sleep_side", "sleep_curl", "bask", "dust_bathe", "sleep"
]);

# Grey heron "Patient Stalk": one plan per beat. E = episode A t0 (89c56b32, wade_spear, 10:26 UTC on the wild island).
import json
E = 1795515960.5
base = {"hours": 10, "island": "wild", "id": "89c56b32", "near": {"x": -24.31, "y": 1.07, "z": 77.6}, "headingAt": 0.4, "preroll": 2, "cast": []}
shots = [
 # name, world from (E+), film seconds, speed, camera
 ("s1-open",   -1.2, 6.5, 1.0, {"distance": 15.0, "distance1": 9.0, "polar0": 1.30, "polar1": 1.38, "azimuth0": 0.9, "azimuth1": 1.25, "ease": 0.15}),
 ("s2-wade",    0.4, 4.4, 1.0, {"lengths": 4.5, "polar0": 1.42, "polar1": 1.40, "azimuth0": 1.25, "azimuth1": 1.55, "ease": 0.2}),
 ("s3-miss",   34.7, 3.6, 0.6, {"lengths": 4.6, "lift": 0.1, "polar0": 1.44, "polar1": 1.44, "azimuth0": 0.75, "azimuth1": 0.8, "ease": 0.3}),
 ("s4-turn",   36.1, 3.2, 1.0, {"lengths": 4.0, "polar0": 1.40, "polar1": 1.40, "azimuth0": -1.3, "azimuth1": -1.1, "ease": 0.2}),
 ("s5-still",   4.4, 4.6, 1.0, {"lengths": 3.4, "lift": 0.12, "polar0": 1.46, "polar1": 1.46, "azimuth0": -1.05, "azimuth1": -0.95, "ease": 0.25}),
 ("s6-wait",    9.0, 4.0, 1.0, {"distance": 1.9, "distance1": 1.35, "lift": 0.42, "polar0": 1.50, "polar1": 1.50, "azimuth0": 0.3, "azimuth1": 0.35, "ease": 0.25}),
 ("s6c-fish",  9.0, 6.5, 1.0, {"distance": 1.5, "distance1": 1.05, "lift": 0.28, "polar0": 1.50, "polar1": 1.50, "azimuth0": 0.8, "azimuth1": 0.9, "ease": 0.25}),
 ("s7-strike", 15.5, 3.0, 0.4, {"lengths": 4.6, "lift": 0.1, "polar0": 1.48, "polar1": 1.48, "azimuth0": 0.7, "azimuth1": 0.7, "ease": 0.35}),
 ("s8-tall",   18.3, 7.5, 1.0, {"lengths": 5.5, "lift": 0.1, "polar0": 1.50, "polar1": 1.46, "azimuth0": -1.35, "azimuth1": -0.8, "ease": 0.2}),
]
for name, frm, secs, speed, cam in shots:
    p = dict(base, name=f"grey-heron-{name}", start=E + frm, seconds=secs, speed=speed, camera=dict({"follow": True}, **cam))
    json.dump(p, open(f"plans/heron/{p['name']}.json", "w"), indent=1)
    print(p["name"], "world", frm, "..", round(frm + secs * speed, 2))

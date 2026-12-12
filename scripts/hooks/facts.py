"""True species facts for hook claims (lane C34-HOOKS): the app's own reviewed species content, read-only.

species_facts(species_profile_id=None, name=None) -> {"id", "name", "facts": [str], "lesson": str}
Sources: species_field_guide (interesting_facts, signature_traits, diet, predators, sleep, lifespan) and
species_behavior_principles (biological_basis, the lesson). Cached per day in state/facts-cache.json.
"""
import json, os, re, sys, time, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "ark-autocontent"))
import common as C  # noqa: E402
from . import opener as O  # noqa: E402

CACHE = os.path.join(C.HOME, "state", "facts-cache.json")


def _rest(path):
    url = (O._env("SUPABASE_URL") or O._env("NEXT_PUBLIC_SUPABASE_URL")).rstrip("/")
    key = O._env("SUPABASE_SERVICE_ROLE_KEY")
    with O._req(f"{url}/rest/v1/{path}", headers={"apikey": key, "Authorization": f"Bearer {key}"}, timeout=60) as r:
        return json.loads(r.read())


def _arr(v):
    if isinstance(v, list):
        return [str(x) for x in v if x]
    if isinstance(v, str) and v.strip():
        return [v.strip()]
    return []


def species_facts(species_profile_id=None, name=None):
    k = species_profile_id or (name or "").lower()
    try:
        cache = json.load(open(CACHE))
    except (OSError, ValueError):
        cache = {}
    hit = cache.get(k)
    if hit and time.time() - hit.get("ts", 0) < 86400:
        return hit
    if not species_profile_id:
        q = urllib.parse.quote("*" + re.sub(r"[\s_-]+", "*", name.strip()) + "*")
        rows = _rest(f"species_profiles?select=id,display_name&display_name=ilike.{q}&canonical_species_profile_id=is.null&limit=1") or \
            _rest(f"species_profiles?select=id,display_name&display_name=ilike.{q}&limit=1")
        if not rows:
            return {"id": None, "name": name, "facts": [], "lesson": ""}
        species_profile_id = rows[0]["id"]
    sp = (_rest(f"species_profiles?select=display_name&id=eq.{species_profile_id}") or [{}])[0]
    bio = (_rest(f"species_field_guide?select=interesting_facts,signature_traits,diet_summary,predators_summary,sleep_pattern,lifespan_estimate,species_spotlight"
                 f"&species_profile_id=eq.{species_profile_id}") or [{}])[0]
    pr = (_rest(f"species_behavior_principles?select=principle_name,core_lesson,biological_basis&species_profile_id=eq.{species_profile_id}&principle_name=not.is.null&limit=1") or [{}])[0]
    facts = _arr(bio.get("interesting_facts")) + _arr(bio.get("signature_traits")) + _arr(bio.get("diet_summary")) + _arr(bio.get("predators_summary")) \
        + _arr(bio.get("sleep_pattern")) + _arr(bio.get("lifespan_estimate")) + _arr(pr.get("biological_basis"))
    out = {"id": species_profile_id, "name": sp.get("display_name") or name, "facts": [re.sub(r"\s+", " ", f)[:300] for f in facts][:14],
           "lesson": " — ".join(x for x in (pr.get("principle_name"), pr.get("core_lesson")) if x), "ts": time.time()}
    cache[k] = out
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    json.dump(cache, open(CACHE, "w"), indent=1)
    return out

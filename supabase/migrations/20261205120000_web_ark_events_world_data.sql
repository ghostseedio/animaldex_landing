-- PERF lane (Dec 2026, coordinator 70): which engines' world-data files the visitors need.
--
-- New event: ark_world_data, once a browser session from the Ark's prebuild (src/ark-scene/runtime/world-data.ts
-- reportArkWorldData). detail: primed | skipped_math | skipped_version | skipped_world | skipped_format | missing |
-- failed. math: the engine's math fingerprint (14 hex digits, the same for every browser of one engine build; not
-- personal). platform: the user agent's family only (android, ios, mac, windows, linux, other), set by the server.
-- Counts only: no visitor id is sent with it, no account, as before.
--
-- Additive: the event and detail checks are widened and two nullable columns added. Rows and writes of the older events
-- are unchanged; until this is applied only ark_world_data fails to write (the site carries on).
-- Rollback: supabase/rollbacks/20261205120000_web_ark_events_world_data.rollback.sql.

begin;

alter table public.web_ark_events drop constraint if exists web_ark_events_event_check;
alter table public.web_ark_events add constraint web_ark_events_event_check check (event in (
    'ark_open', 'ark_session_seconds', 'ark_animal_tap', 'ark_follow_animal', 'ark_replay_viewed',
    'step_offered', 'step_completed', 'ark_arrival_seen', 'ark_share',
    'ark_pro_offer_seen', 'ark_pro_offer_tap', 'ark_clip_saved', 'ark_photo_taken', 'ark_photo_shared',
    'ark_world_data'
));

alter table public.web_ark_events drop constraint if exists web_ark_events_detail_check;
alter table public.web_ark_events add constraint web_ark_events_detail_check check (detail in (
    'steer_limit', 'upkeep_export', 'pair_full', 'photo_filter', 'photo_watermark', 'shared', 'downloaded', 'server',
    'primed', 'skipped_math', 'skipped_version', 'skipped_world', 'skipped_format', 'missing', 'failed'
));

alter table public.web_ark_events
    add column if not exists math text check (math ~ '^[0-9a-f]{14}$'),
    add column if not exists platform text check (platform in ('android', 'ios', 'mac', 'windows', 'linux', 'other'));

comment on column public.web_ark_events.math is
    'PERF (landing migration 20261205120000): ark_world_data only, the engine''s math fingerprint (arkMathFingerprint).';
comment on column public.web_ark_events.platform is
    'PERF (landing migration 20261205120000): ark_world_data only, the user agent''s platform family.';

commit;

-- GROWTH lane (Dec 2026): counts for the in-Ark Pro offer, "Share this moment" and photo mode.
--
-- New events: ark_pro_offer_seen, ark_pro_offer_tap (detail: why the offer showed), ark_clip_saved,
-- ark_photo_taken, ark_photo_shared (detail: how it left the Ark). Counts only: no account, as before.
--
-- Additive: the event check is widened and one nullable column added. Rows and writes of the older events are
-- unchanged; until this is applied only the new events fail to write (the site carries on).
-- Rollback: supabase/rollbacks/20261204180000_web_ark_events_growth.rollback.sql.

begin;

alter table public.web_ark_events drop constraint if exists web_ark_events_event_check;
alter table public.web_ark_events add constraint web_ark_events_event_check check (event in (
    'ark_open', 'ark_session_seconds', 'ark_animal_tap', 'ark_follow_animal', 'ark_replay_viewed',
    'step_offered', 'step_completed', 'ark_arrival_seen', 'ark_share',
    'ark_pro_offer_seen', 'ark_pro_offer_tap', 'ark_clip_saved', 'ark_photo_taken', 'ark_photo_shared'
));

alter table public.web_ark_events
    add column if not exists detail text check (detail in (
        'steer_limit', 'upkeep_export', 'pair_full', 'photo_filter', 'photo_watermark', 'shared', 'downloaded', 'server'
    ));

comment on column public.web_ark_events.detail is
    'GROWTH (landing migration 20261204180000): why a Pro offer showed, or how a clip/photo left the Ark.';

commit;

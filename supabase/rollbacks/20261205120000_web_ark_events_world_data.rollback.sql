-- Rollback of 20261205120000_web_ark_events_world_data.sql: the world-data rows go, then the two columns and the
-- older event and detail checks.
begin;
delete from public.web_ark_events where event = 'ark_world_data';
alter table public.web_ark_events drop column if exists math;
alter table public.web_ark_events drop column if exists platform;
alter table public.web_ark_events drop constraint if exists web_ark_events_detail_check;
alter table public.web_ark_events add constraint web_ark_events_detail_check check (detail in (
    'steer_limit', 'upkeep_export', 'pair_full', 'photo_filter', 'photo_watermark', 'shared', 'downloaded', 'server'
));
alter table public.web_ark_events drop constraint if exists web_ark_events_event_check;
alter table public.web_ark_events add constraint web_ark_events_event_check check (event in (
    'ark_open', 'ark_session_seconds', 'ark_animal_tap', 'ark_follow_animal', 'ark_replay_viewed',
    'step_offered', 'step_completed', 'ark_arrival_seen', 'ark_share',
    'ark_pro_offer_seen', 'ark_pro_offer_tap', 'ark_clip_saved', 'ark_photo_taken', 'ark_photo_shared'
));
commit;

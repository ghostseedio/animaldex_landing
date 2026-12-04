-- Rollback of 20261204180000_web_ark_events_growth.sql: the GROWTH rows go, then the column and the old event check.
begin;
delete from public.web_ark_events where event in ('ark_pro_offer_seen', 'ark_pro_offer_tap', 'ark_clip_saved', 'ark_photo_taken', 'ark_photo_shared');
alter table public.web_ark_events drop column if exists detail;
alter table public.web_ark_events drop constraint if exists web_ark_events_event_check;
alter table public.web_ark_events add constraint web_ark_events_event_check check (event in (
    'ark_open', 'ark_session_seconds', 'ark_animal_tap', 'ark_follow_animal', 'ark_replay_viewed',
    'step_offered', 'step_completed', 'ark_arrival_seen', 'ark_share'
));
commit;

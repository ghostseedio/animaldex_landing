-- Weekly list report, our own numbers: store taps and Android sign-ups per list (SEO plan, Dec 2026). Counts only, no ids.
-- A tap is a person (hashed browser id) per list and store, from web_funnel_events: its path ends #app_store or
-- #google_play. No account is kept there, so a tester's own tap on the live site cannot be told apart.
-- The week is Monday 00:00 to Monday 00:00, Asia/Jakarta; {{from}} and {{to}} are filled in by list-report.ts.
-- admin_user_growth_v1 already leaves out dev testers (the owner too) and system accounts; flowtest accounts are
-- left out here. The page is Play's utm_campaign, URL-encoded, without its locale, so languages fold together.
with signups as (
    select substring(replace(lower(g.utm_campaign), '%2f', '/') from '^(?:/[a-z]{2})?/(?:tier-list|rankings)/([a-z0-9-]+)') as list
    from public.admin_user_growth_v1 g
    left join auth.users u on u.id = g.user_id
    where g.utm_source in ('animaldex_web', 'web')
      and g.created_at >= timestamp '{{from}} 00:00' at time zone 'Asia/Jakarta'
      and g.created_at < timestamp '{{to}} 00:00' at time zone 'Asia/Jakarta'
      and coalesce(u.email, '') not ilike '%flowtest%'
),
taps as (
    select substring(split_part(lower(e.path), '#', 1) from '^(?:/[a-z]{2})?/(?:tier-list|rankings)/([a-z0-9-]+)') as list,
           split_part(e.path, '#', 2) as store,
           e.visitor_hash
    from public.web_funnel_events e
    where e.event = 'store_click'
      and e.created_at >= timestamp '{{from}} 00:00' at time zone 'Asia/Jakarta'
      and e.created_at < timestamp '{{to}} 00:00' at time zone 'Asia/Jakarta'
)
select 'signups' as kind, list, count(*)::int as n from signups where list is not null group by list
union all
select case when store in ('app_store', 'google_play') then store else 'store_unknown' end, list, count(distinct visitor_hash)::int from taps where list is not null group by 1, list
order by 1, 2;

-- The weekly report's own numbers (SEO plan, Dec 2026): store taps and Android sign-ups per list and per matchup, for
-- two periods. One SELECT: it reads and never writes, and it returns counts per page only: no ids, no emails, no names.
-- A tap is a person (hashed browser id) per page and store, from web_funnel_events: its path ends #app_store or
-- #google_play. No account is kept there, so a tester's own tap on the live site cannot be told apart.
-- Days are Asia/Jakarta days; {{before}}, {{from}} and {{to}} are filled in by list-report.ts.
-- admin_user_growth_v1 already leaves out dev testers (the owner too) and system accounts; flowtest accounts are
-- left out here. The page is Play's utm_campaign, URL-encoded. Languages of a page fold together.
with signups as (
    select replace(lower(g.utm_campaign), '%2f', '/') as page, 'signups' as kind, g.user_id::text as who, g.created_at
    from public.admin_user_growth_v1 g
    left join auth.users u on u.id = g.user_id
    where g.utm_source in ('animaldex_web', 'web')
      and g.created_at >= timestamp '{{before}} 00:00' at time zone 'Asia/Jakarta'
      and g.created_at < timestamp '{{to}} 00:00' at time zone 'Asia/Jakarta'
      and coalesce(u.email, '') not ilike '%flowtest%'
),
taps as (
    select split_part(lower(e.path), '#', 1) as page,
           case when split_part(e.path, '#', 2) in ('app_store', 'google_play') then split_part(e.path, '#', 2) else 'store_unknown' end as kind,
           e.visitor_hash as who, e.created_at
    from public.web_funnel_events e
    where e.event = 'store_click'
      and e.created_at >= timestamp '{{before}} 00:00' at time zone 'Asia/Jakarta'
      and e.created_at < timestamp '{{to}} 00:00' at time zone 'Asia/Jakarta'
),
pages as (
    select kind, who, created_at, regexp_match(page, '^(?:/[a-z]{2})?/(tier-list|rankings|comparisons|compare)(?:/([a-z0-9-]+))?(?:/|$)') as part
    from (select * from signups union all select * from taps) both_kinds
)
select case when part[1] in ('tier-list', 'rankings') then 'list' else 'matchup' end as section,
       case when part[2] is null or part[2] = 'page' then 'overview' else part[2] end as page,
       case when created_at >= timestamp '{{from}} 00:00' at time zone 'Asia/Jakarta' then 'last' else 'before' end as period,
       kind,
       count(distinct who)::int as n
from pages
where part is not null
group by 1, 2, 3, 4
order by 1, 2, 3, 4;

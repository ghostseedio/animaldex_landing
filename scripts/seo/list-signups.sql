-- Weekly list report, our half: Android sign-ups per list (SEO plan, Dec 2026). Counts only, no ids.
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
)
select list, count(*)::int as signups from signups where list is not null group by list order by list;

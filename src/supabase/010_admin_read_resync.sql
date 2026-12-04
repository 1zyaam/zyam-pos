-- ============================================================================
-- 010 — Admin dashboard read-path re-sync (2026-12-02).
--
-- WHY: the admin panel opened and logged in fine, but its dashboard cards
-- stayed empty (no numbers, no client list) even after refresh + minutes of
-- waiting. Local PGlite validation of the whole chain (schema + 003-009)
-- proves the repo definitions of these three functions are correct
-- (admin_list_businesses returns 2 businesses, admin_stats returns full
-- totals with a valid token). The 005 live run, however, was verified by
-- EXISTENCE only (pg_proc proname check) — never by behaviour with a valid
-- token — so the live bodies were never proven to match the repo. This
-- migration re-applies the three dashboard read functions VERBATIM from
-- 005 (CREATE OR REPLACE, idempotent, safe to re-run) so the live DB is
-- guaranteed to match the repo. No behaviour change, no table change,
-- no auth/RLS change.
--
-- Run in Supabase SQL Editor AFTER 009 (same pg_net route as 003-009).
-- Verify: admin_list_businesses + admin_stats return real data with a
-- valid admin token (see TEST-CHECKLIST.md section K).
-- ============================================================================

create or replace function public.admin_list_businesses(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  result jsonb;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'slug', b.slug, 'name', b.name, 'mode', b.mode,
    'email', u.email, 'phone', b.phone, 'status', b.status,
    'trial_ends_at', b.trial_ends_at, 'subscription_ends_at', b.subscription_ends_at,
    'last_seen_at', b.last_seen_at,
    'created_at', b.created_at, 'is_demo', b.is_demo,
    'orders_count', (select count(*) from public.orders o where o.business_id = b.id),
    'products_count', (select count(*) from public.products p where p.business_id = b.id),
    'customers_count', (select count(*) from public.customers c where c.business_id = b.id),
    'staff_count', (select count(*) from public.staff s where s.business_id = b.id)
  ) order by b.created_at desc), '[]'::jsonb)
  into result
  from public.businesses b
  left join auth.users u on u.id = b.owner_id;
  return result;
end;
$$;

create or replace function public.admin_business_detail(p_token text, p_business_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  b record;
  owner_email text;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  select * into b from public.businesses where id = p_business_id;
  if not found then raise exception 'business_not_found'; end if;
  select email into owner_email from auth.users where id = b.owner_id;
  return jsonb_build_object(
    'business', jsonb_build_object(
      'id', b.id, 'slug', b.slug, 'name', b.name, 'mode', b.mode,
      'email', owner_email, 'phone', b.phone, 'whatsapp', b.whatsapp,
      'address', b.address, 'status', b.status,
      'trial_ends_at', b.trial_ends_at, 'subscription_ends_at', b.subscription_ends_at,
      'last_seen_at', b.last_seen_at,
      'branding', b.branding, 'settings', b.settings,
      'created_at', b.created_at, 'is_demo', b.is_demo
    ),
    'counts', jsonb_build_object(
      'orders', (select count(*) from public.orders where business_id = p_business_id),
      'products', (select count(*) from public.products where business_id = p_business_id),
      'customers', (select count(*) from public.customers where business_id = p_business_id),
      'staff', (select count(*) from public.staff where business_id = p_business_id),
      'students', (select count(*) from public.students where business_id = p_business_id)
    ),
    'recent_activity', coalesce((
      select jsonb_agg(jsonb_build_object(
        'action', a.action, 'detail', a.detail, 'created_at', a.created_at
      ) order by a.created_at desc)
      from (select * from public.activity_log
        where business_id = p_business_id order by created_at desc limit 20) a
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_stats(p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions, vault as $$
declare
  admin_id uuid := public.admin_verify_token(p_token);
  v_auth_configured boolean := false;
begin
  if admin_id is null then raise exception 'Admin session expired'; end if;
  begin
    select exists (
      select 1 from vault.decrypted_secrets
      where name = 'supabase_service_role_key'
    ) into v_auth_configured;
  exception when others then
    v_auth_configured := false;
  end;
  return jsonb_build_object(
    'totals', jsonb_build_object(
      'total_clients', (select count(*) from public.businesses),
      'trial', (select count(*) from public.businesses where status = 'trial'),
      'active', (select count(*) from public.businesses where status = 'active'),
      'frozen', (select count(*) from public.businesses where status in ('frozen', 'suspended')),
      'online_now', (select count(*) from public.businesses
        where last_seen_at is not null and last_seen_at > now() - interval '2 minutes'),
      'total_orders', (select count(*) from public.orders),
      'total_revenue', coalesce((select sum(total) from public.orders where status = 'paid'), 0),
      'revenue_this_month', coalesce((select sum(total) from public.orders
        where status = 'paid' and created_at >= date_trunc('month', now())), 0),
      'new_clients_30d', (select count(*) from public.businesses
        where created_at >= now() - interval '30 days')
    ),
    'revenue_months', coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', to_char(months.m, 'Mon'), 'label', to_char(months.m, 'Mon YYYY'),
        'revenue', coalesce(o.sum_total, 0), 'orders', coalesce(o.cnt, 0)
      ) order by months.m)
      from (
        select date_trunc('month', now()) - interval '5 months'
          + (n || ' months')::interval as m
        from generate_series(0, 5) n
      ) months
      left join (
        select date_trunc('month', created_at) as m, sum(total) as sum_total, count(*) as cnt
        from public.orders where status = 'paid' group by 1
      ) o on o.m = months.m
    ), '[]'::jsonb),
    'recent_payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'business_name', x.business_name, 'order_no', x.order_no,
        'method', x.method, 'amount', x.amount, 'created_at', x.recorded_at
      ) order by x.recorded_at desc)
      from (
        select b.name as business_name, o.order_no, p.method, p.amount, p.recorded_at
        from public.payments p
        join public.orders o on o.id = p.order_id
        join public.businesses b on b.id = o.business_id
        order by p.recorded_at desc limit 10
      ) x
    ), '[]'::jsonb),
    'method_breakdown', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'total', total) order by total desc)
      from (select method, sum(amount) as total from public.payments group by method) m
    ), '[]'::jsonb),
    'trial_ending', coalesce((
      select jsonb_agg(jsonb_build_object(
        'business_name', name, 'slug', slug, 'trial_ends_at', trial_ends_at,
        'last_seen_at', last_seen_at
      ) order by trial_ends_at asc)
      from (
        select name, slug, trial_ends_at, last_seen_at from public.businesses
        where status = 'trial' and trial_ends_at is not null
          and trial_ends_at >= now() and trial_ends_at <= now() + interval '14 days'
        order by trial_ends_at asc limit 5
      ) t
    ), '[]'::jsonb),
    'revenue_by_business', coalesce((
      select jsonb_agg(jsonb_build_object(
        'business_name', x.name, 'mode', x.mode, 'total', x.total,
        'orders', x.orders, 'last_seen_at', x.last_seen_at
      ) order by x.total desc)
      from (
        select b.name, b.mode, b.last_seen_at,
          coalesce(sum(o.total), 0) as total, count(o.id) as orders
        from public.businesses b
        left join public.orders o on o.business_id = b.id and o.status = 'paid'
        group by b.id, b.name, b.mode, b.last_seen_at
        order by total desc limit 8
      ) x
    ), '[]'::jsonb),
    'auth_admin_configured', v_auth_configured
  );
end;
$$;

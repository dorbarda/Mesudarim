-- Mesudarim 2027 – Auto-Approve Google Sign-Ins
-- Every user who signs in with Google is automatically approved and added as a human participant in the active season.

-- 1. Default new profiles to approved
alter table public.profiles
  alter column is_approved set default true;

-- 2. Update handle_new_user() trigger to auto-approve and link/create participant row in active season
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
  v_season_id uuid;
  v_existing_part_id uuid;
  v_unlinked_part_id uuid;
  v_candidate_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, 'משתתף'), '@', 1)
  );

  insert into public.profiles (id, email, display_name, avatar_url, is_approved)
  values (
    new.id,
    new.email,
    v_display_name,
    coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture'
    ),
    true
  )
  on conflict (id) do update
    set email = excluded.email,
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
        updated_at = now();

  -- Automatically enroll in the active season (link pre-added participant by name or create a new one)
  select id into v_season_id
  from public.seasons
  where is_active = true
  order by year desc
  limit 1;

  if v_season_id is not null then
    select id into v_existing_part_id
    from public.participants
    where season_id = v_season_id and user_id = new.id
    limit 1;

    if v_existing_part_id is null then
      select id into v_unlinked_part_id
      from public.participants
      where season_id = v_season_id
        and user_id is null
        and kind = 'human'
        and lower(trim(name)) = lower(trim(v_display_name))
      limit 1;

      if v_unlinked_part_id is not null then
        update public.participants
        set user_id = new.id
        where id = v_unlinked_part_id;
      else
        v_candidate_name := v_display_name;
        if exists (
          select 1 from public.participants
          where season_id = v_season_id and name = v_candidate_name
        ) then
          v_candidate_name := v_display_name || ' (' || left(new.id::text, 4) || ')';
        end if;

        insert into public.participants (season_id, user_id, name, kind)
        values (v_season_id, new.id, v_candidate_name, 'human')
        on conflict do nothing;
      end if;
    end if;
  end if;

  return new;
end;
$$;

-- 3. Approve any currently pending profiles and enroll them in the active season
update public.profiles
set is_approved = true, updated_at = now()
where is_approved = false;

do $$
declare
  v_season_id uuid;
  v_prof record;
  v_unlinked_part_id uuid;
  v_candidate_name text;
begin
  select id into v_season_id
  from public.seasons
  where is_active = true
  order by year desc
  limit 1;

  if v_season_id is not null then
    for v_prof in
      select p.id, p.display_name
      from public.profiles p
      where p.is_approved = true
        and not exists (
          select 1 from public.participants pa
          where pa.season_id = v_season_id and pa.user_id = p.id
        )
    loop
      select id into v_unlinked_part_id
      from public.participants
      where season_id = v_season_id
        and user_id is null
        and kind = 'human'
        and lower(trim(name)) = lower(trim(v_prof.display_name))
      limit 1;

      if v_unlinked_part_id is not null then
        update public.participants
        set user_id = v_prof.id
        where id = v_unlinked_part_id;
      else
        v_candidate_name := v_prof.display_name;
        if exists (
          select 1 from public.participants
          where season_id = v_season_id and name = v_candidate_name
        ) then
          v_candidate_name := v_prof.display_name || ' (' || left(v_prof.id::text, 4) || ')';
        end if;

        insert into public.participants (season_id, user_id, name, kind)
        values (v_season_id, v_prof.id, v_candidate_name, 'human')
        on conflict do nothing;
      end if;
    end loop;
  end if;
end $$;

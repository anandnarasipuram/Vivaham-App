-- In-app account deletion (required by Apple App Store and Google Play).
-- Safe to run twice.
--  * a wedding where you are the only person who logs in is deleted with all its data
--  * if you are the only admin and other people use the wedding, you must make someone else admin first
--  * otherwise only your name and login are removed; the wedding's plans stay for the family
create or replace function vivaham.delete_my_account() returns void
language plpgsql security definer set search_path = vivaham, public, auth as $$
declare v_uid uuid := auth.uid(); r record; v_wname text;
begin
  if v_uid is null then raise exception 'Please log in first.' using errcode = '28000'; end if;

  for r in select m.wedding_id, m.role from vivaham.members m where m.user_id = v_uid loop
    if r.role = 'admin'
       and not exists (select 1 from vivaham.members o where o.wedding_id = r.wedding_id and o.role = 'admin' and o.user_id is not null and o.user_id <> v_uid) then
      if exists (select 1 from vivaham.members o where o.wedding_id = r.wedding_id and o.user_id is not null and o.user_id <> v_uid) then
        select name into v_wname from vivaham.weddings where id = r.wedding_id;
        raise exception 'You are the only admin of "%". Make someone else an admin first, then delete your account.', v_wname using errcode = 'P0001';
      end if;
      delete from vivaham.weddings where id = r.wedding_id;
    end if;
  end loop;

  delete from vivaham.members where user_id = v_uid;
  delete from auth.users where id = v_uid;   -- profile is removed with it (on delete cascade)
end $$;
revoke all on function vivaham.delete_my_account() from public;
grant execute on function vivaham.delete_my_account() to authenticated;

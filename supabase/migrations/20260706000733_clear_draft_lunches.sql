-- Clear-a-day (meal-planning UI tweaks).
--
-- The board gets a per-day "clear" action: deleting a DRAFT lunch wipes that
-- member-day cell (items cascade). Scope stays deliberately narrow:
--   - drafts only — a READY lunch must be un-readied first (same rule as
--     editing), and PROCESSED lunches are settled history, still immutable
--     and undeletable by every client-side caller.
--   - the lunch's own member, or an adult (same edit rights as everywhere).

drop policy if exists "Members clear their own draft lunches" on public.lunches;
create policy "Members clear their own draft lunches"
  on public.lunches for delete
  using (
    household_id = public.user_household_id()
    and status = 'draft'
    and (member_id = public.user_member_id() or public.user_is_adult())
  );

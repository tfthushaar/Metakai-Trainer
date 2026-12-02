-- Sending this week's check-in again updates it. An upsert also sets the key columns, so members need
-- update on them; the policy still pins member_id to the member.
grant update (member_id, week_start) on public.checkins to authenticated;

-- Owners read their own gym's folder in gym-assets. Uploading with upsert checks for an existing file
-- first, which needs read access; without it the dashboard's logo upload was refused.
create policy gym_assets_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'gym-assets' and public.is_owner() and (storage.foldername(name))[1] = public.my_gym()::text);

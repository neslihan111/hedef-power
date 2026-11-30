-- Hedef Power galeri yönetimi: Supabase kurulumu
-- Supabase panelinde SQL Editor → New query → bu dosyanın tamamını yapıştırıp "Run".
--
-- ÖNEMLİ: Aşağıdaki 'sahip@ornek.com' adresini site sahibinin giriş yapacağı
-- e-posta ile değiştirin. Birden fazla kişi olacaksa virgülle ekleyin:
--   array['sahip@ornek.com', 'ikinci@ornek.com']

-- 1) Herkesin görüntüleyebildiği "gallery" deposu (en fazla 10 MB, yalnızca görsel + manifest)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gallery', 'gallery', true, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'application/json'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- 2) Galeriyi düzenleyebilecek e-posta(lar)
create or replace function public.is_gallery_admin()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() ->> 'email', '') = any (array['hedefotogaz27@hotmail.com'])
$$;

-- 3) Kurallar: yalnızca yetkili e-posta ekleyebilir / değiştirebilir / silebilir.
--    (Herkese açık görüntüleme için ayrıca kural gerekmez; depo public.)
drop policy if exists "gallery_admin_select" on storage.objects;
drop policy if exists "gallery_admin_insert" on storage.objects;
drop policy if exists "gallery_admin_update" on storage.objects;
drop policy if exists "gallery_admin_delete" on storage.objects;

create policy "gallery_admin_select" on storage.objects
  for select to authenticated
  using (bucket_id = 'gallery' and public.is_gallery_admin());

create policy "gallery_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'gallery' and public.is_gallery_admin());

create policy "gallery_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'gallery' and public.is_gallery_admin())
  with check (bucket_id = 'gallery' and public.is_gallery_admin());

create policy "gallery_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'gallery' and public.is_gallery_admin());

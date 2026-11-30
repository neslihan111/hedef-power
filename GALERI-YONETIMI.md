# Galeri Yönetimi

Site sahibi `https://hedefpower.com/admin` adresinden **e-posta ve şifresiyle** giriş yapıp
galeriye fotoğraf yükleyebilir, yeni kategori açabilir, kendi yüklediği fotoğrafları silebilir
ve kategori adlarını değiştirebilir. Yüklenen fotoğraflar galeride **hemen** görünür; siteyi
yeniden yayınlamaya gerek yoktur.

Fotoğraflar ve giriş için ücretsiz bir [Supabase](https://supabase.com) projesi kullanılır.
Aşağıdaki kurulum **bir kez** yapılır (geliştirici tarafından).

## Kurulum (≈10 dakika)

1. **Proje aç** – supabase.com → Sign up → *New project* (bölge: Frankfurt/Avrupa).
2. **Depo ve kurallar** – *SQL Editor* → *New query* → `supabase/galeri-kurulum.sql`
   dosyasının içeriğini yapıştırın. İçindeki `sahip@ornek.com` adresini site sahibinin
   e-postasıyla değiştirip **Run** deyin.
3. **Sahibin hesabını oluştur** – *Authentication → Users → Add user → Create new user*:
   sahibin e-postası + bir şifre girin, **Auto Confirm User** işaretli olsun.
4. **Başkasının kayıt olmasını kapat** – *Authentication → Sign In / Providers* →
   **Allow new users to sign up** kapalı olsun. (Açık kalsa bile SQL'deki e-posta kuralı
   yüzünden başkası galeriyi değiştiremez, ama kapatmak daha temiz.)
5. **Bağlantı bilgileri** – *Project Settings → API* (veya *Data API*) sayfasından
   **Project URL** ve **anon public** anahtarını kopyalayıp `src/supabaseConfig.js` dosyasına
   yazın, commit edip `main`'e gönderin. Bu iki değer herkese açık olabilir.

Bitti. Sahibine `hedefpower.com/admin` adresini, e-postasını ve şifresini iletin.

## Sık sorulanlar

- **Şifreyi unuttu:** Supabase → *Authentication → Users* → kullanıcı → *Reset password*
  ya da yeni şifre belirleyin.
- **Başka bir kişi de yüklesin:** SQL dosyasındaki listeye e-postasını ekleyip tekrar
  çalıştırın ve 3. adımdaki gibi kullanıcı oluşturun.
- **Sitedeki eski fotoğraflar:** `src/assets/gallery/` içindeki fotoğraflar sitenin parçasıdır;
  panelde kilitli görünür ve oradan silinemez (kod üzerinden yönetilir). Panelden yüklenenler
  Supabase'de durur ve panelden silinebilir.
- **Ücretsiz plan:** Supabase'in ücretsiz projeleri uzun süre hiç kullanılmazsa
  duraklatılabilir. Böyle bir durumda sitenin kendi fotoğrafları görünmeye devam eder;
  Supabase panelinden projeyi tekrar başlatmak yeterlidir.

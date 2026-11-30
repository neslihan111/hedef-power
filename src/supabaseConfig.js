// Galeri yönetimi (/admin) için Supabase bağlantı bilgileri.
// Supabase panelinde: Project Settings → API → "Project URL" ve "anon public" anahtarı.
// Bu iki değer herkese açık olabilir; güvenliği supabase/galeri-kurulum.sql içindeki
// kurallar sağlar (yalnızca yetkili e-posta fotoğraf ekleyip silebilir).
//
// Kurulum adımları: GALERI-YONETIMI.md

export const SUPABASE_URL = 'https://PROJE-ID.supabase.co';
export const SUPABASE_ANON_KEY = 'BURAYA-ANON-PUBLIC-ANAHTARI';

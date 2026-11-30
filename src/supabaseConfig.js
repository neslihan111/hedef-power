// Galeri yönetimi (/admin) için Supabase bağlantı bilgileri.
// Supabase panelinde: Project Settings → API → "Project URL" ve "anon public" anahtarı.
// Bu iki değer herkese açık olabilir; güvenliği supabase/galeri-kurulum.sql içindeki
// kurallar sağlar (yalnızca yetkili e-posta fotoğraf ekleyip silebilir).
//
// Kurulum adımları: GALERI-YONETIMI.md

export const SUPABASE_URL = 'https://qsoczaynhmgfetwkoeje.supabase.co/rest/v1';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFzb2N6YXluaG1nZmV0d2tvZWplIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwNjM1MDIsImV4cCI6MjExMTYzOTUwMn0.DB9G1s8Vh_wM3CC9t_gCNiY_l5o2RGrXEOjYwOXz5do';

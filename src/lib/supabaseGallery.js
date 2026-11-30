// Supabase helpers for the gallery admin panel, written against the plain REST
// API (no extra npm package needed).
//
// Storage layout (bucket "gallery", public read):
//   manifest.json                  → { titles: {slug: title}, categories: {slug: [{path}]} }
//   <category-slug>/<id>.jpg       → uploaded photos
//
// The public gallery reads manifest.json once and shows those photos next to the
// ones already bundled in src/assets/gallery. Only the e-mail(s) allowed in
// supabase/galeri-kurulum.sql can write to the bucket.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../supabaseConfig';

export const BUCKET = 'gallery';
const MANIFEST = 'manifest.json';
const SESSION_KEY = 'hp_admin_session';

// Tolerate pasted variants like ".../rest/v1/" or trailing spaces.
const BASE = SUPABASE_URL.trim().replace(/\/(rest|auth|storage)\/v1\/?$/, '').replace(/\/+$/, '');

export const isConfigured =
    /^https:\/\/.+/.test(BASE) && !BASE.includes('PROJE-ID') && SUPABASE_ANON_KEY.length > 30;

const emptyManifest = () => ({ titles: {}, categories: {} });

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');

export const publicUrl = (path) => `${BASE}/storage/v1/object/public/${BUCKET}/${encodePath(path)}`;

function normalizeManifest(m) {
    return {
        titles: m && typeof m.titles === 'object' && m.titles ? m.titles : {},
        categories: m && typeof m.categories === 'object' && m.categories ? m.categories : {},
    };
}

// ---------------- public (no login) ----------------

export async function fetchPublicManifest() {
    if (!isConfigured) return emptyManifest();
    const res = await fetch(`${publicUrl(MANIFEST)}?v=${Date.now()}`, { cache: 'no-store' });
    if (res.status === 400 || res.status === 404) return emptyManifest(); // nothing uploaded yet
    if (!res.ok) throw new Error(`Galeri yüklenemedi (${res.status})`);
    return normalizeManifest(await res.json());
}

// ---------------- auth ----------------

export class AuthError extends Error {}

export function getSession() {
    try {
        return JSON.parse(localStorage.getItem(SESSION_KEY)) || null;
    } catch {
        return null;
    }
}

function setSession(session) {
    try {
        if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        else localStorage.removeItem(SESSION_KEY);
    } catch {
        /* storage unavailable */
    }
}

function authErrorMessage(data, status) {
    const raw = `${data?.error_code || ''} ${data?.error_description || ''} ${data?.msg || ''} ${data?.message || ''}`;
    if (/invalid.*(credentials|grant)/i.test(raw)) return 'E-posta veya şifre hatalı.';
    if (/email.*not.*confirmed/i.test(raw)) return 'Bu e-posta adresi henüz onaylanmamış.';
    if (status === 429) return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar deneyin.';
    return 'Giriş yapılamadı. Lütfen tekrar deneyin.';
}

async function tokenRequest(grantType, body) {
    let res;
    try {
        res = await fetch(`${BASE}/auth/v1/token?grant_type=${grantType}`, {
            method: 'POST',
            headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
    } catch {
        throw new Error('Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new AuthError(authErrorMessage(data, res.status));
    const session = {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
        email: data.user?.email || '',
    };
    setSession(session);
    return session;
}

export const signIn = (email, password) => tokenRequest('password', { email: email.trim(), password });

export async function signOut() {
    const s = getSession();
    setSession(null);
    if (!s) return;
    try {
        await fetch(`${BASE}/auth/v1/logout`, {
            method: 'POST',
            headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${s.access_token}` },
        });
    } catch {
        /* already signed out locally */
    }
}

// Returns a session with a fresh access token (refreshes when close to expiry).
export async function ensureSession() {
    const s = getSession();
    if (!s?.refresh_token) throw new AuthError('Oturum bulunamadı.');
    if (s.expires_at - 60 > Date.now() / 1000) return s;
    try {
        return await tokenRequest('refresh_token', { refresh_token: s.refresh_token });
    } catch {
        setSession(null);
        throw new AuthError('Oturumun süresi doldu. Lütfen tekrar giriş yapın.');
    }
}

// ---------------- storage (login required) ----------------

async function storageFetch(path, options = {}) {
    const s = await ensureSession();
    let res;
    try {
        res = await fetch(`${BASE}/storage/v1/${path}`, {
            ...options,
            headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${s.access_token}`, ...options.headers },
            cache: 'no-store',
        });
    } catch {
        throw new Error('Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin.');
    }
    return res;
}

async function storageError(res) {
    let msg = '';
    try {
        const d = await res.json();
        msg = d.message || d.error || '';
    } catch {
        /* ignore */
    }
    if (res.status === 401 && /jwt|expired/i.test(msg)) {
        return new AuthError('Oturumun süresi doldu. Lütfen tekrar giriş yapın.');
    }
    if (res.status === 403 || /row-level security|unauthorized/i.test(msg)) {
        return new Error('Bu hesabın galeriyi düzenleme yetkisi yok.');
    }
    if (res.status === 413 || /too large|maximum allowed size/i.test(msg)) {
        return new Error('Fotoğraf çok büyük.');
    }
    return new Error(`İşlem başarısız (${res.status})${msg ? `: ${msg}` : ''}`);
}

// Latest manifest straight from storage (bypasses the public CDN cache).
export async function fetchManifest() {
    const res = await storageFetch(`object/authenticated/${BUCKET}/${MANIFEST}`);
    if (res.status === 400 || res.status === 404) {
        const body = await res.text();
        if (/not.?found/i.test(body) || res.status === 404) return emptyManifest();
        throw new Error(`Galeri bilgisi okunamadı (${res.status})`);
    }
    if (!res.ok) throw await storageError(res);
    return normalizeManifest(await res.json());
}

async function uploadObject(path, blob, contentType, { upsert = false, maxAge = 31536000 } = {}) {
    const res = await storageFetch(`object/${BUCKET}/${encodePath(path)}`, {
        method: 'POST',
        headers: { 'Content-Type': contentType, 'cache-control': `max-age=${maxAge}`, 'x-upsert': String(upsert) },
        body: blob,
    });
    if (!res.ok) throw await storageError(res);
}

export async function saveManifest(manifest) {
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    await uploadObject(MANIFEST, blob, 'application/json', { upsert: true, maxAge: 0 });
}

export async function uploadPhoto(path, blob) {
    await uploadObject(path, blob, blob.type || 'image/jpeg');
    return path;
}

export async function deletePhotos(paths) {
    if (!paths.length) return;
    const res = await storageFetch(`object/${BUCKET}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefixes: paths }),
    });
    if (!res.ok) throw await storageError(res);
}

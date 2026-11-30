// Helpers for the /admin gallery panel.
// The site is static (GitHub Pages), so photos are added by committing them
// straight into the repo through the GitHub API. Every push to `main`
// triggers .github/workflows/deploy.yml, which rebuilds and republishes the site.
//
// Security: nothing secret is shipped in the bundle. The owner signs in with
// their own GitHub token; only accounts with write access to this repo can
// commit, so nobody else can change the gallery even if they find /admin.

export const REPO_OWNER = 'neslihan111';
export const REPO_NAME = 'hedef-power';
export const BRANCH = 'main';
export const GALLERY_DIR = 'src/assets/gallery';
export const TITLES_PATH = 'src/data/galleryTitles.json';

const API = 'https://api.github.com';
const TOKEN_KEY = 'hp_admin_token';

export const IMAGE_EXT = /\.(jpe?g|png|webp|svg)$/i;

// ---------- token storage ----------
export function loadToken() {
    try {
        return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || '';
    } catch {
        return '';
    }
}

export function saveToken(token, remember) {
    try {
        clearToken();
        (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
    } catch {
        /* storage unavailable – token lives only in memory */
    }
}

export function clearToken() {
    try {
        localStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(TOKEN_KEY);
    } catch {
        /* ignore */
    }
}

// ---------- low level ----------
async function gh(token, path, options = {}) {
    const res = await fetch(`${API}${path}`, {
        ...options,
        headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'X-GitHub-Api-Version': '2022-11-28',
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers,
        },
        cache: 'no-store',
    });
    if (!res.ok) {
        let message = `GitHub hatası (${res.status})`;
        try {
            const data = await res.json();
            if (data?.message) message += `: ${data.message}`;
        } catch {
            /* ignore */
        }
        const err = new Error(message);
        err.status = res.status;
        throw err;
    }
    if (res.status === 204) return null;
    return res.json();
}

const repoPath = `/repos/${REPO_OWNER}/${REPO_NAME}`;

// ---------- auth ----------
// Returns the GitHub login if the token can push to this repo, otherwise throws.
export async function verifyToken(token) {
    let repo;
    try {
        repo = await gh(token, repoPath);
    } catch (e) {
        if (e.status === 401) throw new Error('Anahtar geçersiz veya süresi dolmuş.');
        if (e.status === 404) throw new Error('Bu anahtarın hedef-power reposuna erişimi yok.');
        throw e;
    }
    if (!repo?.permissions?.push) {
        throw new Error('Bu hesabın repoya yazma yetkisi yok.');
    }
    let login = '';
    try {
        const user = await gh(token, '/user');
        login = user?.login || '';
    } catch {
        /* fine-grained tokens may not read /user – not required */
    }
    return login;
}

// ---------- read ----------
// Reads the whole gallery folder from the latest commit (one request).
export async function fetchGallery(token) {
    const ref = await gh(token, `${repoPath}/git/ref/heads/${BRANCH}`);
    const tree = await gh(token, `${repoPath}/git/trees/${ref.object.sha}?recursive=1`);
    const prefix = `${GALLERY_DIR}/`;
    const categories = {};
    for (const item of tree.tree) {
        if (item.type !== 'blob' || !item.path.startsWith(prefix)) continue;
        const rest = item.path.slice(prefix.length).split('/');
        if (rest.length !== 2 || !IMAGE_EXT.test(rest[1])) continue;
        const [folder, file] = rest;
        (categories[folder] ||= []).push({
            name: file,
            path: item.path,
            url: `https://raw.githubusercontent.com/${REPO_OWNER}/${REPO_NAME}/${ref.object.sha}/${encodeURI(item.path)}`,
        });
    }
    for (const list of Object.values(categories)) {
        list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }

    let titles = {};
    try {
        const file = await gh(token, `${repoPath}/contents/${TITLES_PATH}?ref=${ref.object.sha}`);
        titles = JSON.parse(decodeBase64Utf8(file.content));
    } catch {
        /* file missing → no custom titles */
    }
    return { categories, titles, headSha: ref.object.sha };
}

// ---------- write ----------
// changes: { uploads: [{path, base64}], deletes: [path], titles?: object }
// Everything goes into ONE commit so the site is rebuilt only once.
export async function commitChanges(token, changes, message) {
    const { uploads = [], deletes = [], titles } = changes;

    // Upload blobs first (independent of the branch head).
    const blobEntries = [];
    for (const up of uploads) {
        const blob = await gh(token, `${repoPath}/git/blobs`, {
            method: 'POST',
            body: JSON.stringify({ content: up.base64, encoding: 'base64' }),
        });
        blobEntries.push({ path: up.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    if (titles) {
        blobEntries.push({
            path: TITLES_PATH,
            mode: '100644',
            type: 'blob',
            content: JSON.stringify(titles, null, 2) + '\n',
        });
    }
    for (const path of deletes) {
        blobEntries.push({ path, mode: '100644', type: 'blob', sha: null });
    }

    // Retry if someone else pushed in the meantime.
    for (let attempt = 0; attempt < 3; attempt++) {
        const ref = await gh(token, `${repoPath}/git/ref/heads/${BRANCH}`);
        const parentSha = ref.object.sha;
        const parent = await gh(token, `${repoPath}/git/commits/${parentSha}`);
        const tree = await gh(token, `${repoPath}/git/trees`, {
            method: 'POST',
            body: JSON.stringify({ base_tree: parent.tree.sha, tree: blobEntries }),
        });
        const commit = await gh(token, `${repoPath}/git/commits`, {
            method: 'POST',
            body: JSON.stringify({ message, tree: tree.sha, parents: [parentSha] }),
        });
        try {
            await gh(token, `${repoPath}/git/refs/heads/${BRANCH}`, {
                method: 'PATCH',
                body: JSON.stringify({ sha: commit.sha, force: false }),
            });
            return commit.sha;
        } catch (e) {
            if (e.status !== 422 || attempt === 2) throw e;
        }
    }
    throw new Error('Commit oluşturulamadı.');
}

// Latest deploy run for a commit (needs "Actions: read" on the token; optional).
export async function fetchDeployStatus(token, sha) {
    const data = await gh(token, `${repoPath}/actions/runs?head_sha=${sha}&per_page=1`);
    const run = data?.workflow_runs?.[0];
    if (!run) return { status: 'queued' };
    return { status: run.status, conclusion: run.conclusion, url: run.html_url };
}

// ---------- utils ----------
function decodeBase64Utf8(b64) {
    const bin = atob(b64.replace(/\n/g, ''));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

// "Yağ Bakımı Öncesi" → "yag-bakimi-oncesi"
export function slugify(text) {
    const map = { ç: 'c', ğ: 'g', ı: 'i', i: 'i', ö: 'o', ş: 's', ü: 'u' };
    return text
        .toLocaleLowerCase('tr-TR')
        .replace(/[çğıiöşü]/g, (ch) => map[ch] || ch)
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
}

// Resize/compress in the browser so phone photos (5–10 MB) don't bloat the repo.
export async function prepareImage(file, maxSize = 1920, quality = 0.85) {
    if (file.type === 'image/svg+xml') {
        return { base64: await fileToBase64(file), ext: 'svg' };
    }
    const bitmap = await loadBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; // flatten transparent PNGs
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Görsel işlenemedi.'))), 'image/jpeg', quality)
    );
    return { base64: await fileToBase64(blob), ext: 'jpg' };
}

async function loadBitmap(file) {
    if ('createImageBitmap' in window) {
        try {
            // Respects EXIF orientation so phone photos aren't sideways.
            return await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch {
            /* fall back to <img> (e.g. HEIC on some browsers fails both ways) */
        }
    }
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
    } catch {
        throw new Error(`${file.name} açılamadı. JPG, PNG veya WEBP yükleyin.`);
    } finally {
        URL.revokeObjectURL(url);
    }
}

function fileToBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

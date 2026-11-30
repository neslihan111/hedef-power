import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
    Lock, LogOut, Upload, ImagePlus, Trash2, X, Loader2, CheckCircle2,
    AlertTriangle, FolderPlus, RefreshCw, ExternalLink, Pencil, Save,
} from 'lucide-react';
import {
    loadToken, saveToken, clearToken, verifyToken, fetchGallery, commitChanges,
    fetchDeployStatus, prepareImage, slugify, GALLERY_DIR, REPO_OWNER, REPO_NAME,
} from '../lib/githubGallery';

const NEW_CATEGORY = '__new__';
const MAX_FILES = 30;

const prettify = (slug) => slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

export default function Admin() {
    const [token, setToken] = useState('');
    const [login, setLogin] = useState('');
    const [checking, setChecking] = useState(true);

    // Restore a saved session on first load.
    useEffect(() => {
        const saved = loadToken();
        if (!saved) {
            setChecking(false);
            return;
        }
        verifyToken(saved)
            .then((user) => {
                setToken(saved);
                setLogin(user);
            })
            .catch(() => clearToken())
            .finally(() => setChecking(false));
    }, []);

    const logout = () => {
        clearToken();
        setToken('');
        setLogin('');
    };

    return (
        <main className="min-h-screen bg-slate-100 pt-28 md:pt-32 pb-16 font-sans">
            <Helmet>
                <title>Galeri Yönetimi | Hedef Power</title>
                <meta name="robots" content="noindex, nofollow" />
            </Helmet>
            <div className="fixed inset-x-0 top-0 h-28 md:h-32 bg-black -z-0" aria-hidden="true" />
            <div className="relative max-w-6xl mx-auto px-4 sm:px-6">
                {checking ? (
                    <div className="flex justify-center py-24 text-slate-500">
                        <Loader2 className="animate-spin" size={32} />
                    </div>
                ) : token ? (
                    <Panel token={token} login={login} onLogout={logout} />
                ) : (
                    <LoginForm
                        onSuccess={(t, user) => {
                            setToken(t);
                            setLogin(user);
                        }}
                    />
                )}
            </div>
        </main>
    );
}

/* ------------------------------------------------------------------ */
/* Login                                                               */
/* ------------------------------------------------------------------ */

function LoginForm({ onSuccess }) {
    const [value, setValue] = useState('');
    const [remember, setRemember] = useState(true);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (e) => {
        e.preventDefault();
        const t = value.trim();
        if (!t) return;
        setBusy(true);
        setError('');
        try {
            const user = await verifyToken(t);
            saveToken(t, remember);
            onSuccess(t, user);
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="max-w-md mx-auto bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8">
            <div className="flex items-center gap-3 mb-6">
                <div className="p-3 rounded-xl bg-slate-900 text-white">
                    <Lock size={22} />
                </div>
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Galeri Yönetimi</h1>
                    <p className="text-sm text-slate-500">Yalnızca site sahibi giriş yapabilir.</p>
                </div>
            </div>

            <form onSubmit={submit} className="space-y-4">
                <div>
                    <label htmlFor="token" className="block text-sm font-medium text-slate-700 mb-1">
                        Erişim anahtarı
                    </label>
                    <input
                        id="token"
                        type="password"
                        autoComplete="current-password"
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        placeholder="github_pat_..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-600 select-none">
                    <input
                        type="checkbox"
                        checked={remember}
                        onChange={(e) => setRemember(e.target.checked)}
                        className="rounded"
                    />
                    Bu cihazda beni hatırla
                </label>
                {error && <ErrorBox>{error}</ErrorBox>}
                <button
                    type="submit"
                    disabled={busy || !value.trim()}
                    className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold rounded-lg py-2.5 transition-colors"
                >
                    {busy ? <Loader2 size={18} className="animate-spin" /> : <Lock size={18} />}
                    Giriş yap
                </button>
            </form>

            <details className="mt-6 text-sm text-slate-600">
                <summary className="cursor-pointer font-medium text-slate-700">Anahtarı nasıl alırım?</summary>
                <ol className="list-decimal pl-5 mt-3 space-y-1.5">
                    <li>
                        Repoya yazma yetkisi olan GitHub hesabıyla{' '}
                        <a
                            href="https://github.com/settings/personal-access-tokens/new"
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-600 underline"
                        >
                            bu sayfayı
                        </a>{' '}
                        açın.
                    </li>
                    <li>Repository access → <b>Only select repositories</b> → <b>{REPO_NAME}</b>.</li>
                    <li>
                        Permissions → <b>Contents: Read and write</b> (isteğe bağlı: <b>Actions: Read-only</b>,
                        yayın durumunu görmek için).
                    </li>
                    <li>Oluşturulan anahtarı buraya yapıştırın. Anahtarı kimseyle paylaşmayın.</li>
                </ol>
            </details>
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

function Panel({ token, login, onLogout }) {
    const [data, setData] = useState(null); // { categories, titles }
    const [loadError, setLoadError] = useState('');
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null); // { sha, text }

    const reload = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            setData(await fetchGallery(token));
        } catch (e) {
            setLoadError(e.message);
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        reload();
    }, [reload]);

    const onCommitted = (sha, text) => {
        setNotice({ sha, text });
        reload();
    };

    const categoryIds = useMemo(() => {
        if (!data) return [];
        const title = (id) => data.titles[id] || prettify(id);
        return Object.keys(data.categories).sort((a, b) => title(a).localeCompare(title(b), 'tr'));
    }, [data]);

    return (
        <div className="space-y-6">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Galeri Yönetimi</h1>
                    <p className="text-sm text-slate-500">
                        {login ? <>Giriş: <b>{login}</b> · </> : null}
                        Yüklenen fotoğraflar 1-2 dakika içinde sitede görünür.
                    </p>
                </div>
                <div className="flex gap-2">
                    <Link
                        to="/gallery"
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium"
                    >
                        <ExternalLink size={16} /> Galeriyi gör
                    </Link>
                    <button
                        onClick={onLogout}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-sm font-medium"
                    >
                        <LogOut size={16} /> Çıkış
                    </button>
                </div>
            </div>

            {notice && <DeployNotice token={token} notice={notice} onClose={() => setNotice(null)} />}

            {loadError && (
                <ErrorBox>
                    {loadError}{' '}
                    <button onClick={reload} className="underline font-medium">Tekrar dene</button>
                </ErrorBox>
            )}

            {loading && !data ? (
                <div className="flex justify-center py-16 text-slate-500">
                    <Loader2 className="animate-spin" size={32} />
                </div>
            ) : data ? (
                <>
                    <UploadCard token={token} data={data} categoryIds={categoryIds} onCommitted={onCommitted} />
                    <div className="flex items-center justify-between pt-2">
                        <h2 className="text-lg font-bold text-slate-800">Mevcut kategoriler</h2>
                        <button
                            onClick={reload}
                            disabled={loading}
                            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Yenile
                        </button>
                    </div>
                    {categoryIds.map((id) => (
                        <CategoryCard
                            key={id}
                            id={id}
                            token={token}
                            data={data}
                            onCommitted={onCommitted}
                        />
                    ))}
                </>
            ) : null}
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Upload                                                              */
/* ------------------------------------------------------------------ */

function UploadCard({ token, data, categoryIds, onCommitted }) {
    const [category, setCategory] = useState(categoryIds[0] || NEW_CATEGORY);
    const [newName, setNewName] = useState('');
    const [files, setFiles] = useState([]); // { id, file, preview }
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');
    const [error, setError] = useState('');
    const [dragOver, setDragOver] = useState(false);
    const inputRef = useRef(null);

    // Free preview URLs when files are removed / component unmounts.
    const filesRef = useRef(files);
    filesRef.current = files;
    useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.preview)), []);

    useEffect(() => {
        if (category !== NEW_CATEGORY && !categoryIds.includes(category)) {
            setCategory(categoryIds[0] || NEW_CATEGORY);
        }
    }, [categoryIds, category]);

    const addFiles = (list) => {
        setError('');
        const images = Array.from(list).filter((f) => f.type.startsWith('image/'));
        if (images.length < list.length) setError('Yalnızca görsel dosyaları eklenebilir.');
        setFiles((prev) => {
            const room = MAX_FILES - prev.length;
            if (images.length > room) setError(`Tek seferde en fazla ${MAX_FILES} fotoğraf yüklenebilir.`);
            return [
                ...prev,
                ...images.slice(0, Math.max(0, room)).map((file) => ({
                    id: `${file.name}-${file.size}-${Math.random()}`,
                    file,
                    preview: URL.createObjectURL(file),
                })),
            ];
        });
    };

    const removeFile = (id) =>
        setFiles((prev) => {
            const f = prev.find((x) => x.id === id);
            if (f) URL.revokeObjectURL(f.preview);
            return prev.filter((x) => x.id !== id);
        });

    const newSlug = slugify(newName);
    const targetSlug = category === NEW_CATEGORY ? newSlug : category;
    const canSubmit = files.length > 0 && targetSlug && !busy;

    const submit = async () => {
        setError('');
        if (category === NEW_CATEGORY) {
            if (!newSlug) return setError('Kategori adı girin.');
            if (data.categories[newSlug]) return setError('Bu isimde bir kategori zaten var. Listeden seçin.');
        }
        setBusy(true);
        try {
            // Continue numbering after the highest existing "N.ext" in the folder.
            const existing = data.categories[targetSlug] || [];
            let next =
                existing.reduce((max, img) => {
                    const n = parseInt(img.name, 10);
                    return Number.isFinite(n) ? Math.max(max, n) : max;
                }, 0) + 1;

            const uploads = [];
            for (let i = 0; i < files.length; i++) {
                setProgress(`Fotoğraflar hazırlanıyor (${i + 1}/${files.length})…`);
                const { base64, ext } = await prepareImage(files[i].file);
                uploads.push({ path: `${GALLERY_DIR}/${targetSlug}/${next++}.${ext}`, base64 });
            }

            let titles;
            if (category === NEW_CATEGORY && newName.trim()) {
                titles = { ...data.titles, [newSlug]: newName.trim() };
            }

            setProgress('GitHub\'a yükleniyor…');
            const title = (titles || data.titles)[targetSlug] || prettify(targetSlug);
            const sha = await commitChanges(
                token,
                { uploads, titles },
                `gallery: ${title} kategorisine ${uploads.length} fotoğraf eklendi`
            );

            files.forEach((f) => URL.revokeObjectURL(f.preview));
            setFiles([]);
            setNewName('');
            setCategory(targetSlug);
            onCommitted(sha, `${uploads.length} fotoğraf "${title}" kategorisine eklendi.`);
        } catch (e) {
            setError(e.message || 'Yükleme başarısız oldu.');
        } finally {
            setBusy(false);
            setProgress('');
        }
    };

    return (
        <section className="bg-white rounded-2xl shadow-xl border border-slate-200 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 mb-4">
                <ImagePlus size={20} /> Yeni fotoğraf yükle
            </h2>

            <div className="grid sm:grid-cols-2 gap-4 mb-4">
                <div>
                    <label htmlFor="cat" className="block text-sm font-medium text-slate-700 mb-1">Kategori</label>
                    <select
                        id="cat"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        disabled={busy}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                        {categoryIds.map((id) => (
                            <option key={id} value={id}>
                                {data.titles[id] || prettify(id)} ({data.categories[id].length})
                            </option>
                        ))}
                        <option value={NEW_CATEGORY}>+ Yeni kategori oluştur</option>
                    </select>
                </div>
                {category === NEW_CATEGORY && (
                    <div>
                        <label htmlFor="newcat" className="block text-sm font-medium text-slate-700 mb-1">
                            Yeni kategori adı
                        </label>
                        <div className="relative">
                            <FolderPlus size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                id="newcat"
                                value={newName}
                                onChange={(e) => setNewName(e.target.value)}
                                disabled={busy}
                                placeholder="Örn. Passat Stage 1"
                                className="w-full rounded-lg border border-slate-300 pl-10 pr-3 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                            />
                        </div>
                        {newSlug && <p className="text-xs text-slate-500 mt-1">Klasör: {newSlug}</p>}
                    </div>
                )}
            </div>

            <div
                onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    if (!busy) addFiles(e.dataTransfer.files);
                }}
                onClick={() => !busy && inputRef.current?.click()}
                className={`cursor-pointer rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
                    dragOver ? 'border-blue-500 bg-blue-50' : 'border-slate-300 hover:border-slate-400 bg-slate-50'
                }`}
            >
                <Upload className="mx-auto text-slate-400 mb-2" size={32} />
                <p className="font-medium text-slate-700">Fotoğrafları sürükleyin veya seçmek için tıklayın</p>
                <p className="text-xs text-slate-500 mt-1">
                    JPG, PNG, WEBP · Büyük fotoğraflar otomatik küçültülür · En fazla {MAX_FILES} adet
                </p>
                <input
                    ref={inputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    hidden
                    onChange={(e) => {
                        addFiles(e.target.files);
                        e.target.value = '';
                    }}
                />
            </div>

            {files.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3 mt-4">
                    {files.map((f) => (
                        <div key={f.id} className="relative aspect-square rounded-lg overflow-hidden bg-slate-200 group">
                            <img src={f.preview} alt={f.file.name} className="w-full h-full object-cover" />
                            {!busy && (
                                <button
                                    onClick={() => removeFile(f.id)}
                                    className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white hover:bg-black/80"
                                    aria-label="Kaldır"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {error && <div className="mt-4"><ErrorBox>{error}</ErrorBox></div>}

            <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-3">
                <button
                    onClick={submit}
                    disabled={!canSubmit}
                    className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold rounded-lg px-6 py-2.5 transition-colors"
                >
                    {busy ? <Loader2 size={18} className="animate-spin" /> : <Upload size={18} />}
                    {files.length > 0 ? `${files.length} fotoğrafı yükle` : 'Yükle'}
                </button>
                {progress && <span className="text-sm text-slate-600">{progress}</span>}
            </div>
        </section>
    );
}

/* ------------------------------------------------------------------ */
/* Existing category: rename + delete photos                           */
/* ------------------------------------------------------------------ */

function CategoryCard({ id, token, data, onCommitted }) {
    const images = data.categories[id];
    const title = data.titles[id] || prettify(id);
    const [selected, setSelected] = useState(() => new Set());
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(title);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setSelected(new Set());
        setName(title);
    }, [images, title]);

    const toggle = (path) =>
        setSelected((prev) => {
            const next = new Set(prev);
            next.has(path) ? next.delete(path) : next.add(path);
            return next;
        });

    const run = async (fn) => {
        setBusy(true);
        setError('');
        try {
            await fn();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy(false);
        }
    };

    const deleteSelected = () => {
        const count = selected.size;
        const all = count === images.length;
        const msg = all
            ? `"${title}" kategorisindeki TÜM fotoğraflar silinecek ve kategori galeriden kalkacak. Emin misiniz?`
            : `${count} fotoğraf silinecek. Emin misiniz?`;
        if (!window.confirm(msg)) return;
        run(async () => {
            let titles;
            if (all && data.titles[id]) {
                titles = { ...data.titles };
                delete titles[id];
            }
            const sha = await commitChanges(
                token,
                { deletes: [...selected], titles },
                `gallery: ${title} kategorisinden ${count} fotoğraf silindi`
            );
            onCommitted(sha, `${count} fotoğraf silindi.`);
        });
    };

    const saveName = () => {
        const clean = name.trim();
        if (!clean || clean === title) return setEditing(false);
        run(async () => {
            const sha = await commitChanges(
                token,
                { titles: { ...data.titles, [id]: clean } },
                `gallery: "${title}" kategorisinin adı "${clean}" olarak değiştirildi`
            );
            setEditing(false);
            onCommitted(sha, `Kategori adı "${clean}" olarak güncellendi.`);
        });
    };

    return (
        <section className="bg-white rounded-2xl shadow border border-slate-200 p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                {editing ? (
                    <div className="flex gap-2 flex-1">
                        <input
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && saveName()}
                            disabled={busy}
                            autoFocus
                            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
                        />
                        <button
                            onClick={saveName}
                            disabled={busy}
                            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm"
                        >
                            {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Kaydet
                        </button>
                        <button
                            onClick={() => {
                                setEditing(false);
                                setName(title);
                            }}
                            disabled={busy}
                            className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700"
                        >
                            Vazgeç
                        </button>
                    </div>
                ) : (
                    <div className="flex items-center gap-2">
                        <h3 className="text-lg font-bold text-slate-900">{title}</h3>
                        <span className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded-full">
                            {images.length} görsel
                        </span>
                        <button
                            onClick={() => setEditing(true)}
                            className="p-1.5 text-slate-400 hover:text-slate-800"
                            aria-label="Adı düzenle"
                            title="Adı düzenle"
                        >
                            <Pencil size={16} />
                        </button>
                    </div>
                )}

                {selected.size > 0 && !editing && (
                    <div className="flex gap-2">
                        <button
                            onClick={() => setSelected(new Set())}
                            disabled={busy}
                            className="px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700"
                        >
                            Seçimi kaldır
                        </button>
                        <button
                            onClick={deleteSelected}
                            disabled={busy}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-medium"
                        >
                            {busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                            {selected.size} fotoğrafı sil
                        </button>
                    </div>
                )}
            </div>

            {error && <div className="mb-4"><ErrorBox>{error}</ErrorBox></div>}

            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2">
                {images.map((img) => {
                    const isSel = selected.has(img.path);
                    return (
                        <button
                            key={img.path}
                            onClick={() => !busy && toggle(img.path)}
                            title={isSel ? 'Seçimi kaldır' : 'Silmek için seç'}
                            className={`relative aspect-square rounded-lg overflow-hidden bg-slate-200 ring-offset-2 transition ${
                                isSel ? 'ring-2 ring-red-500' : 'hover:opacity-90'
                            }`}
                        >
                            <img src={img.url} alt={img.name} loading="lazy" className="w-full h-full object-cover" />
                            {isSel && (
                                <div className="absolute inset-0 bg-red-600/40 flex items-center justify-center text-white">
                                    <Trash2 size={22} />
                                </div>
                            )}
                        </button>
                    );
                })}
            </div>
            <p className="text-xs text-slate-400 mt-3">Silmek istediğiniz fotoğraflara tıklayarak seçin.</p>
        </section>
    );
}

/* ------------------------------------------------------------------ */
/* Deploy status                                                       */
/* ------------------------------------------------------------------ */

function DeployNotice({ token, notice, onClose }) {
    const [state, setState] = useState({ status: 'queued' });
    const [canTrack, setCanTrack] = useState(true);

    useEffect(() => {
        let stop = false;
        let timer;
        setState({ status: 'queued' });
        setCanTrack(true);
        const poll = async () => {
            try {
                const s = await fetchDeployStatus(token, notice.sha);
                if (stop) return;
                setState(s);
                if (s.status !== 'completed') timer = setTimeout(poll, 8000);
            } catch {
                if (!stop) setCanTrack(false); // token lacks "Actions: read" – that's fine
            }
        };
        poll();
        return () => {
            stop = true;
            clearTimeout(timer);
        };
    }, [token, notice.sha]);

    const done = state.status === 'completed';
    const failed = done && state.conclusion !== 'success';

    let line;
    if (!canTrack) line = 'Site birkaç dakika içinde güncellenecek.';
    else if (!done) line = 'Site yayınlanıyor… (genellikle 1-2 dakika)';
    else if (failed) line = 'Yayınlama başarısız oldu. Ayrıntılar için GitHub Actions sayfasına bakın.';
    else line = 'Yayında! Değişiklikler sitede görünüyor (gerekirse sayfayı yenileyin).';

    const color = failed
        ? 'bg-red-50 border-red-200 text-red-800'
        : done || !canTrack
        ? 'bg-green-50 border-green-200 text-green-800'
        : 'bg-blue-50 border-blue-200 text-blue-800';

    return (
        <div className={`flex items-start gap-3 rounded-xl border p-4 ${color}`}>
            {failed ? (
                <AlertTriangle size={20} className="shrink-0 mt-0.5" />
            ) : done || !canTrack ? (
                <CheckCircle2 size={20} className="shrink-0 mt-0.5" />
            ) : (
                <Loader2 size={20} className="shrink-0 mt-0.5 animate-spin" />
            )}
            <div className="flex-1 text-sm">
                <p className="font-semibold">{notice.text}</p>
                <p>
                    {line}{' '}
                    {state.url && (
                        <a href={state.url} target="_blank" rel="noreferrer" className="underline">
                            Detay
                        </a>
                    )}
                    {!state.url && failed && (
                        <a
                            href={`https://github.com/${REPO_OWNER}/${REPO_NAME}/actions`}
                            target="_blank"
                            rel="noreferrer"
                            className="underline"
                        >
                            Actions
                        </a>
                    )}
                </p>
            </div>
            <button onClick={onClose} className="p-1 opacity-60 hover:opacity-100" aria-label="Kapat">
                <X size={16} />
            </button>
        </div>
    );
}

function ErrorBox({ children }) {
    return (
        <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm p-3">
            <AlertTriangle size={18} className="shrink-0 mt-0.5" />
            <div>{children}</div>
        </div>
    );
}

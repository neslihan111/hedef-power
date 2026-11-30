import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
    Lock, LogOut, Upload, ImagePlus, Trash2, X, Loader2, CheckCircle2,
    AlertTriangle, FolderPlus, RefreshCw, ExternalLink, Pencil, Save, Eye, EyeOff,
} from 'lucide-react';
import {
    isConfigured, getSession, signIn, signOut, ensureSession, fetchManifest, saveManifest,
    uploadPhoto, deletePhotos, publicUrl, AuthError,
} from '../lib/supabaseGallery';
import { builtInCategories, titleFor } from '../lib/galleryData';
import { prepareImage, slugify } from '../lib/imageUtils';

const NEW_CATEGORY = '__new__';
const MAX_FILES = 30;

export default function Admin() {
    const [email, setEmail] = useState('');
    const [checking, setChecking] = useState(true);
    const [loginNotice, setLoginNotice] = useState('');

    // Restore a saved session on first load.
    useEffect(() => {
        if (!isConfigured || !getSession()) {
            setChecking(false);
            return;
        }
        ensureSession()
            .then((s) => setEmail(s.email || 'admin'))
            .catch(() => {})
            .finally(() => setChecking(false));
    }, []);

    const logout = useCallback(async (notice = '') => {
        await signOut();
        setLoginNotice(notice);
        setEmail('');
    }, []);

    let content;
    if (!isConfigured) content = <NotConfigured />;
    else if (checking) content = <Spinner />;
    else if (email) content = <Panel email={email} onLogout={logout} />;
    else
        content = (
            <LoginForm
                notice={loginNotice}
                onSuccess={(s) => {
                    setLoginNotice('');
                    setEmail(s.email || 'admin');
                }}
            />
        );

    return (
        <main className="min-h-screen bg-slate-100 pt-28 md:pt-32 pb-16 font-sans">
            <Helmet>
                <title>Galeri Yönetimi | Hedef Power</title>
                <meta name="robots" content="noindex, nofollow" />
            </Helmet>
            {/* dark band so the transparent header stays readable */}
            <div className="fixed inset-x-0 top-0 h-28 md:h-32 bg-black z-0" aria-hidden="true" />
            <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6">{content}</div>
        </main>
    );
}

/* ------------------------------------------------------------------ */
/* Login                                                               */
/* ------------------------------------------------------------------ */

function LoginForm({ onSuccess, notice }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [show, setShow] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const submit = async (e) => {
        e.preventDefault();
        if (!email.trim() || !password) return;
        setBusy(true);
        setError('');
        try {
            onSuccess(await signIn(email, password));
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const inputCls =
        'w-full rounded-lg border border-slate-300 px-3 py-2.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900';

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

            {notice && <div className="mb-4"><ErrorBox>{notice}</ErrorBox></div>}

            <form onSubmit={submit} className="space-y-4">
                <div>
                    <label htmlFor="email" className="block text-sm font-medium text-slate-700 mb-1">E-posta</label>
                    <input
                        id="email"
                        type="email"
                        autoComplete="username"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className={inputCls}
                    />
                </div>
                <div>
                    <label htmlFor="password" className="block text-sm font-medium text-slate-700 mb-1">Şifre</label>
                    <div className="relative">
                        <input
                            id="password"
                            type={show ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className={`${inputCls} pr-11`}
                        />
                        <button
                            type="button"
                            onClick={() => setShow((v) => !v)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                            aria-label={show ? 'Şifreyi gizle' : 'Şifreyi göster'}
                        >
                            {show ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                    </div>
                </div>
                {error && <ErrorBox>{error}</ErrorBox>}
                <button
                    type="submit"
                    disabled={busy || !email.trim() || !password}
                    className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-semibold rounded-lg py-2.5 transition-colors"
                >
                    {busy ? <Loader2 size={18} className="animate-spin" /> : <Lock size={18} />}
                    Giriş yap
                </button>
            </form>
        </div>
    );
}

function NotConfigured() {
    return (
        <div className="max-w-lg mx-auto bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8 text-slate-700">
            <h1 className="text-xl font-bold text-slate-900 mb-2">Galeri yönetimi henüz kurulmadı</h1>
            <p className="text-sm">
                <code>src/supabaseConfig.js</code> dosyasına Supabase bilgileri girilmemiş. Kurulum adımları için
                repodaki <code>GALERI-YONETIMI.md</code> dosyasına bakın.
            </p>
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

function Panel({ email, onLogout }) {
    const [manifest, setManifest] = useState(null);
    const [loadError, setLoadError] = useState('');
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');

    // Any action that fails because the session expired sends the user back to login.
    const guard = useCallback(
        async (fn) => {
            try {
                return await fn();
            } catch (e) {
                if (e instanceof AuthError) {
                    onLogout(e.message);
                    return undefined;
                }
                throw e;
            }
        },
        [onLogout]
    );

    const reload = useCallback(async () => {
        setLoading(true);
        setLoadError('');
        try {
            const m = await guard(fetchManifest);
            if (m) setManifest(m);
        } catch (e) {
            setLoadError(e.message);
        } finally {
            setLoading(false);
        }
    }, [guard]);

    useEffect(() => {
        reload();
    }, [reload]);

    // Every change: read the latest manifest, modify it, save it back.
    const update = useCallback(
        (mutate, message) =>
            guard(async () => {
                const latest = await fetchManifest();
                const next = mutate(structuredClone(latest)) || latest;
                await saveManifest(next);
                setManifest(next);
                setNotice(message);
                return next;
            }),
        [guard]
    );

    const categoryIds = useMemo(() => {
        if (!manifest) return [];
        const ids = new Set([...Object.keys(builtInCategories), ...Object.keys(manifest.categories)]);
        return [...ids].sort((a, b) => titleFor(a, manifest).localeCompare(titleFor(b, manifest), 'tr'));
    }, [manifest]);

    return (
        <div className="space-y-6">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">Galeri Yönetimi</h1>
                    <p className="text-sm text-slate-500">
                        Giriş: <b>{email}</b> · Yüklenen fotoğraflar galeride hemen görünür.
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
                        onClick={() => onLogout()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-sm font-medium"
                    >
                        <LogOut size={16} /> Çıkış
                    </button>
                </div>
            </div>

            {notice && (
                <div className="flex items-start gap-3 rounded-xl border p-4 bg-green-50 border-green-200 text-green-800">
                    <CheckCircle2 size={20} className="shrink-0 mt-0.5" />
                    <p className="flex-1 text-sm font-semibold">{notice}</p>
                    <button onClick={() => setNotice('')} className="p-1 opacity-60 hover:opacity-100" aria-label="Kapat">
                        <X size={16} />
                    </button>
                </div>
            )}

            {loadError && (
                <ErrorBox>
                    {loadError}{' '}
                    <button onClick={reload} className="underline font-medium">Tekrar dene</button>
                </ErrorBox>
            )}

            {loading && !manifest ? (
                <Spinner />
            ) : manifest ? (
                <>
                    <UploadCard
                        manifest={manifest}
                        categoryIds={categoryIds}
                        update={update}
                        guard={guard}
                        clearNotice={() => setNotice('')}
                    />
                    <div className="flex items-center justify-between pt-2">
                        <h2 className="text-lg font-bold text-slate-800">Kategoriler</h2>
                        <button
                            onClick={reload}
                            disabled={loading}
                            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
                        >
                            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Yenile
                        </button>
                    </div>
                    {categoryIds.map((id) => (
                        <CategoryCard key={id} id={id} manifest={manifest} update={update} guard={guard} />
                    ))}
                </>
            ) : null}
        </div>
    );
}

/* ------------------------------------------------------------------ */
/* Upload                                                              */
/* ------------------------------------------------------------------ */

function UploadCard({ manifest, categoryIds, update, guard, clearNotice }) {
    const [category, setCategory] = useState(categoryIds[0] || NEW_CATEGORY);
    const [newName, setNewName] = useState('');
    const [files, setFiles] = useState([]); // { id, file, preview }
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState('');
    const [error, setError] = useState('');
    const [dragOver, setDragOver] = useState(false);
    const inputRef = useRef(null);

    // Free preview URLs on unmount.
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
        const all = Array.from(list);
        const images = all.filter((f) => f.type.startsWith('image/'));
        if (images.length < all.length) setError('Yalnızca fotoğraf dosyaları eklenebilir.');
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

    const isNew = category === NEW_CATEGORY;
    const newSlug = slugify(newName);
    const targetSlug = isNew ? newSlug : category;
    const canSubmit = files.length > 0 && !!targetSlug && !busy;

    const submit = async () => {
        setError('');
        clearNotice();
        if (isNew) {
            if (!newSlug) return setError('Kategori adı girin.');
            if (categoryIds.includes(newSlug)) return setError('Bu isimde bir kategori zaten var. Listeden seçin.');
        }
        setBusy(true);
        try {
            const stamp = Date.now().toString(36);
            const uploaded = [];
            for (let i = 0; i < files.length; i++) {
                setProgress(`Yükleniyor (${i + 1}/${files.length})…`);
                const blob = await prepareImage(files[i].file);
                const path = `${targetSlug}/${stamp}-${i + 1}.jpg`;
                const ok = await guard(() => uploadPhoto(path, blob));
                if (ok === undefined) return; // session expired → back to login
                uploaded.push({ path });
            }

            setProgress('Kaydediliyor…');
            const title = isNew ? newName.trim() : titleFor(targetSlug, manifest);
            const saved = await update((m) => {
                m.categories[targetSlug] = [...(m.categories[targetSlug] || []), ...uploaded];
                if (isNew) m.titles[targetSlug] = title;
                return m;
            }, `${uploaded.length} fotoğraf "${title}" kategorisine eklendi ve galeride yayında.`);
            if (!saved) return;

            files.forEach((f) => URL.revokeObjectURL(f.preview));
            setFiles([]);
            setNewName('');
            setCategory(targetSlug);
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
                            <option key={id} value={id}>{titleFor(id, manifest)}</option>
                        ))}
                        <option value={NEW_CATEGORY}>+ Yeni kategori oluştur</option>
                    </select>
                </div>
                {isNew && (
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
                    Telefondan da seçebilirsiniz · Büyük fotoğraflar otomatik küçültülür · En fazla {MAX_FILES} adet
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
                        <div key={f.id} className="relative aspect-square rounded-lg overflow-hidden bg-slate-200">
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
/* Category: rename + delete uploaded photos                           */
/* ------------------------------------------------------------------ */

function CategoryCard({ id, manifest, update, guard }) {
    const builtIn = builtInCategories[id] || [];
    const uploaded = manifest.categories[id] || [];
    const title = titleFor(id, manifest);
    const [selected, setSelected] = useState(() => new Set());
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(title);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const uploadedKey = uploaded.map((p) => p.path).join('|');
    useEffect(() => {
        setSelected(new Set());
        setName(title);
    }, [uploadedKey, title]);

    if (!builtIn.length && !uploaded.length) return null;

    const toggle = (path) =>
        setSelected((prev) => {
            const next = new Set(prev);
            if (next.has(path)) next.delete(path);
            else next.add(path);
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
        const paths = [...selected];
        if (!window.confirm(`${paths.length} fotoğraf galeriden silinecek. Emin misiniz?`)) return;
        run(async () => {
            const saved = await update((m) => {
                const left = (m.categories[id] || []).filter((p) => !selected.has(p.path));
                if (left.length) m.categories[id] = left;
                else delete m.categories[id];
                return m;
            }, `${paths.length} fotoğraf silindi.`);
            // Remove the files after the gallery no longer points to them.
            if (saved) await guard(() => deletePhotos(paths)).catch(() => {});
        });
    };

    const saveName = () => {
        const clean = name.trim();
        if (!clean || clean === title) return setEditing(false);
        run(async () => {
            const saved = await update((m) => {
                m.titles[id] = clean;
                return m;
            }, `Kategori adı "${clean}" olarak güncellendi.`);
            if (saved) setEditing(false);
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
                            {builtIn.length + uploaded.length} fotoğraf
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
                {uploaded.map((img) => {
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
                            <img src={publicUrl(img.path)} alt="" loading="lazy" className="w-full h-full object-cover" />
                            {isSel && (
                                <div className="absolute inset-0 bg-red-600/40 flex items-center justify-center text-white">
                                    <Trash2 size={22} />
                                </div>
                            )}
                        </button>
                    );
                })}
                {builtIn.map((url) => (
                    <div
                        key={url}
                        title="Sitenin kendi fotoğrafı, buradan silinemez"
                        className="relative aspect-square rounded-lg overflow-hidden bg-slate-200"
                    >
                        <img src={url} alt="" loading="lazy" className="w-full h-full object-cover opacity-80" />
                        <div className="absolute bottom-1 right-1 p-1 rounded-full bg-black/60 text-white">
                            <Lock size={12} />
                        </div>
                    </div>
                ))}
            </div>
            <p className="text-xs text-slate-400 mt-3">
                {uploaded.length > 0 && 'Silmek istediğiniz fotoğraflara tıklayarak seçin. '}
                {builtIn.length > 0 && 'Kilitli fotoğraflar sitenin kendi fotoğraflarıdır, buradan silinemez.'}
            </p>
        </section>
    );
}

/* ------------------------------------------------------------------ */

function Spinner() {
    return (
        <div className="flex justify-center py-16 text-slate-500">
            <Loader2 className="animate-spin" size={32} />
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

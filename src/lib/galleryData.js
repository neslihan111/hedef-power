// Shared gallery data: photos bundled in the repo (src/assets/gallery/<slug>/)
// merged with photos uploaded from the /admin panel (Supabase manifest).

import galleryTitles from '../data/galleryTitles.json';
import { publicUrl } from './supabaseGallery';

const imageGlob = import.meta.glob('../assets/gallery/**/*.{jpg,jpeg,png,webp,svg}', {
    eager: true,
    query: '?url',
    import: 'default',
});

export const naturalCompare = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

export const prettify = (slug) =>
    slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

// { slug: [url, ...] } for photos that ship with the site
export const builtInCategories = (() => {
    const map = {};
    for (const path of Object.keys(imageGlob).sort(naturalCompare)) {
        const parts = path.split('/');
        const folder = parts[parts.length - 2];
        if (folder === 'gallery') continue;
        (map[folder] ||= []).push(imageGlob[path]);
    }
    return map;
})();

export function titleFor(slug, manifest) {
    return manifest?.titles?.[slug] || galleryTitles[slug] || prettify(slug);
}

// → [{ id, title, images: [url] }] sorted by title; bundled photos first, then uploads.
export function mergeGallery(manifest) {
    const slugs = new Set([...Object.keys(builtInCategories), ...Object.keys(manifest?.categories || {})]);
    const list = [];
    for (const id of slugs) {
        const images = [
            ...(builtInCategories[id] || []),
            ...(manifest?.categories?.[id] || []).map((p) => publicUrl(p.path)),
        ];
        if (images.length) list.push({ id, title: titleFor(id, manifest), images });
    }
    return list.sort((a, b) => a.title.localeCompare(b.title, 'tr'));
}

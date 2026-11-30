// "Yağ Bakımı Öncesi" → "yag-bakimi-oncesi"
export function slugify(text) {
    const map = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
    return text
        .toLocaleLowerCase('tr-TR')
        .replace(/[çğıöşü]/g, (ch) => map[ch] || ch)
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
}

// Resize/compress in the browser so phone photos (5–10 MB) upload fast and load fast.
export async function prepareImage(file, maxSize = 1920, quality = 0.85) {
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
    return new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Görsel işlenemedi.'))), 'image/jpeg', quality)
    );
}

async function loadBitmap(file) {
    if ('createImageBitmap' in window) {
        try {
            // Respects EXIF orientation so phone photos aren't sideways.
            return await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch {
            /* fall back to <img> */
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

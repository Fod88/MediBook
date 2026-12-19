const local = require('./localStorageProvider');
const cloudinary = require('./cloudinaryStorageProvider');

function cloudinaryConfigured(env = process.env) {
    return Boolean(env.CLOUDINARY_CLOUD_NAME?.trim() && env.CLOUDINARY_API_KEY?.trim() && env.CLOUDINARY_API_SECRET?.trim());
}

async function save(options) {
    if (cloudinaryConfigured()) return cloudinary.save(options);
    if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
        const error = new Error('Cloudinary must be configured before profile image uploads are enabled in production.');
        error.code = 'CLOUDINARY_NOT_CONFIGURED';
        throw error;
    }
    return local.save(options);
}

async function deleteFile({ storageKey, visibility }) {
    if (visibility === 'public' && storageKey?.startsWith('cloudinary:')) {
        return cloudinary.deleteFile({ storageKey: storageKey.slice('cloudinary:'.length) });
    }
    return local.deleteFile({ storageKey, visibility });
}

function publicIdFromUrl(url) { return cloudinary.publicIdFromUrl(url); }
module.exports = { save, deleteFile, publicIdFromUrl };

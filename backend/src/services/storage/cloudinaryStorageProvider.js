const crypto = require('node:crypto');

function credentials(env = process.env) {
    const cloudName = env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = env.CLOUDINARY_API_SECRET?.trim();
    if (!cloudName || !apiKey || !apiSecret) {
        const error = new Error('Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
        error.code = 'CLOUDINARY_NOT_CONFIGURED';
        throw error;
    }
    return { cloudName, apiKey, apiSecret };
}

function signature(params, secret) {
    const payload = Object.keys(params).sort().filter(key => params[key] !== undefined && params[key] !== null && params[key] !== '')
        .map(key => `${key}=${params[key]}`).join('&');
    return crypto.createHash('sha1').update(payload + secret).digest('hex');
}

async function save({ buffer, folder = 'doctor-profiles', extension = '.jpg' }) {
    const axios = require('axios');
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error('A non-empty file buffer is required.');
    const { cloudName, apiKey, apiSecret } = credentials();
    const publicId = `${folder}/${crypto.randomUUID()}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const params = { folder, public_id: publicId, timestamp };
    const mimeType = extension === '.png' ? 'image/png' : 'image/jpeg';
    const form = new FormData();
    for (const [key, value] of Object.entries({ ...params, api_key: apiKey, signature: signature(params, apiSecret) })) form.append(key, String(value));
    form.append('file', new Blob([buffer], { type: mimeType }), `${publicId.split('/').pop()}${extension}`);
    const response = await axios.post(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, form, {
        timeout: 30000, maxBodyLength: 8 * 1024 * 1024
    });
    if (!response.data?.secure_url || !response.data?.public_id) throw new Error('Cloudinary returned an incomplete upload response.');
    return { storageKey: response.data.public_id, url: response.data.secure_url };
}

async function deleteFile({ storageKey }) {
    const axios = require('axios');
    if (!storageKey) return;
    const { cloudName, apiKey, apiSecret } = credentials();
    const params = { public_id: storageKey, timestamp: Math.floor(Date.now() / 1000) };
    const form = new URLSearchParams({ ...params, api_key: apiKey, signature: signature(params, apiSecret) });
    await axios.post(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`, form, {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, timeout: 15000
    });
}

function publicIdFromUrl(url) {
    if (typeof url !== 'string' || !url.includes('res.cloudinary.com/')) return null;
    try {
        const pathname = new URL(url).pathname;
        const uploadIndex = pathname.indexOf('/upload/');
        if (uploadIndex < 0) return null;
        let tail = pathname.slice(uploadIndex + 8).replace(/^v\d+\//, '');
        tail = tail.replace(/\.[a-zA-Z0-9]+$/, '');
        return tail || null;
    } catch { return null; }
}

module.exports = { save, deleteFile, publicIdFromUrl, signature };

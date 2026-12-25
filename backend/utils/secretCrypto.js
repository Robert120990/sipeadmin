const crypto = require('crypto');

const ENC_PREFIX = 'enc:v1:';
const DEV_FALLBACK_SECRET = 'sipeadmin_dev_jwt_secret_change_in_production';

function getEncryptionKey() {
    const baseMaterial = process.env.CONFIG_ENCRYPTION_KEY || process.env.JWT_SECRET || DEV_FALLBACK_SECRET;
    return crypto.createHash('sha256').update(`sipe-config-secret-v1:${baseMaterial}`).digest();
}

/**
 * Cifra un secreto de configuración con AES-256-GCM.
 * Es idempotente: si el valor ya tiene prefijo enc:v1: lo preserva intacto.
 */
function encryptConfigSecret(plain) {
    if (plain === undefined || plain === null || plain === '') return plain;
    const str = String(plain);
    if (str.startsWith(ENC_PREFIX)) return str;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${ENC_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Descifra un secreto almacenado. Mantiene retrocompatibilidad transparente con
 * registros históricos en texto plano hasta que sean guardados nuevamente.
 */
function decryptConfigSecret(stored) {
    if (stored === undefined || stored === null || stored === '') return stored;
    const str = String(stored);
    if (!str.startsWith(ENC_PREFIX)) {
        return str;
    }
    const payload = str.slice(ENC_PREFIX.length);
    const parts = payload.split(':');
    if (parts.length !== 3) {
        throw new Error('Formato de secreto cifrado inválido');
    }
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        getEncryptionKey(),
        Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataHex, 'hex')),
        decipher.final()
    ]);
    return decrypted.toString('utf8');
}

function isEncryptedSecret(val) {
    return typeof val === 'string' && val.startsWith(ENC_PREFIX);
}

module.exports = {
    ENC_PREFIX,
    encryptConfigSecret,
    decryptConfigSecret,
    isEncryptedSecret
};

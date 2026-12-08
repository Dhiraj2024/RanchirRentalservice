import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

const parseCsv = (value, fallback = []) => {
  if (!value) return fallback;
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || 1 : 1,

  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/room',
  dbName: process.env.DB_NAME || 'ranchi_rental_service',

  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  adminUpiId: process.env.ADMIN_UPI_ID || '',
  adminUpiName: process.env.ADMIN_UPI_NAME || 'Ranchi Rental Service',

  whatsappNumber: process.env.WHATSAPP_NUMBER || '',
  contactPhone: process.env.CONTACT_PHONE || '',
  contactEmail: process.env.CONTACT_EMAIL || '',

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || ''
  },

  smtpHost: process.env.SMTP_HOST || 'smtp-relay.brevo.com',
  smtpPort: Number(process.env.SMTP_PORT) || 587,
  smtpUser: process.env.SMTP_USER || process.env.BREVO_SMTP_LOGIN || '',
  smtpPass: process.env.SMTP_PASS || '',
  brevoApiKey: process.env.BREVO_API_KEY || '',
  brevoSmtpLogin: process.env.BREVO_SMTP_LOGIN || process.env.SMTP_USER || '',
  emailFrom: process.env.EMAIL_FROM || 'no-reply@ranchirentalservice.com',
  appName: process.env.APP_NAME || 'Ranchi Rental Service',

  clientUrls: parseCsv(process.env.CLIENT_URL, ['http://localhost:5173'])
};

export const validateRequiredEnv = () => {
  const missing = [];
  if (!process.env.MONGO_URI && env.isProd) missing.push('MONGO_URI');
  if (
    !env.jwtSecret ||
    env.jwtSecret === 'replace_with_secure_random_secret' ||
    (env.isProd && env.jwtSecret.length < 32)
  ) {
    if (env.isProd) {
      missing.push('JWT_SECRET (>= 32 chars)');
    } else if (!env.isTest) {
      console.warn('[Security Warning] JWT_SECRET is missing or using an insecure default.');
    }
  }

  if (env.isProd) {
    if (!process.env.CLIENT_URL) missing.push('CLIENT_URL');
    if (!env.adminUpiId) missing.push('ADMIN_UPI_ID');
    if (!env.brevoApiKey && !env.smtpPass) missing.push('BREVO_API_KEY or SMTP_PASS');
    if (!process.env.EMAIL_FROM) missing.push('EMAIL_FROM');
  }

  if (missing.length > 0) {
    throw new Error(`Missing or invalid required environment variables: ${missing.join(', ')}`);
  }
};

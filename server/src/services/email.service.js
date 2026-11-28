import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import axios from 'axios';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OTP_TEMPLATE_PATH = path.resolve(__dirname, '../templates/otpEmail.html');

let cachedTemplate = null;

const getOtpTemplate = async () => {
  if (!cachedTemplate) {
    cachedTemplate = await fs.readFile(OTP_TEMPLATE_PATH, 'utf8');
  }
  return cachedTemplate;
};

export const sendBrevoEmail = async ({ to, subject, htmlContent, textContent }) => {
  if (!env.brevoApiKey) {
    if (env.isProd) {
      throw new ApiError(500, 'Email service is not configured', 'EMAIL_NOT_CONFIGURED');
    }
    // Safe local/test fallback when Brevo API key is not configured
    return { skipped: true, provider: 'dev-fallback', to, subject };
  }

  const response = await axios.post(
    'https://api.brevo.com/v3/smtp/email',
    {
      sender: {
        name: env.appName,
        email: env.emailFrom
      },
      to: [{ email: to }],
      subject,
      htmlContent,
      textContent
    },
    {
      headers: {
        'api-key': env.brevoApiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      timeout: 10000
    }
  );

  return response.data;
};

export const sendOtpEmail = async ({ to, otp, purpose }) => {
  const purposeLabel =
    purpose === 'ADMIN_EMAIL_CHANGE'
      ? 'Confirm your new Admin email address'
      : 'Password Reset Verification Code';

  const template = await getOtpTemplate();
  const htmlContent = template
    .replaceAll('{{APP_NAME}}', env.appName)
    .replaceAll('{{PURPOSE_LABEL}}', purposeLabel)
    .replaceAll('{{OTP}}', otp);

  const subject = `${env.appName} — Your 6-digit OTP (${purposeLabel})`;
  const textContent = `Your ${env.appName} OTP is ${otp}. It expires in 5 minutes.`;

  return sendBrevoEmail({ to, subject, htmlContent, textContent });
};

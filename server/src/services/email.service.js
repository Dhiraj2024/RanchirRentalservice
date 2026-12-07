import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import axios from 'axios';
import nodemailer from 'nodemailer';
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

const sendViaBrevoSmtp = async ({ to, subject, htmlContent, textContent }) => {
  const smtpUser = env.brevoSmtpLogin || env.emailFrom;
  const transporter = nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    auth: {
      user: smtpUser,
      pass: env.brevoApiKey
    }
  });

  return transporter.sendMail({
    from: `"${env.appName}" <${env.emailFrom}>`,
    to,
    subject,
    html: htmlContent,
    text: textContent
  });
};

const sendViaBrevoRest = async ({ to, subject, htmlContent, textContent }) => {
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

export const sendBrevoEmail = async ({ to, subject, htmlContent, textContent, devHint }) => {
  if (!env.brevoApiKey) {
    if (env.isProd) {
      throw new ApiError(500, 'Email service is not configured', 'EMAIL_NOT_CONFIGURED');
    }
    if (!env.isTest && devHint) {
      console.warn(`[DEV EMAIL FALLBACK] To: ${to} | ${devHint}`);
    }
    return { skipped: true, provider: 'dev-fallback', to, subject };
  }

  const isSmtpKey = env.brevoApiKey.startsWith('xsmtpsib-');

  try {
    if (isSmtpKey) {
      return await sendViaBrevoSmtp({ to, subject, htmlContent, textContent });
    }
    return await sendViaBrevoRest({ to, subject, htmlContent, textContent });
  } catch (err) {
    const upstreamStatus = err?.response?.status || err?.responseCode;
    const upstreamMsg = err?.response?.data?.message || err?.message || 'Brevo delivery error';

    if (!env.isProd && !env.isTest && (upstreamStatus === 401 || upstreamStatus === 535)) {
      console.warn(
        `[Brevo Auth Warning] Upstream Brevo auth rejected (${upstreamStatus}: ${upstreamMsg}). ` +
          `Use an xkeysib- v3 API key in BREVO_API_KEY or set BREVO_SMTP_LOGIN for xsmtpsib- SMTP keys. ` +
          `Falling back to console log in development. ${devHint || ''}`
      );
      return { skipped: true, provider: 'dev-fallback', to, subject };
    }

    throw new ApiError(
      502,
      env.isProd
        ? 'Failed to deliver verification email. Please try again later.'
        : `Failed to deliver verification email via Brevo (${upstreamMsg})`,
      'EMAIL_DELIVERY_FAILED'
    );
  }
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

  return sendBrevoEmail({
    to,
    subject,
    htmlContent,
    textContent,
    devHint: `OTP=${otp} (${purpose})`
  });
};

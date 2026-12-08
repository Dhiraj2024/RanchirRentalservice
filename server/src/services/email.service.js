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
  const smtpHost = env.smtpHost || 'smtp-relay.brevo.com';
  const smtpPort = Number(env.smtpPort) || 587;
  const smtpUser = env.smtpUser || env.brevoSmtpLogin || env.emailFrom;
  const smtpPass = env.smtpPass || env.brevoApiKey;

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass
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

export const sendBrevoEmail = async ({ to, subject, htmlContent, textContent }) => {
  const credential = env.smtpPass || env.brevoApiKey;
  if (!credential) {
    if (env.isTest) {
      return { skipped: true, provider: 'test-noop', to, subject };
    }
    throw new ApiError(
      500,
      'Email service is not configured. Set SMTP_PASS or BREVO_API_KEY in server/.env.',
      'EMAIL_NOT_CONFIGURED'
    );
  }

  const isSmtpTransport =
    Boolean(env.smtpUser || env.brevoSmtpLogin || env.smtpPass) ||
    credential.startsWith('xsmtpsib-');

  try {
    if (isSmtpTransport) {
      return await sendViaBrevoSmtp({ to, subject, htmlContent, textContent });
    }
    return await sendViaBrevoRest({ to, subject, htmlContent, textContent });
  } catch (err) {
    const upstreamStatus = err?.response?.status || err?.responseCode;
    const upstreamMsg = err?.response?.data?.message || err?.message || 'Brevo delivery error';

    if (upstreamStatus === 401 || upstreamStatus === 535) {
      throw new ApiError(
        502,
        env.isProd
          ? 'Failed to deliver verification email. Please contact support.'
          : `Brevo authentication failed (${upstreamStatus}: ${upstreamMsg}). Check SMTP_USER / SMTP_PASS or BREVO_API_KEY in server/.env.`,
        'EMAIL_DELIVERY_FAILED'
      );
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
    textContent
  });
};

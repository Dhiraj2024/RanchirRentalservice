import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import axios from 'axios';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Otp, User } from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';

const TEST_DB = `ranchi_rental_test_phase2_${Date.now()}`;

describe('Phase 2 — Authentication & Security', () => {
  const app = createApp();
  let adminToken = '';
  let userToken = '';
  const adminEmail = 'admin@ranchirental.test';
  const userEmail = 'customer@ranchirental.test';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_phase2_suite';
    await connectDB(process.env.MONGO_URI || 'mongodb://localhost:27017', TEST_DB);
    await Promise.all(
      Object.values(mongoose.connection.models).map((m) => m.syncIndexes())
    );

    await createInitialAdmin({
      name: 'Ranchi Admin',
      email: adminEmail,
      mobile: '9876543210',
      password: 'AdminPass123'
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('public registration forces role=user even if role=admin is supplied', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Customer One',
      email: userEmail,
      mobile: '9876501234',
      password: 'UserPass123',
      confirmPassword: 'UserPass123',
      role: 'admin'
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('user');
    userToken = res.body.data.token;
  });

  it('public registration cannot register using reserved admin email', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Fake Admin',
      email: adminEmail,
      mobile: '9876501235',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('RESERVED_EMAIL');
  });

  it('customer cannot access Admin APIs (403)', async () => {
    const res = await request(app)
      .get('/api/admin/ping')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('admin can log in and access Admin APIs (200)', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: adminEmail,
      password: 'AdminPass123'
    });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.role).toBe('admin');
    adminToken = loginRes.body.data.token;

    const pingRes = await request(app)
      .get('/api/admin/ping')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(pingRes.status).toBe(200);
    expect(pingRes.body.success).toBe(true);
  });

  it('blocked user is rejected on authenticated endpoints', async () => {
    await User.updateOne({ email: userEmail }, { $set: { status: 'blocked' } });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${userToken}`);

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_BLOCKED');

    await User.updateOne({ email: userEmail }, { $set: { status: 'active' } });
  });

  it('Brevo OTP forgot password works for Admin, enforces cooldown/expiry/attempts, and invalidates OTP after reset', async () => {
    env.brevoApiKey = 'test-brevo-key';
    let capturedOtp = '';

    const brevoSpy = vi.spyOn(axios, 'post').mockImplementation(async (_url, payload) => {
      const match = String(payload.textContent).match(/\b(\d{6})\b/);
      if (match) capturedOtp = match[1];
      return { data: { messageId: 'mock-msg-id' } };
    });

    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: adminEmail });

    expect(forgotRes.status).toBe(200);
    expect(brevoSpy).toHaveBeenCalledTimes(1);
    expect(capturedOtp).toMatch(/^\d{6}$/);

    // Resend within 60s should trigger cooldown 429
    const resendRes = await request(app)
      .post('/api/auth/resend-otp')
      .send({ email: adminEmail });
    expect(resendRes.status).toBe(429);
    expect(resendRes.body.code).toBe('OTP_COOLDOWN');

    // Wrong OTP attempt
    const wrongVerify = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email: adminEmail, otp: capturedOtp === '000000' ? '111111' : '000000' });
    expect(wrongVerify.status).toBe(400);
    expect(wrongVerify.body.code).toBe('OTP_INCORRECT');

    // Correct OTP -> resetToken
    const okVerify = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email: adminEmail, otp: capturedOtp });
    expect(okVerify.status).toBe(200);
    const { resetToken } = okVerify.body.data;
    expect(resetToken).toBeTruthy();

    // Reset password
    const resetRes = await request(app).post('/api/auth/reset-password').send({
      email: adminEmail,
      resetToken,
      newPassword: 'AdminNewPass123',
      confirmPassword: 'AdminNewPass123'
    });
    expect(resetRes.status).toBe(200);

    // Reusing same resetToken must fail
    const reuseRes = await request(app).post('/api/auth/reset-password').send({
      email: adminEmail,
      resetToken,
      newPassword: 'AnotherPass123',
      confirmPassword: 'AnotherPass123'
    });
    expect(reuseRes.status).toBe(400);

    // Login with new password succeeds
    const loginNew = await request(app).post('/api/auth/login').send({
      email: adminEmail,
      password: 'AdminNewPass123'
    });
    expect(loginNew.status).toBe(200);
    adminToken = loginNew.body.data.token;

    // Expired OTP rejection check
    await Otp.updateMany({ email: adminEmail }, { $set: { consumed: true } });
    await request(app).post('/api/auth/forgot-password').send({ email: adminEmail });
    await Otp.updateMany(
      { email: adminEmail, consumed: false },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const expiredVerify = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email: adminEmail, otp: capturedOtp });
    expect(expiredVerify.status).toBe(400);
    expect(expiredVerify.body.code).toBe('OTP_EXPIRED');

    env.brevoApiKey = '';
  });

  it('customer profile update & password change work', async () => {
    const updateRes = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Customer Updated', mobile: '9876509999' });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.user.name).toBe('Customer Updated');

    const passRes = await request(app)
      .put('/api/users/me/password')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        currentPassword: 'UserPass123',
        newPassword: 'UserPass456',
        confirmPassword: 'UserPass456'
      });
    expect(passRes.status).toBe(200);
  });

  it('admin can securely change email via password + OTP', async () => {
    let capturedOtp = '';
    env.brevoApiKey = 'test-brevo-key';
    vi.spyOn(axios, 'post').mockImplementation(async (_url, payload) => {
      const match = String(payload.textContent).match(/\b(\d{6})\b/);
      if (match) capturedOtp = match[1];
      return { data: { messageId: 'mock-msg-id-2' } };
    });

    const reqRes = await request(app)
      .post('/api/admin/email-change/request')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        currentPassword: 'AdminNewPass123',
        newEmail: 'newadmin@ranchirental.test'
      });
    expect(reqRes.status).toBe(200);

    const confirmRes = await request(app)
      .post('/api/admin/email-change/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        newEmail: 'newadmin@ranchirental.test',
        otp: capturedOtp
      });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.email).toBe('newadmin@ranchirental.test');

    env.brevoApiKey = '';
  });
});

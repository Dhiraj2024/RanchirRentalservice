import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import axios from 'axios';
import nodemailer from 'nodemailer';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  Locality,
  Notification,
  Otp,
  Property,
  PropertyType,
  Review,
  SuitableFor,
  User
} from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { sendBrevoEmail } from '../src/services/email.service.js';

const TEST_DB = `ranchi_rental_test_req_${Date.now()}`;

describe('Client Change — Mobile Validation, Brevo OTP (No Console Fallback) & Admin Email Setup', () => {
  const app = createApp();
  let adminToken = '';
  let userToken = '';
  let localityId = '';
  let propertyTypeId = '';
  let suitableForId = '';

  const initialAdminEmail = 'admin.initial@ranchirental.test';
  const newAdminEmail = 'admin.updated@ranchirental.test';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_client_change_req';
    await connectDB(process.env.MONGO_URI || 'mongodb://localhost:27017', TEST_DB);
    await Promise.all(
      Object.values(mongoose.connection.models).map((m) => m.syncIndexes())
    );
    await seedMasterData();
    await createInitialAdmin({
      name: 'Ranchi Admin',
      email: initialAdminEmail,
      mobile: '9876543210',
      password: 'AdminPass123'
    });

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: initialAdminEmail,
      password: 'AdminPass123'
    });
    adminToken = adminLogin.body.data.token;

    const u = await request(app).post('/api/auth/register').send({
      name: 'Regular Customer',
      email: 'regular.user@ranchirental.test',
      mobile: '9876511223',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    userToken = u.body.data.token;

    const [loc, pt, sf] = await Promise.all([
      Locality.findOne(),
      PropertyType.findOne(),
      SuitableFor.findOne()
    ]);
    localityId = loc._id.toString();
    propertyTypeId = pt._id.toString();
    suitableForId = sf._id.toString();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    env.brevoApiKey = '';
    env.smtpUser = '';
    env.smtpPass = '';
    env.brevoSmtpLogin = '';
    env.isTest = true;
    env.isProd = false;
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('rejects mobile numbers with fewer or more than 10 digits or invalid Indian prefixes across endpoints', async () => {
    const badMobiles = ['987654321', '98765432101', '919876543210', '+919876543210', '5123456789', 'abc1234567'];

    for (const bad of badMobiles) {
      const regRes = await request(app).post('/api/auth/register').send({
        name: 'Bad Mobile User',
        email: `bad_${Math.random()}@test.com`,
        mobile: bad,
        password: 'UserPass123',
        confirmPassword: 'UserPass123'
      });
      expect(regRes.status).toBe(400);
      expect(regRes.body.code).toBe('VALIDATION_ERROR');

      const profRes = await request(app)
        .put('/api/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ name: 'Regular Customer', mobile: bad });
      expect(profRes.status).toBe(400);
      expect(profRes.body.code).toBe('VALIDATION_ERROR');

      const propRes = await request(app)
        .post('/api/admin/properties')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Test Mobile Property',
          locality: localityId,
          propertyType: propertyTypeId,
          suitableFor: [suitableForId],
          pricePerDay: 500,
          owner: { name: 'Owner Name', mobile: bad, profession: 'Uncle' }
        });
      expect(propRes.status).toBe(400);
      expect(propRes.body.code).toBe('VALIDATION_ERROR');

      const settingsRes = await request(app)
        .put('/api/admin/settings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ contact: { phone: bad, whatsapp: bad } });
      expect(settingsRes.status).toBe(400);
      expect(settingsRes.body.code).toBe('VALIDATION_ERROR');
    }

    // Valid 10-digit Indian mobile updates cleanly
    const validProf = await request(app)
      .put('/api/users/me')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Regular Customer', mobile: '6789012345' });
    expect(validProf.status).toBe(200);
  });

  it('never falls back to console OTP when Brevo is unconfigured or rejects auth in non-test modes', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const savedIsTest = env.isTest;
    const savedKey = env.brevoApiKey;

    try {
      env.isTest = false;
      env.brevoApiKey = '';

      await expect(
        sendBrevoEmail({
          to: 'test@example.com',
          subject: 'OTP',
          htmlContent: '<p>123456</p>',
          textContent: 'OTP 123456'
        })
      ).rejects.toMatchObject({ statusCode: 500, code: 'EMAIL_NOT_CONFIGURED' });

      env.brevoApiKey = 'xsmtpsib-bad-key';
      vi.spyOn(nodemailer, 'createTransport').mockReturnValue({
        sendMail: vi.fn().mockRejectedValue({
          responseCode: 535,
          message: 'Invalid login: 535 5.7.8 Authentication failed'
        })
      });

      await expect(
        sendBrevoEmail({
          to: 'test@example.com',
          subject: 'OTP',
          htmlContent: '<p>123456</p>',
          textContent: 'OTP 123456'
        })
      ).rejects.toMatchObject({ statusCode: 502, code: 'EMAIL_DELIVERY_FAILED' });

      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      env.isTest = savedIsTest;
      env.brevoApiKey = savedKey;
      vi.restoreAllMocks();
    }
  });

  it('prevents unauthorized users from changing admin email and verifies full Admin email change, DB update, logout & new login', async () => {
    // Unauthenticated & non-admin customers must be blocked
    const unauthReq = await request(app)
      .post('/api/admin/email-change/request')
      .send({ currentPassword: 'AdminPass123', newEmail: newAdminEmail });
    expect(unauthReq.status).toBe(401);

    const userReq = await request(app)
      .post('/api/admin/email-change/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ currentPassword: 'UserPass123', newEmail: newAdminEmail });
    expect(userReq.status).toBe(403);

    const userConfirm = await request(app)
      .post('/api/admin/email-change/confirm')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ newEmail: newAdminEmail, otp: '123456' });
    expect(userConfirm.status).toBe(403);

    // Wrong current password rejected
    const wrongPassReq = await request(app)
      .post('/api/admin/email-change/request')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ currentPassword: 'WrongPassword1', newEmail: newAdminEmail });
    expect(wrongPassReq.status).toBe(400);
    expect(wrongPassReq.body.code).toBe('INVALID_CURRENT_PASSWORD');

    // Valid request delivers OTP via Brevo
    let capturedOtp = '';
    env.brevoApiKey = 'xkeysib-test-rest-key';
    vi.spyOn(axios, 'post').mockImplementation(async (_url, payload) => {
      expect(payload.to[0].email).toBe(newAdminEmail);
      const match = String(payload.textContent).match(/\b(\d{6})\b/);
      if (match) capturedOtp = match[1];
      return { data: { messageId: 'admin-email-otp-1' } };
    });

    const reqRes = await request(app)
      .post('/api/admin/email-change/request')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ currentPassword: 'AdminPass123', newEmail: newAdminEmail });
    expect(reqRes.status).toBe(200);
    expect(capturedOtp).toMatch(/^\d{6}$/);

    // Wrong OTP rejected
    const badOtp = capturedOtp === '000000' ? '111111' : '000000';
    const badConfirm = await request(app)
      .post('/api/admin/email-change/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ newEmail: newAdminEmail, otp: badOtp });
    expect(badConfirm.status).toBe(400);
    expect(badConfirm.body.code).toBe('OTP_INCORRECT');

    // Correct OTP updates database email
    const okConfirm = await request(app)
      .post('/api/admin/email-change/confirm')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ newEmail: newAdminEmail, otp: capturedOtp });
    expect(okConfirm.status).toBe(200);
    expect(okConfirm.body.data.email).toBe(newAdminEmail);

    const dbAdmin = await User.findOne({ role: 'admin' }).lean();
    expect(dbAdmin.email).toBe(newAdminEmail);
    expect(dbAdmin.emailVerified).toBe(true);

    // Logout admin session
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(logoutRes.status).toBe(200);

    // Old token revoked after logout
    const revokedPing = await request(app)
      .get('/api/admin/ping')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(revokedPing.status).toBe(401);

    // Login with OLD email fails
    const oldLogin = await request(app).post('/api/auth/login').send({
      email: initialAdminEmail,
      password: 'AdminPass123'
    });
    expect(oldLogin.status).toBe(401);

    // Login with NEW email succeeds and retains admin privileges
    const newLogin = await request(app).post('/api/auth/login').send({
      email: newAdminEmail,
      password: 'AdminPass123'
    });
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.data.user.email).toBe(newAdminEmail);
    expect(newLogin.body.data.user.role).toBe('admin');

    const newPing = await request(app)
      .get('/api/admin/ping')
      .set('Authorization', `Bearer ${newLogin.body.data.token}`);
    expect(newPing.status).toBe(200);
    adminToken = newLogin.body.data.token;
  });

  it('hard-deletes customers and properties from MongoDB when deleted on Admin Panel', async () => {
    // 1. Register a disposable customer and create associated DB records
    const disposableEmail = 'disposable.cust@ranchirental.test';
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Disposable Customer',
      email: disposableEmail,
      mobile: '9876540001',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    expect(reg.status).toBe(201);
    const custId = reg.body.data.user.id;
    const custToken = reg.body.data.token;

    const propRes = await request(app)
      .post('/api/admin/properties')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Hard Delete Test Room',
        locality: localityId,
        propertyType: propertyTypeId,
        suitableFor: [suitableForId],
        pricePerDay: 600,
        owner: { name: 'Owner Test', mobile: '9876540002', profession: 'Uncle' }
      });
    expect(propRes.status).toBe(201);
    const propId = propRes.body.data._id;

    await Notification.create({
      recipientRole: 'user',
      user: custId,
      type: 'GENERAL',
      title: 'Welcome',
      message: 'Test notification'
    });
    await Review.create({
      user: custId,
      property: propId,
      rating: 5,
      comment: 'Great stay',
      status: 'APPROVED'
    });

    // 2. Delete customer from admin panel -> permanently removed from DB
    const delCust = await request(app)
      .delete(`/api/admin/customers/${custId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delCust.status).toBe(200);

    expect(await User.findById(custId)).toBeNull();
    expect(await Notification.countDocuments({ user: custId })).toBe(0);
    expect(await Otp.countDocuments({ email: disposableEmail })).toBe(0);
    expect(await Review.countDocuments({ user: custId })).toBe(0);

    const deletedMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${custToken}`);
    expect(deletedMe.status).toBe(401);

    // Email can now be registered again cleanly
    const reReg = await request(app).post('/api/auth/register').send({
      name: 'Re-registered Customer',
      email: disposableEmail,
      mobile: '9876540001',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    expect(reReg.status).toBe(201);

    // 3. Delete property from admin panel -> permanently removed from DB
    const delProp = await request(app)
      .delete(`/api/admin/properties/${propId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delProp.status).toBe(200);

    expect(await Property.findById(propId)).toBeNull();
    expect(await Review.countDocuments({ property: propId })).toBe(0);

    const getProp = await request(app).get(`/api/properties/${propId}`);
    expect(getProp.status).toBe(404);
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import nodemailer from 'nodemailer';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  Locality,
  Property,
  PropertyType,
  RoomBooking,
  SuitableFor,
  Visit,
  VisitPackage
} from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { getTodayIST } from '../src/utils/dateHelpers.js';

const TEST_DB = `ranchi_rental_test_cr_${Date.now()}`;

const addDays = (dateStr, days) => {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};

const binaryParser = (res, cb) => {
  res.setEncoding('binary');
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  res.on('end', () => {
    cb(null, Buffer.from(data, 'binary'));
  });
};

describe('Client Change Request — Online/Offline Visits & Bookings, Forgot Password, Backup & UTR Rules', () => {
  const app = createApp();
  let adminToken = '';
  let userToken = '';
  let userId = '';
  let prop1Id = '';
  let prop2Id = '';
  let pkg1Id = '';
  const today = getTodayIST();
  const futureStart = addDays(today, 5);
  const futureEnd = addDays(today, 6); // 2 inclusive days

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_cr_suite';
    await connectDB(process.env.MONGO_URI || 'mongodb://localhost:27017', TEST_DB);
    await Promise.all(
      Object.values(mongoose.connection.models).map((m) => m.syncIndexes())
    );
    await seedMasterData();
    await createInitialAdmin({
      name: 'Ranchi Admin',
      email: 'admin@ranchirental.test',
      mobile: '9876543210',
      password: 'AdminPass123'
    });

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@ranchirental.test',
      password: 'AdminPass123'
    });
    adminToken = adminLogin.body.data.token;

    const u = await request(app).post('/api/auth/register').send({
      name: 'Online Customer',
      email: 'onlinecust@ranchirental.test',
      mobile: '9876501111',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    userToken = u.body.data.token;
    userId = u.body.data.user.id;

    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();
    const sf = await SuitableFor.findOne();
    const pkg = await VisitPackage.findOne({ visitCount: 1 });
    pkg1Id = pkg._id.toString();

    const p1 = await Property.create({
      name: 'Lalpur Primary Stay',
      locality: loc._id,
      propertyType: pType._id,
      suitableFor: [sf._id],
      pricePerDay: 500,
      checkInTime: '6:00 AM',
      checkOutTime: '6:00 PM',
      owner: { name: 'Owner One', mobile: '9988771100', profession: 'Uncle' }
    });
    prop1Id = p1._id.toString();

    const p2 = await Property.create({
      name: 'Lalpur Annex Room',
      locality: loc._id,
      propertyType: pType._id,
      suitableFor: [sf._id],
      pricePerDay: 400,
      checkInTime: '7:00 AM',
      checkOutTime: '7:00 PM',
      owner: { name: 'Owner Two', mobile: '9988772200', profession: 'Madam' }
    });
    prop2Id = p2._id.toString();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('separates Online Visits and Offline Visits with User details & Additional Properties', async () => {
    // 1. Customer books Online Visit
    const holdRes = await request(app)
      .post('/api/visits/hold')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        propertyId: prop1Id,
        date: today,
        slot: 1,
        packageId: pkg1Id,
        customer: {
          name: 'Online Customer',
          mobile: '9876501111',
          profession: 'Student',
          peopleCount: 2
        }
      });
    expect(holdRes.status).toBe(201);

    // 2. Admin creates Offline Visit with Primary + Additional Property
    const offlineRes = await request(app)
      .post('/api/admin/visits/offline')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        propertyId: prop1Id,
        additionalPropertyIds: [prop2Id],
        date: today,
        slot: 2,
        status: 'APPROVED',
        customer: {
          name: 'Walk-in Visitor',
          email: 'walkin@example.com',
          mobile: '9876502222',
          profession: 'Job',
          peopleCount: 3,
          finalBookingAround: addDays(today, 4)
        },
        offlinePayment: {
          method: 'CASH',
          amount: 150,
          status: 'PAID'
        }
      });
    expect(offlineRes.status).toBe(201);
    expect(offlineRes.body.data.visitSource).toBe('OFFLINE');
    expect(offlineRes.body.data.additionalProperties.length).toBe(1);
    expect(offlineRes.body.data.additionalProperties[0].name).toBe('Lalpur Annex Room');

    // 3. Verify Online Visits query excludes Offline and includes User details
    const onlineList = await request(app)
      .get('/api/admin/visits?source=ONLINE')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(onlineList.status).toBe(200);
    expect(onlineList.body.data.length).toBe(1);
    expect(onlineList.body.data[0].user.email).toBe('onlinecust@ranchirental.test');
    expect(onlineList.body.data[0].property.name).toBe('Lalpur Primary Stay');

    // 4. Verify Offline Visits query returns only Offline visits
    const offlineList = await request(app)
      .get('/api/admin/visits?source=OFFLINE')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(offlineList.status).toBe(200);
    expect(offlineList.body.data.length).toBe(1);
    expect(offlineList.body.data[0].customer.name).toBe('Walk-in Visitor');
    expect(offlineList.body.data[0].additionalProperties[0].name).toBe('Lalpur Annex Room');
  });

  it('separates Online Bookings and Offline Bookings with Additional Properties and overlap locking', async () => {
    // 1. Customer places Online Booking
    const onlineBkg = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        propertyId: prop1Id,
        checkIn: addDays(today, 10),
        checkOut: addDays(today, 11)
      });
    expect(onlineBkg.status).toBe(201);

    // 2. Admin creates Offline Booking with Primary (500) + Additional Property (400) for 2 days => 1800
    const offlineBkg = await request(app)
      .post('/api/admin/bookings/offline')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        propertyId: prop1Id,
        additionalPropertyIds: [prop2Id],
        checkIn: futureStart,
        checkOut: futureEnd,
        status: 'BOOKED',
        customer: {
          name: 'Direct Phone Guest',
          email: 'directguest@example.com',
          mobile: '9876503333',
          peopleCount: 4
        },
        offlinePayment: {
          method: 'CASH',
          amountPaid: 1800,
          status: 'PAID',
          reference: 'CASH-101'
        }
      });
    expect(offlineBkg.status).toBe(201);
    expect(offlineBkg.body.data.bookingSource).toBe('OFFLINE');
    expect(offlineBkg.body.data.totalAmount).toBe(1800);
    expect(offlineBkg.body.data.additionalProperties.length).toBe(1);

    // 3. Offline BOOKED booking locks additional property dates against overlapping customer quote
    const overlapQuote = await request(app)
      .post('/api/bookings/quote')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        propertyId: prop2Id,
        checkIn: futureStart,
        checkOut: futureEnd
      });
    expect(overlapQuote.status).toBe(409);
    expect(overlapQuote.body.code).toBe('DATES_ALREADY_BOOKED');

    // 4. Online vs Offline admin lists remain distinct
    const onlineRes = await request(app)
      .get('/api/admin/bookings?source=ONLINE')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(onlineRes.body.data.length).toBe(1);
    expect(onlineRes.body.data[0].user.email).toBe('onlinecust@ranchirental.test');

    const offlineRes = await request(app)
      .get('/api/admin/bookings?source=OFFLINE')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(offlineRes.body.data.length).toBe(1);
    expect(offlineRes.body.data[0].customer.name).toBe('Direct Phone Guest');
    expect(offlineRes.body.data[0].additionalProperties[0].name).toBe('Lalpur Annex Room');
  });

  it('removes duplicate UTR override endpoint while keeping duplicate UTR protection intact', async () => {
    const overrideRes = await request(app)
      .patch('/api/admin/payments/visit/000000000000000000000000/resolve-duplicate-utr')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ utr: '123456789012', reason: 'Should not exist' });

    expect(overrideRes.status).toBe(404);
  });

  it('handles Brevo xsmtpsib- SMTP keys in Forgot Password without returning 401', async () => {
    env.brevoApiKey = 'xsmtpsib-mock-smtp-key';
    let capturedOtp = '';

    const sendMailMock = vi.fn(async (mail) => {
      const m = String(mail.text).match(/\b(\d{6})\b/);
      if (m) capturedOtp = m[1];
      return { messageId: 'smtp-mock-1' };
    });

    vi.spyOn(nodemailer, 'createTransport').mockReturnValue({
      sendMail: sendMailMock
    });

    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'onlinecust@ranchirental.test' });
    expect(forgotRes.status).toBe(200);
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(capturedOtp).toMatch(/^\d{6}$/);

    const verifyRes = await request(app)
      .post('/api/auth/verify-otp')
      .send({ email: 'onlinecust@ranchirental.test', otp: capturedOtp });
    expect(verifyRes.status).toBe(200);

    const resetRes = await request(app).post('/api/auth/reset-password').send({
      email: 'onlinecust@ranchirental.test',
      resetToken: verifyRes.body.data.resetToken,
      newPassword: 'UserNewPass123',
      confirmPassword: 'UserNewPass123'
    });
    expect(resetRes.status).toBe(200);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'onlinecust@ranchirental.test',
      password: 'UserNewPass123'
    });
    expect(loginRes.status).toBe(200);

    env.brevoApiKey = '';
  });

  it('exports Complete Application Backup cleanly in JSON, XLSX, and CSV preserving online/offline data', async () => {
    const jsonRes = await request(app)
      .get('/api/admin/reports/export?type=complete&format=json&range=all')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(jsonRes.status).toBe(200);
    const parsed = JSON.parse(jsonRes.text);
    expect(parsed.metadata.counts.onlineVisits).toBe(1);
    expect(parsed.metadata.counts.offlineVisits).toBe(1);
    expect(parsed.metadata.counts.onlineBookings).toBe(1);
    expect(parsed.metadata.counts.offlineBookings).toBe(1);
    expect(parsed.collections.users.every((u) => u.passwordHash === undefined)).toBe(true);

    const xlsxRes = await request(app)
      .get('/api/admin/reports/export?type=complete&format=xlsx&range=all')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(xlsxRes.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxRes.body);
    expect(wb.getWorksheet('overview')).toBeTruthy();
    expect(wb.getWorksheet('master-data')).toBeTruthy();
    expect(wb.getWorksheet('visits')).toBeTruthy();
    expect(wb.getWorksheet('bookings')).toBeTruthy();

    const csvRes = await request(app)
      .get('/api/admin/reports/export?type=complete&format=csv&range=all')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('=== VISITS');
    expect(csvRes.text).toContain('Walk-in Visitor');
    expect(csvRes.text).toContain('Direct Phone Guest');
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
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

const TEST_DB = `ranchi_rental_test_phase6_${Date.now()}`;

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

describe('Phase 6 — Dashboards, Reviews, Notifications & Backup/Excel Reports', () => {
  const app = createApp();
  let adminToken = '';
  let userToken = '';
  let userId = '';
  let propertyId = '';
  let bookedId = '';
  let completedVisitId = '';
  const today = getTodayIST();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_phase6_suite';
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
      name: 'Reviewer User',
      email: 'reviewer@ranchirental.test',
      mobile: '9876500099',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    userToken = u.body.data.token;
    userId = u.body.data.user.id;

    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();
    const sf = await SuitableFor.findOne();
    const pkg = await VisitPackage.findOne({ visitCount: 1 });

    const prop = await Property.create({
      name: 'Morabadi Garden Flat',
      locality: loc._id,
      propertyType: pType._id,
      suitableFor: [sf._id],
      pricePerDay: 600,
      checkInTime: '7:00 AM',
      checkOutTime: '7:00 PM',
      owner: { name: 'Owner M', mobile: '9988001122', profession: 'Job' }
    });
    propertyId = prop._id.toString();

    const booking = await RoomBooking.create({
      code: 'BKG-TEST01',
      user: userId,
      property: propertyId,
      checkIn: today,
      checkOut: today,
      days: 1,
      pricePerDay: 600,
      totalAmount: 600,
      checkInTime: '7:00 AM',
      checkOutTime: '7:00 PM',
      status: 'BOOKED',
      confirmedAt: new Date()
    });
    bookedId = booking._id.toString();

    const visit = await Visit.create({
      code: 'VIS-TEST01',
      user: userId,
      property: propertyId,
      package: pkg._id,
      date: today,
      slot: 1,
      slotLabel: '9 AM – 10 AM',
      status: 'COMPLETED',
      customer: { name: 'Reviewer User', mobile: '9876500099', profession: 'Job', peopleCount: 1 }
    });
    completedVisitId = visit._id.toString();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('allows one review per eligible booking/visit, supports moderation & featuring', async () => {
    const rev1 = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ bookingId: bookedId, rating: 5, comment: 'Clean and peaceful room!' });
    expect(rev1.status).toBe(201);
    const reviewId = rev1.body.data._id;

    // Duplicate review for same booking blocked
    const dup = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ bookingId: bookedId, rating: 4, comment: 'Trying duplicate' });
    expect(dup.status).toBe(409);

    // Completed visit can be reviewed separately
    const revVisit = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ visitId: completedVisitId, rating: 5, comment: 'Smooth guided visit!' });
    expect(revVisit.status).toBe(201);

    // Admin approves and features first review
    await request(app)
      .patch(`/api/admin/reviews/${reviewId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await request(app)
      .patch(`/api/admin/reviews/${reviewId}/feature`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const featuredRes = await request(app).get('/api/reviews/featured');
    expect(featuredRes.status).toBe(200);
    expect(featuredRes.body.data.length).toBe(1);
    expect(featuredRes.body.data[0].comment).toBe('Clean and peaceful room!');
  });

  it('serves Admin KPI stats, customer management, and persistent notifications', async () => {
    const statsRes = await request(app)
      .get('/api/admin/dashboard/stats')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.totalCustomers).toBe(1);
    expect(statsRes.body.data.totalProperties).toBe(1);
    expect(statsRes.body.data.totalRoomBookings).toBe(1);

    const custRes = await request(app)
      .get('/api/admin/customers')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(custRes.status).toBe(200);
    expect(custRes.body.data[0].visitCount).toBe(1);
    expect(custRes.body.data[0].bookingCount).toBe(1);

    const histRes = await request(app)
      .get(`/api/admin/customers/${userId}/history`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(histRes.status).toBe(200);
    expect(histRes.body.data.bookings.length).toBe(1);

    const adminNotifRes = await request(app)
      .get('/api/admin/notifications')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminNotifRes.status).toBe(200);
    expect(adminNotifRes.body.data.length).toBeGreaterThan(0);

    const firstNotifId = adminNotifRes.body.data[0]._id;
    const handledRes = await request(app)
      .patch(`/api/admin/notifications/${firstNotifId}/handled`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(handledRes.status).toBe(200);
    expect(handledRes.body.data.handledAt).toBeTruthy();
  });

  it('exports valid CSV, XLSX (Excel-readable), and sanitized JSON complete backups for Admin only', async () => {
    // Non-admin blocked
    await request(app)
      .get('/api/admin/reports/export?type=bookings&format=xlsx')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    // CSV with UTF-8 BOM
    const csvRes = await request(app)
      .get('/api/admin/reports/export?type=bookings&format=csv&range=all')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-disposition']).toMatch(/bookings_.*\.csv/);
    expect(csvRes.text).toContain('BKG-TEST01');
    expect(csvRes.text).toContain('Morabadi Garden Flat');

    // XLSX readable by ExcelJS
    const xlsxRes = await request(app)
      .get('/api/admin/reports/export?type=complete&format=xlsx&range=all')
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(xlsxRes.status).toBe(200);
    expect(xlsxRes.headers['content-disposition']).toMatch(/complete_backup_.*\.xlsx/);

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(xlsxRes.body);
    const bookingsSheet = workbook.getWorksheet('bookings');
    expect(bookingsSheet).toBeTruthy();
    expect(bookingsSheet.rowCount).toBeGreaterThanOrEqual(2);

    // JSON Complete Backup excludes passwordHash
    const jsonRes = await request(app)
      .get('/api/admin/reports/export?type=complete&format=json&range=all')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(jsonRes.status).toBe(200);
    const parsed = JSON.parse(jsonRes.text);
    expect(parsed.collections.users.length).toBeGreaterThanOrEqual(2);
    expect(parsed.collections.users[0].passwordHash).toBeUndefined();
    expect(parsed.collections.bookings.length).toBe(1);
  });
});

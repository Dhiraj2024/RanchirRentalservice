import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  Amenity,
  Locality,
  Property,
  PropertyType,
  Refund,
  RoomBooking,
  RoomPayment,
  SuitableFor,
  Visit,
  VisitPackage,
  VisitPayment
} from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { getTodayIST } from '../src/utils/dateHelpers.js';

const TEST_DB = `ranchi_rental_test_dates_${Date.now()}`;

const shiftDays = (dateStr, delta) => {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
};

describe('Admin Date Filters (Today & Custom Date) and Property Share Fields', () => {
  const app = createApp();
  let adminToken = '';
  let userId = '';
  let propId = '';
  let pkgId = '';

  const today = getTodayIST();
  const yesterday = shiftDays(today, -1);
  const tomorrow = shiftDays(today, 1);
  const nextWeek = shiftDays(today, 7);

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_date_filters';
    await connectDB(process.env.MONGO_URI || 'mongodb://localhost:27017', TEST_DB);
    await Promise.all(
      Object.values(mongoose.connection.models).map((m) => m.syncIndexes())
    );
    await seedMasterData();
    await createInitialAdmin({
      name: 'Filter Admin',
      email: 'filteradmin@ranchirental.test',
      mobile: '9876543219',
      password: 'AdminPass123'
    });

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: 'filteradmin@ranchirental.test',
      password: 'AdminPass123'
    });
    adminToken = adminLogin.body.data.token;

    const u = await request(app).post('/api/auth/register').send({
      name: 'Filter Customer',
      email: 'filtercust@ranchirental.test',
      mobile: '9876502222',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    userId = u.body.data.user.id;

    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();
    const sf = await SuitableFor.findOne();
    const am = await Amenity.findOne();
    const pkg = await VisitPackage.findOne({ visitCount: 1 });
    pkgId = pkg._id.toString();

    const p = await Property.create({
      name: 'Sunset Residency Room',
      locality: loc._id,
      propertyType: pType._id,
      suitableFor: sf ? [sf._id] : [],
      amenities: am ? [am._id] : [],
      pricePerDay: 550,
      checkInTime: '8:00 AM',
      checkOutTime: '8:00 PM',
      availabilityStatus: 'AVAILABLE',
      owner: { name: 'Secret Owner', mobile: '9999900000', profession: 'Sir' }
    });
    propId = p._id.toString();

    // Create Online & Offline Visits for today and tomorrow
    await Visit.create([
      {
        code: 'VIS-ON-TODAY',
        visitSource: 'ONLINE',
        user: userId,
        property: propId,
        properties: [propId],
        date: today,
        slot: 1,
        slotLabel: '9 AM – 10 AM',
        status: 'APPROVED',
        customer: {
          name: 'Online Today',
          email: 'on@test.com',
          mobile: '9876502222',
          profession: 'Student',
          peopleCount: 1
        }
      },
      {
        code: 'VIS-ON-TOMORROW',
        visitSource: 'ONLINE',
        user: userId,
        property: propId,
        properties: [propId],
        date: tomorrow,
        slot: 2,
        slotLabel: '10 AM – 11 AM',
        status: 'APPROVED',
        customer: {
          name: 'Online Tomorrow',
          email: 'on2@test.com',
          mobile: '9876502222',
          profession: 'Student',
          peopleCount: 1
        }
      },
      {
        code: 'VIS-OFF-TODAY',
        visitSource: 'OFFLINE',
        property: propId,
        properties: [propId],
        date: today,
        slot: 3,
        slotLabel: '11 AM – 12 PM',
        status: 'APPROVED',
        customer: {
          name: 'Offline Today',
          mobile: '9876503333',
          profession: 'Working',
          peopleCount: 1
        }
      },
      {
        code: 'VIS-OFF-TOMORROW',
        visitSource: 'OFFLINE',
        property: propId,
        properties: [propId],
        date: tomorrow,
        slot: 4,
        slotLabel: '12 PM – 1 PM',
        status: 'APPROVED',
        customer: {
          name: 'Offline Tomorrow',
          mobile: '9876504444',
          profession: 'Working',
          peopleCount: 2
        }
      }
    ]);

    // Bookings: created today vs created yesterday (and future check-in)
    const bToday = await RoomBooking.create({
      code: 'RB-ON-TODAY',
      bookingSource: 'ONLINE',
      user: userId,
      property: propId,
      checkIn: nextWeek,
      checkOut: nextWeek,
      checkInTime: '8:00 AM',
      checkOutTime: '8:00 PM',
      days: 1,
      pricePerDay: 550,
      totalAmount: 550,
      status: 'BOOKED',
      customer: { name: 'Online Booking Today', mobile: '9876502222' }
    });

    const bYesterday = await RoomBooking.create({
      code: 'RB-ON-YESTERDAY',
      bookingSource: 'ONLINE',
      user: userId,
      property: propId,
      checkIn: yesterday,
      checkOut: yesterday,
      checkInTime: '8:00 AM',
      checkOutTime: '8:00 PM',
      days: 1,
      pricePerDay: 550,
      totalAmount: 550,
      status: 'BOOKED',
      customer: { name: 'Online Booking Yesterday', mobile: '9876502222' }
    });
    await RoomBooking.collection.updateOne(
      { _id: bYesterday._id },
      { $set: { createdAt: new Date(`${yesterday}T10:00:00+05:30`) } }
    );

    await RoomBooking.create({
      code: 'RB-OFF-TODAY',
      bookingSource: 'OFFLINE',
      property: propId,
      checkIn: today,
      checkOut: today,
      checkInTime: '8:00 AM',
      checkOutTime: '8:00 PM',
      days: 1,
      pricePerDay: 550,
      totalAmount: 550,
      status: 'BOOKED',
      customer: { name: 'Offline Booking Today', mobile: '9876505555' }
    });

    const bOffYest = await RoomBooking.create({
      code: 'RB-OFF-YESTERDAY',
      bookingSource: 'OFFLINE',
      property: propId,
      checkIn: yesterday,
      checkOut: yesterday,
      checkInTime: '8:00 AM',
      checkOutTime: '8:00 PM',
      days: 1,
      pricePerDay: 550,
      totalAmount: 550,
      status: 'BOOKED',
      customer: { name: 'Offline Booking Yesterday', mobile: '9876506666' }
    });
    await RoomBooking.collection.updateOne(
      { _id: bOffYest._id },
      { $set: { createdAt: new Date(`${yesterday}T11:00:00+05:30`) } }
    );

    // Visit payments, room payments & refunds for today vs yesterday
    await VisitPayment.create({
      code: 'VP-TODAY',
      user: userId,
      package: pkgId,
      packageName: 'Single Visit',
      visitCount: 1,
      totalAmount: 99,
      finalAmount: 99,
      utr: '123456789012',
      status: 'PENDING',
      submittedAt: new Date(`${today}T12:00:00+05:30`)
    });
    const vpYest = await VisitPayment.create({
      code: 'VP-YEST',
      user: userId,
      package: pkgId,
      packageName: 'Single Visit',
      visitCount: 1,
      totalAmount: 99,
      finalAmount: 99,
      utr: '123456789013',
      status: 'PENDING',
      submittedAt: new Date(`${yesterday}T12:00:00+05:30`)
    });
    await VisitPayment.collection.updateOne(
      { _id: vpYest._id },
      { $set: { createdAt: new Date(`${yesterday}T12:00:00+05:30`) } }
    );

    const rpToday = await RoomPayment.create({
      code: 'RP-TODAY',
      user: userId,
      property: propId,
      booking: bToday._id,
      propertyName: 'Sunset Residency Room',
      checkIn: nextWeek,
      checkOut: nextWeek,
      pricePerDay: 550,
      days: 1,
      totalAmount: 550,
      utr: '223456789012',
      status: 'PENDING',
      submittedAt: new Date(`${today}T13:00:00+05:30`)
    });
    const rpYest = await RoomPayment.create({
      code: 'RP-YEST',
      user: userId,
      property: propId,
      booking: bYesterday._id,
      propertyName: 'Sunset Residency Room',
      checkIn: yesterday,
      checkOut: yesterday,
      pricePerDay: 550,
      days: 1,
      totalAmount: 550,
      utr: '223456789013',
      status: 'PENDING',
      submittedAt: new Date(`${yesterday}T13:00:00+05:30`)
    });
    await RoomPayment.collection.updateOne(
      { _id: rpYest._id },
      { $set: { createdAt: new Date(`${yesterday}T13:00:00+05:30`) } }
    );

    await Refund.create({
      code: 'REF-TODAY',
      type: 'ROOM',
      paymentId: rpToday._id,
      bookingId: bToday._id,
      user: userId,
      amount: 550,
      reason: 'CANCELLATION',
      status: 'REQUIRED'
    });
    const refYest = await Refund.create({
      code: 'REF-YEST',
      type: 'ROOM',
      paymentId: rpYest._id,
      bookingId: bYesterday._id,
      user: userId,
      amount: 550,
      reason: 'CANCELLATION',
      status: 'REQUIRED'
    });
    await Refund.collection.updateOne(
      { _id: refYest._id },
      { $set: { createdAt: new Date(`${yesterday}T14:00:00+05:30`) } }
    );
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('filters Property Visits (ONLINE) and Offline Visits (OFFLINE) by Today and Custom Date', async () => {
    const onlineToday = await request(app)
      .get(`/api/admin/visits?source=ONLINE&date=${today}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(onlineToday.status).toBe(200);
    expect(onlineToday.body.data.map((v) => v.code)).toEqual(['VIS-ON-TODAY']);

    const onlineTomorrow = await request(app)
      .get(`/api/admin/visits?source=ONLINE&date=${tomorrow}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(onlineTomorrow.status).toBe(200);
    expect(onlineTomorrow.body.data.map((v) => v.code)).toEqual(['VIS-ON-TOMORROW']);

    const offlineToday = await request(app)
      .get('/api/admin/visits?source=OFFLINE&date=today')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(offlineToday.status).toBe(200);
    expect(offlineToday.body.data.map((v) => v.code)).toEqual(['VIS-OFF-TODAY']);

    const offlineTomorrow = await request(app)
      .get(`/api/admin/visits?source=OFFLINE&date=${tomorrow}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(offlineTomorrow.status).toBe(200);
    expect(offlineTomorrow.body.data.map((v) => v.code)).toEqual(['VIS-OFF-TOMORROW']);
  });

  it('filters Online Bookings and Offline Bookings by Today and Custom Date', async () => {
    const onlineToday = await request(app)
      .get(`/api/admin/bookings?source=ONLINE&date=${today}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(onlineToday.status).toBe(200);
    expect(onlineToday.body.data.map((b) => b.code)).toEqual(['RB-ON-TODAY']);

    const onlineNextWeek = await request(app)
      .get(`/api/admin/bookings?source=ONLINE&date=${nextWeek}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(onlineNextWeek.status).toBe(200);
    expect(onlineNextWeek.body.data.map((b) => b.code)).toEqual(['RB-ON-TODAY']);

    const onlineYest = await request(app)
      .get(`/api/admin/bookings?source=ONLINE&date=${yesterday}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(onlineYest.status).toBe(200);
    expect(onlineYest.body.data.map((b) => b.code)).toEqual(['RB-ON-YESTERDAY']);

    const offlineToday = await request(app)
      .get('/api/admin/bookings?source=OFFLINE&date=today')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(offlineToday.status).toBe(200);
    expect(offlineToday.body.data.map((b) => b.code)).toEqual(['RB-OFF-TODAY']);

    const offlineYest = await request(app)
      .get(`/api/admin/bookings?source=OFFLINE&date=${yesterday}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(offlineYest.status).toBe(200);
    expect(offlineYest.body.data.map((b) => b.code)).toEqual(['RB-OFF-YESTERDAY']);
  });

  it('filters Payment Verification (visit payments, room payments, and refunds) by date', async () => {
    const vpToday = await request(app)
      .get(`/api/admin/payments/visit?date=${today}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(vpToday.status).toBe(200);
    expect(vpToday.body.data.map((p) => p.code)).toEqual(['VP-TODAY']);

    const vpYest = await request(app)
      .get(`/api/admin/payments/visit?date=${yesterday}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(vpYest.status).toBe(200);
    expect(vpYest.body.data.map((p) => p.code)).toEqual(['VP-YEST']);

    const rpToday = await request(app)
      .get('/api/admin/payments/room?date=today')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rpToday.status).toBe(200);
    expect(rpToday.body.data.map((p) => p.code)).toEqual(['RP-TODAY']);

    const rpYest = await request(app)
      .get(`/api/admin/payments/room?date=${yesterday}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rpYest.status).toBe(200);
    expect(rpYest.body.data.map((p) => p.code)).toEqual(['RP-YEST']);

    const refToday = await request(app)
      .get(`/api/admin/refunds?date=${today}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(refToday.status).toBe(200);
    expect(refToday.body.data.map((r) => r.code)).toEqual(['REF-TODAY']);

    const refYest = await request(app)
      .get(`/api/admin/refunds?date=${yesterday}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(refYest.status).toBe(200);
    expect(refYest.body.data.map((r) => r.code)).toEqual(['REF-YEST']);
  });

  it('rejects malformed date query params across admin filter endpoints', async () => {
    for (const url of [
      '/api/admin/visits?date=bad-date',
      '/api/admin/bookings?date=bad-date',
      '/api/admin/payments/visit?date=bad-date',
      '/api/admin/payments/room?date=bad-date',
      '/api/admin/refunds?date=bad-date'
    ]) {
      const res = await request(app)
        .get(url)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('INVALID_DATE');
    }
  });

  it('returns all 9 selectable property share fields without exposing owner details', async () => {
    const res = await request(app)
      .post('/api/admin/properties/share-links')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ propertyIds: [propId] });

    expect(res.status).toBe(200);
    const item = res.body.data[0];
    expect(item.name).toBe('Sunset Residency Room');
    expect(typeof item.locality).toBe('string');
    expect(typeof item.propertyType).toBe('string');
    expect(Array.isArray(item.suitableFor)).toBe(true);
    expect(Array.isArray(item.amenities)).toBe(true);
    expect(item.pricePerDay).toBe(550);
    expect(item.checkInTime).toBe('8:00 AM');
    expect(item.checkOutTime).toBe('8:00 PM');
    expect(item.availabilityStatus).toBe('AVAILABLE');
    expect(item.url).toContain(propId);
    expect(item.owner).toBeUndefined();
  });
});

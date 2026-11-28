import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  Locality,
  Property,
  PropertyType,
  RoomBooking,
  SuitableFor
} from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { getTodayIST } from '../src/utils/dateHelpers.js';

const TEST_DB = `ranchi_rental_test_phase5_${Date.now()}`;

const addDays = (dateStr, days) => {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};

describe('Phase 5 — Room Bookings, Overlap Guard, Refunds & PDF/TXT', () => {
  const app = createApp();
  let adminToken = '';
  let userAToken = '';
  let userBToken = '';
  let propertyId = '';
  const today = getTodayIST();
  const d1 = addDays(today, 2);
  const d2 = addDays(today, 4); // 3 inclusive days @ 500 = 1500
  const dOverlapStart = addDays(today, 3);
  const dOverlapEnd = addDays(today, 5);

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_phase5_suite';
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

    const uA = await request(app).post('/api/auth/register').send({
      name: 'Customer A',
      email: 'a@ranchirental.test',
      mobile: '9876500011',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    userAToken = uA.body.data.token;

    const uB = await request(app).post('/api/auth/register').send({
      name: 'Customer B',
      email: 'b@ranchirental.test',
      mobile: '9876500012',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    userBToken = uB.body.data.token;

    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();
    const sf = await SuitableFor.findOne();

    const prop = await Property.create({
      name: 'Bariatu Royal Room',
      locality: loc._id,
      propertyType: pType._id,
      suitableFor: [sf._id],
      pricePerDay: 500,
      checkInTime: '6:00 AM',
      checkOutTime: '6:00 PM',
      owner: { name: 'Owner B', mobile: '9988770011', profession: 'Madam' }
    });
    propertyId = prop._id.toString();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('prevents overlapping confirmed bookings, triggers REFUND_REQUIRED, blocks pending PDF/TXT, generates BOOKED PDF/TXT, and preserves cancelled history', async () => {
    // Customer A creates booking (backend computes 3 days * 500 = 1500 even if frontend sends fake price)
    const bARes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ propertyId, checkIn: d1, checkOut: d2, totalAmount: 1 });
    expect(bARes.status).toBe(201);
    const bookingA = bARes.body.data.booking;
    expect(bookingA.days).toBe(3);
    expect(bookingA.totalAmount).toBe(1500);

    // Pending booking cannot download confirmation PDF or TXT
    const pendingPdf = await request(app)
      .get(`/api/bookings/${bookingA._id}/confirmation.pdf`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(pendingPdf.status).toBe(400);
    expect(pendingPdf.body.code).toBe('CONFIRMATION_NOT_AVAILABLE');

    // Customer B creates overlapping booking before A is confirmed
    const bBRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ propertyId, checkIn: dOverlapStart, checkOut: dOverlapEnd });
    expect(bBRes.status).toBe(201);
    const bookingB = bBRes.body.data.booking;

    // Customer B cannot read Customer A's booking history
    const crossRead = await request(app)
      .get(`/api/bookings/${bookingA._id}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(crossRead.status).toBe(404);

    // Both submit 12-digit UTRs
    const payARes = await request(app)
      .post(`/api/bookings/${bookingA._id}/payment`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ utr: '111122223333' });
    expect(payARes.status).toBe(200);
    const paymentAId = payARes.body.data.payment._id;

    const payBRes = await request(app)
      .post(`/api/bookings/${bookingB._id}/payment`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ utr: '444455556666' });
    expect(payBRes.status).toBe(200);
    const paymentBId = payBRes.body.data.payment._id;

    // Admin approves Customer A -> BOOKED
    const approveA = await request(app)
      .patch(`/api/admin/payments/room/${paymentAId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveA.status).toBe(200);
    expect(approveA.body.data.booking.status).toBe('BOOKED');

    // Customer A can now download PDF and TXT confirmation certificates
    const pdfRes = await request(app)
      .get(`/api/bookings/${bookingA._id}/confirmation.pdf`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.toString('utf8', 0, 5)).toBe('%PDF-');

    const txtRes = await request(app)
      .get(`/api/bookings/${bookingA._id}/confirmation.txt`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(txtRes.status).toBe(200);
    expect(txtRes.text).toContain(bookingA.code);
    expect(txtRes.text).toContain('Bariatu Royal Room');

    // Admin tries to approve Customer B -> 409 PROPERTY_ALREADY_BOOKED + REFUND_REQUIRED
    const approveB = await request(app)
      .patch(`/api/admin/payments/room/${paymentBId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveB.status).toBe(409);
    expect(approveB.body.code).toBe('PROPERTY_ALREADY_BOOKED');
    expect(approveB.body.data.payment.status).toBe('REFUND_REQUIRED');
    expect(approveB.body.data.booking.status).toBe('REJECTED');
    const refundId = approveB.body.data.refund._id;

    // Refund-required booking cannot become confirmed
    const retryApproveB = await request(app)
      .patch(`/api/admin/payments/room/${paymentBId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(retryApproveB.status).toBe(409);

    // Admin initiates and completes refund manually
    const initRefund = await request(app)
      .patch(`/api/admin/refunds/${refundId}/initiate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ refundReference: 'UPI-REF-9001', notes: 'Initiated via SBI' });
    expect(initRefund.status).toBe(200);
    expect(initRefund.body.data.status).toBe('PENDING');

    const compRefund = await request(app)
      .patch(`/api/admin/refunds/${refundId}/complete`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(compRefund.status).toBe(200);
    expect(compRefund.body.data.status).toBe('REFUNDED');

    // Customer A requests cancellation -> Admin approves -> history preserved & dates freed
    const cancelReq = await request(app)
      .post(`/api/bookings/${bookingA._id}/cancel`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ reason: 'Travel postponed' });
    expect(cancelReq.status).toBe(200);
    expect(cancelReq.body.data.status).toBe('CANCEL_REQUESTED');

    const decideCancel = await request(app)
      .patch(`/api/admin/bookings/${bookingA._id}/cancellation`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'APPROVED', createRefund: true, adminNote: 'Approved' });
    expect(decideCancel.status).toBe(200);
    expect(decideCancel.body.data.booking.status).toBe('CANCELLED');

    const persistedBooking = await RoomBooking.findById(bookingA._id);
    expect(persistedBooking).not.toBeNull();
    expect(persistedBooking.status).toBe('CANCELLED');
  });
});

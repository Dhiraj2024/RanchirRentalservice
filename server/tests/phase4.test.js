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
  SuitableFor,
  Visit,
  VisitPackage,
  VisitPayment
} from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { expireExpiredVisitHolds } from '../src/jobs/expireVisitHolds.job.js';
import { getTodayIST } from '../src/utils/dateHelpers.js';

const TEST_DB = `ranchi_rental_test_phase4_${Date.now()}`;

describe('Phase 4 — Visits, 15-Min Slot Hold, Packages & UTR Verification', () => {
  const app = createApp();
  let adminToken = '';
  let user1Token = '';
  let user2Token = '';
  let user1Id = '';
  let propertyId = '';
  let pkg1Id = '';
  const today = getTodayIST();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_phase4_suite';
    env.adminUpiId = 'ranchi@upi';
    env.adminUpiName = 'Ranchi Rental Service';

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

    const u1 = await request(app).post('/api/auth/register').send({
      name: 'Visitor One',
      email: 'v1@ranchirental.test',
      mobile: '9876500001',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    user1Token = u1.body.data.token;
    user1Id = u1.body.data.user.id;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Visitor Two',
      email: 'v2@ranchirental.test',
      mobile: '9876500002',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    user2Token = u2.body.data.token;

    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();
    const sf = await SuitableFor.findOne();
    const pkg = await VisitPackage.findOne({ visitCount: 1 });
    pkg1Id = pkg._id.toString();

    const prop = await Property.create({
      name: 'Kokar Comfort Room',
      locality: loc._id,
      propertyType: pType._id,
      suitableFor: [sf._id],
      pricePerDay: 450,
      checkInTime: '6:00 AM',
      checkOutTime: '6:00 PM',
      owner: { name: 'Owner K', mobile: '9988776655', profession: 'Uncle' }
    });
    propertyId = prop._id.toString();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('rejects past visit dates and returns public UPI details', async () => {
    const upiRes = await request(app).get('/api/payments/upi-details');
    expect(upiRes.status).toBe(200);
    expect(upiRes.body.data).toEqual({
      upiId: 'ranchi@upi',
      upiName: 'Ranchi Rental Service'
    });

    const pastRes = await request(app)
      .post('/api/visits/hold')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        propertyId,
        date: '2020-01-01',
        slot: 1,
        packageId: pkg1Id,
        customer: { name: 'Visitor One', mobile: '9876500001', profession: 'Student', peopleCount: 1 }
      });
    expect(pastRes.status).toBe(400);
    expect(pastRes.body.code).toBe('INVALID_VISIT_DATE');
  });

  it('enforces atomic slot hold and releases slot when 15-minute hold expires', async () => {
    // User 1 holds slot 2
    const hold1 = await request(app)
      .post('/api/visits/hold')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        propertyId,
        date: today,
        slot: 2,
        packageId: pkg1Id,
        customer: { name: 'Visitor One', mobile: '9876500001', profession: 'Student', peopleCount: 2 }
      });
    expect(hold1.status).toBe(201);
    const heldVisitId = hold1.body.data.visit._id;

    // User 2 cannot hold same property + date + slot 2
    const hold2 = await request(app)
      .post('/api/visits/hold')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({
        propertyId,
        date: today,
        slot: 2,
        packageId: pkg1Id,
        customer: { name: 'Visitor Two', mobile: '9876500002', profession: 'Job', peopleCount: 1 }
      });
    expect(hold2.status).toBe(409);
    expect(hold2.body.code).toBe('SLOT_UNAVAILABLE');

    // Simulate 15+ minutes elapsed -> expiry job marks EXPIRED without deleting record
    await Visit.updateOne({ _id: heldVisitId }, { $set: { heldUntil: new Date(Date.now() - 1000) } });
    const expiredCount = await expireExpiredVisitHolds();
    expect(expiredCount).toBe(1);

    const expiredVisit = await Visit.findById(heldVisitId);
    expect(expiredVisit.status).toBe('EXPIRED');

    // Now User 2 CAN hold slot 2!
    const hold2Retry = await request(app)
      .post('/api/visits/hold')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({
        propertyId,
        date: today,
        slot: 2,
        packageId: pkg1Id,
        customer: { name: 'Visitor Two', mobile: '9876500002', profession: 'Job', peopleCount: 1 }
      });
    expect(hold2Retry.status).toBe(201);
  });

  it('prevents duplicate active UTR, releases rejected UTR, allows corrected UTR, and blocks customer self-approval', async () => {
    const holdRes = await request(app)
      .post('/api/visits/hold')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        propertyId,
        date: today,
        slot: 4,
        packageId: pkg1Id,
        customer: { name: 'Visitor One', mobile: '9876500001', profession: 'Student', peopleCount: 1 }
      });
    const visitId = holdRes.body.data.visit._id;
    const paymentId = holdRes.body.data.visitPayment._id;

    // Submit 12-digit UTR
    const utrRes = await request(app)
      .post(`/api/visits/${visitId}/payment`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ utr: '123456789012' });
    expect(utrRes.status).toBe(200);

    // Another user trying to reuse same active UTR is blocked (409 DUPLICATE_UTR)
    const holdOther = await request(app)
      .post('/api/visits/hold')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({
        propertyId,
        date: today,
        slot: 5,
        packageId: pkg1Id,
        customer: { name: 'Visitor Two', mobile: '9876500002', profession: 'Job', peopleCount: 1 }
      });
    const otherVisitId = holdOther.body.data.visit._id;

    const dupUtrRes = await request(app)
      .post(`/api/visits/${otherVisitId}/payment`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ utr: '123456789012' });
    expect(dupUtrRes.status).toBe(409);
    expect(dupUtrRes.body.code).toBe('DUPLICATE_UTR');

    // Customer cannot approve their own payment
    const selfApprove = await request(app)
      .patch(`/api/admin/payments/visit/${paymentId}/approve`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(selfApprove.status).toBe(403);

    // Admin rejects incorrect UTR -> released from UtrRegistry, preserved in rejectedUtrs
    const rejectRes = await request(app)
      .patch(`/api/admin/payments/visit/${paymentId}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Incorrect UTR digit' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.rejectedUtrs).toContain('123456789012');

    // Released UTR can now be used by otherVisitId if genuine, while user1 submits corrected UTR
    const correctedRes = await request(app)
      .post(`/api/visits/${visitId}/payment`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ utr: '999988887777' });
    expect(correctedRes.status).toBe(200);

    const approveRes = await request(app)
      .patch(`/api/admin/payments/visit/${paymentId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe('SUCCESS');

    const approvedVisit = await Visit.findById(visitId);
    expect(approvedVisit.status).toBe('APPROVED');
  });

  it('applies repeat-visit-within-7-days fee and records cash visit with zero online discount', async () => {
    // User 1 already has an APPROVED visit on this property today, so a repeat visit adds extraCharge (₹50)
    const repeatHold = await request(app)
      .post('/api/visits/hold')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        propertyId,
        date: today,
        slot: 6,
        packageId: pkg1Id,
        customer: { name: 'Visitor One', mobile: '9876500001', profession: 'Student', peopleCount: 1 }
      });
    expect(repeatHold.status).toBe(201);
    expect(repeatHold.body.data.visit.isRepeatVisit).toBe(true);
    expect(repeatHold.body.data.visit.repeatVisitFee).toBe(50);

    // Cash visit recorded by Admin has method=CASH and discount=0
    const cashRes = await request(app)
      .post('/api/admin/visits/cash')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        userId: user1Id,
        propertyId,
        packageId: pkg1Id,
        date: today,
        slot: 7,
        customer: { name: 'Visitor One', mobile: '9876500001', profession: 'Student', peopleCount: 1 }
      });
    expect(cashRes.status).toBe(201);
    expect(cashRes.body.data.payment.method).toBe('CASH');
    expect(cashRes.body.data.payment.discount).toBe(0);
    expect(cashRes.body.data.payment.finalAmount).toBe(150);
  });
});

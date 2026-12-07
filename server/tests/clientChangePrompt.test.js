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
  SuitableFor
} from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { getTodayIST } from '../src/utils/dateHelpers.js';

const TEST_DB = `ranchi_rental_test_ccp_${Date.now()}`;

const addDays = (dateStr, days) => {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};

describe('Client Change Prompt — Customer Details Form, Call Admin, Visit Locking, Reviews & Validation', () => {
  const app = createApp();
  let adminToken = '';
  let user1Token = '';
  let user2Token = '';
  let propId = '';
  let bookingId = '';
  const today = getTodayIST();
  const futureDate = addDays(today, 3);

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_ccp_suite';
    env.contactPhone = '+919876543210';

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
      name: 'Tenant One',
      email: 'tenant1@ranchirental.test',
      mobile: '9876512345',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    user1Token = u1.body.data.token;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Tenant Two',
      email: 'tenant2@ranchirental.test',
      mobile: '9876512346',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    user2Token = u2.body.data.token;

    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();
    const sf = await SuitableFor.findOne();

    const prop = await Property.create({
      name: 'Kanke Villa Stay',
      locality: loc._id,
      propertyType: pType._id,
      suitableFor: [sf._id],
      pricePerDay: 700,
      checkInTime: '6:00 AM',
      checkOutTime: '6:00 PM',
      owner: { name: 'Private Owner', mobile: '9111122222', profession: 'Uncle' }
    });
    propId = prop._id.toString();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('validates & stores customer booking details (name, mobile, email, profession, peopleCount) on room booking and never exposes private owner mobile', async () => {
    // Reject invalid customer fields before creating booking
    const invalidRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        propertyId: propId,
        checkIn: futureDate,
        checkOut: futureDate,
        customer: {
          name: 'A',
          mobile: '12345',
          email: 'bad-email',
          profession: '',
          peopleCount: 0
        }
      });
    expect(invalidRes.status).toBe(400);
    expect(invalidRes.body.code).toBe('VALIDATION_ERROR');

    // Valid edited customer details saved with booking
    const validRes = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        propertyId: propId,
        checkIn: futureDate,
        checkOut: futureDate,
        customer: {
          name: 'Tenant One Edited',
          mobile: '9876599999',
          email: 'edited@ranchirental.test',
          profession: 'Software Engineer',
          peopleCount: 3
        }
      });
    expect(validRes.status).toBe(201);
    bookingId = validRes.body.data.booking._id;
    expect(validRes.body.data.booking.customer).toMatchObject({
      name: 'Tenant One Edited',
      mobile: '9876599999',
      email: 'edited@ranchirental.test',
      profession: 'Software Engineer',
      peopleCount: 3
    });

    // Public property & public settings expose configured admin contactPhone, NOT owner mobile
    const [propRes, settingsRes] = await Promise.all([
      request(app).get(`/api/properties/${propId}`),
      request(app).get('/api/settings/public')
    ]);
    expect(propRes.status).toBe(200);
    expect(propRes.body.data.owner).toBeUndefined();
    expect(settingsRes.status).toBe(200);
    expect(settingsRes.body.data.contact.phone).toBe('+919876543210');
  });

  it('validates Visit Cart customer details strictly (including required email & profession) and rejects invalid inputs', async () => {
    const badVisitRes = await request(app)
      .post('/api/visits/cart/hold')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        propertyIds: [propId],
        date: futureDate,
        slot: 2,
        customer: {
          name: 'Tenant One',
          mobile: '9876512345',
          email: '',
          profession: '',
          peopleCount: 25
        }
      });
    expect(badVisitRes.status).toBe(400);
    expect(badVisitRes.body.code).toBe('VALIDATION_ERROR');
  });

  it('supports authenticated property reviews, blocks unauthenticated & duplicate reviews, and recomputes rating & reviewCount', async () => {
    // Unauthenticated blocked
    const unauth = await request(app)
      .post(`/api/properties/${propId}/reviews`)
      .send({ rating: 5, comment: 'Awesome room' });
    expect(unauth.status).toBe(401);

    // Invalid rating / comment rejected
    const badReview = await request(app)
      .post(`/api/properties/${propId}/reviews`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ rating: 6, comment: 'ab' });
    expect(badReview.status).toBe(400);
    expect(badReview.body.code).toBe('VALIDATION_ERROR');

    // User 1 submits 5-star review
    const rev1 = await request(app)
      .post(`/api/properties/${propId}/reviews`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ rating: 5, comment: 'Spacious room and very clean!' });
    expect(rev1.status).toBe(201);
    expect(rev1.body.meta).toEqual({ rating: 5, reviewCount: 1 });

    // Duplicate review by User 1 on same property blocked (409 REVIEW_EXISTS)
    const dup = await request(app)
      .post(`/api/properties/${propId}/reviews`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ rating: 4, comment: 'Trying duplicate review' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('REVIEW_EXISTS');

    // User 2 submits 3-star review -> average rating becomes 4.0, reviewCount 2
    const rev2 = await request(app)
      .post(`/api/properties/${propId}/reviews`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ rating: 3, comment: 'Good location, decent facilities.' });
    expect(rev2.status).toBe(201);
    expect(rev2.body.meta).toEqual({ rating: 4, reviewCount: 2 });

    // GET /api/properties/:id/reviews returns reviewer names, ratings, comments, dates & meta
    const listRes = await request(app).get(`/api/properties/${propId}/reviews`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(2);
    expect(listRes.body.data[0].user.name).toBeTruthy();
    expect(listRes.body.data[0].createdAt).toBeTruthy();
    expect(listRes.body.meta).toEqual({ averageRating: 4, totalReviews: 2 });

    // Admin rejects User 2's review -> rating recomputed back to 5.0, reviewCount 1
    await request(app)
      .patch(`/api/admin/reviews/${rev2.body.data._id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const propAfterReject = await request(app).get(`/api/properties/${propId}`);
    expect(propAfterReject.body.data.rating).toBe(5);
    expect(propAfterReject.body.data.reviewCount).toBe(1);

    // User 1 edits their own review from 5 to 4 stars -> average rating recomputes to 4
    const editOwn = await request(app)
      .put(`/api/reviews/${rev1.body.data._id}`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ rating: 4, comment: 'Edited: Very good stay, calm neighborhood.' });
    expect(editOwn.status).toBe(200);
    expect(editOwn.body.data.rating).toBe(4);
    expect(editOwn.body.meta).toEqual({ rating: 4, reviewCount: 1 });

    // User 2 cannot edit User 1's review (ownership authorization)
    const editOther = await request(app)
      .put(`/api/reviews/${rev1.body.data._id}`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ rating: 1, comment: 'Tampered comment' });
    expect(editOther.status).toBe(404);

    // Non-admin cannot hide/approve/delete reviews
    await request(app)
      .patch(`/api/admin/reviews/${rev1.body.data._id}/hide`)
      .set('Authorization', `Bearer ${user1Token}`)
      .expect(403);

    // Admin hides User 1's review -> hidden from public list & excluded from average rating/count
    const hideRes = await request(app)
      .patch(`/api/admin/reviews/${rev1.body.data._id}/hide`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(hideRes.status).toBe(200);
    expect(hideRes.body.data.status).toBe('HIDDEN');

    const publicWhileHidden = await request(app).get(`/api/properties/${propId}/reviews`);
    expect(publicWhileHidden.body.data).toHaveLength(0);
    expect(publicWhileHidden.body.meta).toEqual({ averageRating: 0, totalReviews: 0 });

    // Admin re-approves both reviews -> average rating becomes (4 + 3)/2 = 3.5, reviewCount 2
    await request(app)
      .patch(`/api/admin/reviews/${rev1.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await request(app)
      .patch(`/api/admin/reviews/${rev2.body.data._id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const publicAfterApprove = await request(app).get(`/api/properties/${propId}/reviews`);
    expect(publicAfterApprove.body.data).toHaveLength(2);
    expect(publicAfterApprove.body.meta).toEqual({ averageRating: 3.5, totalReviews: 2 });

    // Admin deletes User 2's review -> rating recomputed back to 4.0, reviewCount 1
    await request(app)
      .delete(`/api/admin/reviews/${rev2.body.data._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const propAfterDelete = await request(app).get(`/api/properties/${propId}`);
    expect(propAfterDelete.body.data.rating).toBe(4);
    expect(propAfterDelete.body.data.reviewCount).toBe(1);
  });

  it('enforces ObjectId, route param, query validation, and ownership protection across APIs', async () => {
    const badId = await request(app).get('/api/properties/not-an-id');
    expect(badId.status).toBe(400);
    expect(badId.body.code).toBe('VALIDATION_ERROR');

    const badMaster = await request(app)
      .get('/api/admin/master/invalid-type')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badMaster.status).toBe(400);

    const badSlotsQuery = await request(app)
      .get('/api/visits/slots?propertyId=bad&date=not-a-date')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(badSlotsQuery.status).toBe(400);

    // User 2 cannot access or pay User 1's booking
    const otherBooking = await request(app)
      .get(`/api/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    expect(otherBooking.status).toBe(404);
  });
});

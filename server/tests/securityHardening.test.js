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
  RoomPayment,
  SuitableFor,
  Visit
} from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { sanitizeRichHtml } from '../src/utils/sanitizeHtml.js';
import { getTodayIST } from '../src/utils/dateHelpers.js';

const TEST_DB = `ranchi_rental_test_sec_${Date.now()}`;

const addDays = (dateStr, days) => {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};

describe('Security Audit Hardening — Auth Revocation, Sanitization, CSRF, Booking & Export Safety', () => {
  const app = createApp();
  let adminToken = '';
  let userToken = '';
  let userId = '';
  let propId = '';
  let bookingId = '';
  const today = getTodayIST();
  const futureDate = addDays(today, 4);

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_security_hardening_suite_32chars';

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
      name: '=cmd|calc!A0',
      email: 'secuser@ranchirental.test',
      mobile: '9876541234',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    userToken = u.body.data.token;
    userId = u.body.data.user.id;

    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();
    const sf = await SuitableFor.findOne();

    const prop = await Property.create({
      name: 'Safe Villa (Test)',
      locality: loc._id,
      propertyType: pType._id,
      suitableFor: [sf._id],
      pricePerDay: 800,
      checkInTime: '6:00 AM',
      checkOutTime: '6:00 PM',
      blockedRanges: [
        { from: addDays(today, 20), to: addDays(today, 21), reason: 'Private family function' }
      ],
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

  it('sanitizes NoSQL operators, ReDoS regex queries, hides blockedRanges.reason, and blocks XSS bypasses', async () => {
    // ReDoS-style query or special regex characters must not crash or throw 500
    const regexRes = await request(app).get('/api/properties?q=(a+)+$[');
    expect(regexRes.status).toBe(200);

    // Query with Mongo operator object must be stripped by sanitizeRequest middleware
    const nosqlRes = await request(app).get('/api/properties?availabilityStatus[$ne]=AVAILABLE');
    expect(nosqlRes.status).toBe(200);

    // Public availability endpoint omits blockedRanges.reason
    const availRes = await request(app).get(`/api/properties/${propId}/availability`);
    expect(availRes.status).toBe(200);
    expect(availRes.body.data.blockedRanges).toHaveLength(1);
    expect(availRes.body.data.blockedRanges[0].reason).toBeUndefined();

    // Token-based HTML allowlist sanitizer strips event handlers, svg/details/script/style XSS vectors
    const dirty =
      '<h1>Policy</h1><img src=x onerror=alert(1)><details open ontoggle=alert(2)>hi</details><svg onload=alert(3)><script>alert(4)</script><table><tr><td colspan="2" onclick="evil()">Cell</td></tr></table>';
    const clean = sanitizeRichHtml(dirty);
    expect(clean).toContain('<h1>Policy</h1>');
    expect(clean).toContain('<td colspan="2">Cell</td>');
    expect(clean).not.toContain('onerror');
    expect(clean).not.toContain('ontoggle');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<svg');
    expect(clean).not.toContain('<img');
  });

  it('prevents duplicate overlapping pending bookings, rejects unverified refund requests, blocks paid visit self-cancel, and neutralizes CSV formula injection', async () => {
    const b1 = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        propertyId: propId,
        checkIn: futureDate,
        checkOut: futureDate,
        customer: {
          name: '=cmd|calc!A0',
          mobile: '9876541234',
          email: 'secuser@ranchirental.test',
          profession: 'Engineer',
          peopleCount: 1
        }
      });
    expect(b1.status).toBe(201);
    bookingId = b1.body.data.booking._id;

    // Duplicate overlapping PENDING booking by same user is blocked
    const dupBooking = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ propertyId: propId, checkIn: futureDate, checkOut: futureDate });
    expect(dupBooking.status).toBe(409);
    expect(dupBooking.body.code).toBe('DUPLICATE_PENDING_BOOKING');

    // Submit UTR (payment still PENDING, NOT verified SUCCESS) -> refund request must be rejected
    await request(app)
      .post(`/api/bookings/${bookingId}/payment`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ utr: '888877776666' })
      .expect(200);

    const unverifiedRefund = await request(app)
      .post(`/api/bookings/${bookingId}/refund-request`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ notes: 'Refund me before verification' });
    expect(unverifiedRefund.status).toBe(400);
    expect(unverifiedRefund.body.code).toBe('PAYMENT_NOT_VERIFIED');

    // Paid/APPROVED visit cannot be silently self-cancelled by customer
    const approvedVisit = await Visit.create({
      code: 'VIS-SEC01',
      user: userId,
      property: propId,
      date: futureDate,
      slot: 5,
      slotLabel: '1 PM – 2 PM',
      status: 'APPROVED',
      isLocked: true,
      customer: { name: 'Sec User', mobile: '9876541234', profession: 'Job', peopleCount: 1 }
    });
    const cancelApproved = await request(app)
      .post(`/api/visits/${approvedVisit._id}/cancel`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ reason: 'Changed mind' });
    expect(cancelApproved.status).toBe(400);
    expect(cancelApproved.body.code).toBe('CANNOT_CANCEL_VISIT');

    // CSV export neutralizes formula prefix (=cmd...) with leading apostrophe
    const csvRes = await request(app)
      .get('/api/admin/reports/export?type=customers&format=csv&range=all')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("'=cmd|calc!A0");

    // Clean up RoomPayment reference test object cleanly
    await RoomPayment.deleteMany({ booking: bookingId });
    await RoomBooking.deleteMany({ _id: bookingId });
  });

  it('rejects non-image uploads and untrusted Cloudinary publicId deletion, and enforces CORS & CSRF Origin/Referer guards', async () => {
    // Reject spoofed MIME with non-image buffer
    const fakeUpload = await request(app)
      .post('/api/admin/uploads/images')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('images', Buffer.from('not-a-real-image-payload-here'), {
        filename: 'evil.jpg',
        contentType: 'image/jpeg'
      });
    expect(fakeUpload.status).toBe(400);
    expect(fakeUpload.body.code).toBe('INVALID_FILE_TYPE');

    // Reject arbitrary Cloudinary publicId outside property folder
    const badDel = await request(app)
      .delete('/api/admin/uploads/images?publicId=other-folder/secret-asset')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badDel.status).toBe(400);
    expect(badDel.body.code).toBe('INVALID_PUBLIC_ID');

    // Untrusted CORS Origin returns 403 CORS_NOT_ALLOWED
    const corsRes = await request(app)
      .post('/api/bookings')
      .set('Cookie', [`token=${userToken}`])
      .set('Origin', 'https://evil-site.example')
      .send({ propertyId: propId, checkIn: futureDate, checkOut: futureDate });
    expect(corsRes.status).toBe(403);
    expect(corsRes.body.code).toBe('CORS_NOT_ALLOWED');

    // Cookie-authenticated mutating request with untrusted Referer is blocked by csrfOriginGuard
    const csrfRes = await request(app)
      .post('/api/bookings')
      .set('Cookie', [`token=${userToken}`])
      .set('Referer', 'https://evil-site.example/attack.html')
      .send({ propertyId: propId, checkIn: futureDate, checkOut: futureDate });
    expect(csrfRes.status).toBe(403);
    expect(csrfRes.body.code).toBe('CSRF_ORIGIN_REJECTED');
  });

  it('revokes JWT tokens server-side upon logout and password change via tokenVersion', async () => {
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'secuser@ranchirental.test',
      password: 'UserPass123'
    });
    const sessionToken = loginRes.body.data.token;

    // Works before logout
    await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionToken}`)
      .expect(200);

    // Logout increments tokenVersion
    await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${sessionToken}`)
      .expect(200);

    // Previously issued sessionToken is now rejected (401 SESSION_REVOKED)
    const afterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${sessionToken}`);
    expect(afterLogout.status).toBe(401);
    expect(afterLogout.body.code).toBe('SESSION_REVOKED');

    // Re-login & change password revokes active tokens too
    const login2 = await request(app).post('/api/auth/login').send({
      email: 'secuser@ranchirental.test',
      password: 'UserPass123'
    });
    const token2 = login2.body.data.token;

    await request(app)
      .put('/api/users/me/password')
      .set('Authorization', `Bearer ${token2}`)
      .send({
        currentPassword: 'UserPass123',
        newPassword: 'NewUserPass123',
        confirmPassword: 'NewUserPass123'
      })
      .expect(200);

    const afterPwChange = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token2}`);
    expect(afterPwChange.status).toBe(401);
    expect(afterPwChange.body.code).toBe('SESSION_REVOKED');
  });
});

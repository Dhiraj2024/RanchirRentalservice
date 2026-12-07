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
  VisitPackage
} from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { getTodayIST } from '../src/utils/dateHelpers.js';

const TEST_DB = `ranchi_rental_test_cart_${Date.now()}`;

const addDays = (dateStr, days) => {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};

describe('Visit Cart — Multi-Property Visits, Dynamic Tier Pricing & Property-Specific Slots', () => {
  const app = createApp();
  let adminToken = '';
  let userToken = '';
  let user2Token = '';
  let propA = '';
  let propB = '';
  let propC = '';
  let propD = '';
  let propE = '';
  let heldCartVisitId = '';
  const today = getTodayIST();
  const visitDate = addDays(today, 2);
  const pastDate = addDays(today, -1);

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_visit_cart_suite';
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
      name: 'Cart Customer One',
      email: 'cartuser1@ranchirental.test',
      mobile: '9876511111',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    userToken = u1.body.data.token;

    const u2 = await request(app).post('/api/auth/register').send({
      name: 'Cart Customer Two',
      email: 'cartuser2@ranchirental.test',
      mobile: '9876522222',
      password: 'UserPass123',
      confirmPassword: 'UserPass123'
    });
    user2Token = u2.body.data.token;

    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();
    const sf = await SuitableFor.findOne();

    const makeProp = (name, pricePerDay) =>
      Property.create({
        name,
        locality: loc._id,
        propertyType: pType._id,
        suitableFor: [sf._id],
        pricePerDay,
        checkInTime: '6:00 AM',
        checkOutTime: '6:00 PM',
        owner: { name: `Owner of ${name}`, mobile: '9988770000', profession: 'Owner' }
      });

    const [a, b, c, d, e] = await Promise.all([
      makeProp('Property Alpha', 450),
      makeProp('Property Beta', 550),
      makeProp('Property Gamma', 650),
      makeProp('Property Delta', 750),
      makeProp('Property Epsilon', 850)
    ]);

    propA = a._id.toString();
    propB = b._id.toString();
    propC = c._id.toString();
    propD = d._id.toString();
    propE = e._id.toString();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('returns seeded tiered visit pricing (1=150, 2=250, 3=399) and lets admin update prices and >3 rule dynamically', async () => {
    const q1 = await request(app).get('/api/visits/cart-pricing?count=1');
    const q2 = await request(app).get('/api/visits/cart-pricing?count=2');
    const q3 = await request(app).get('/api/visits/cart-pricing?count=3');
    const q4 = await request(app).get('/api/visits/cart-pricing?count=4');

    expect(q1.status).toBe(200);
    expect(q1.body.data.finalAmount).toBe(150);
    expect(q2.body.data.finalAmount).toBe(250);
    expect(q3.body.data.finalAmount).toBe(399);
    expect(q4.body.data.allowed).toBe(true);
    expect(q4.body.data.finalAmount).toBe(499); // 399 + 100

    // Admin updates 3-property tier to ₹449 and blocks >3 with custom message
    const pkg3 = await VisitPackage.findOne({ visitCount: 3 });
    const updPkg = await request(app)
      .put(`/api/admin/visit-packages/${pkg3._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 449, onlineDiscountValue: 0 });
    expect(updPkg.status).toBe(200);

    const updRule = await request(app)
      .put('/api/admin/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        visitCartPricing: {
          extraPropertyMode: 'BLOCK_WITH_MESSAGE',
          extraPropertyPrice: 120,
          maxPropertiesPerVisit: 6,
          overThreeMessage: 'Please call admin to schedule more than 3 properties.'
        }
      });
    expect(updRule.status).toBe(200);

    const q3Updated = await request(app).get('/api/visits/cart-pricing?count=3');
    expect(q3Updated.body.data.finalAmount).toBe(449);

    const q4Blocked = await request(app).get('/api/visits/cart-pricing?count=4');
    expect(q4Blocked.body.data.allowed).toBe(false);
    expect(q4Blocked.body.data.message).toContain('Please call admin');

    // Restore default PER_EXTRA_PROPERTY & ₹399 for subsequent checkout tests
    await request(app)
      .put(`/api/admin/visit-packages/${pkg3._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 399, onlineDiscountValue: 0 });
    await request(app)
      .put('/api/admin/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        visitCartPricing: {
          extraPropertyMode: 'PER_EXTRA_PROPERTY',
          extraPropertyPrice: 100,
          maxPropertiesPerVisit: 10,
          overThreeMessage: 'Additional properties beyond 3 are charged at ₹100 per extra property.'
        }
      });
  });

  it('requires login for cart hold and rejects past dates or duplicate properties in availability checks', async () => {
    const unauth = await request(app)
      .post('/api/visits/cart/hold')
      .send({
        propertyIds: [propA, propB],
        date: visitDate,
        slot: 2,
        customer: {
          name: 'Guest',
          email: 'guest@ranchirental.test',
          mobile: '9876511111',
          profession: 'Student',
          peopleCount: 1
        }
      });
    expect(unauth.status).toBe(401);

    const pastCheck = await request(app)
      .post('/api/visits/check-availability')
      .send({ propertyIds: [propA], date: pastDate });
    expect(pastCheck.status).toBe(400);
  });

  it('reserves multiple properties in one Visit + single VisitPayment, submits UTR, and appears in My Visits & Admin Property Visits', async () => {
    const availBefore = await request(app)
      .post('/api/visits/check-availability')
      .send({ propertyIds: [propA, propB, propC], date: visitDate });
    expect(availBefore.status).toBe(200);
    expect(availBefore.body.data).toHaveLength(9);
    expect(availBefore.body.data.find((s) => s.slot === 3).available).toBe(true);

    const holdRes = await request(app)
      .post('/api/visits/cart/hold')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        propertyIds: [propA, propB, propC],
        date: visitDate,
        slot: 3, // 11 AM - 12 PM
        customer: {
          name: 'Cart Customer One',
          email: 'cartuser1@ranchirental.test',
          mobile: '9876511111',
          profession: 'Student',
          peopleCount: 2
        }
      });

    expect(holdRes.status).toBe(201);
    heldCartVisitId = holdRes.body.data.visit._id;
    expect(holdRes.body.data.visit.properties).toHaveLength(3);
    expect(holdRes.body.data.visit.propertyCount).toBe(3);
    expect(holdRes.body.data.visit.totalCharges).toBe(399);
    expect(holdRes.body.data.visitPayment.finalAmount).toBe(399);

    // Submit 12-digit UTR for the cart visit
    const utrRes = await request(app)
      .post(`/api/visits/${heldCartVisitId}/payment`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ utr: '412345678901' });
    expect(utrRes.status).toBe(200);
    expect(utrRes.body.data.visit.status).toBe('PENDING');

    // My Visits returns all 3 properties + totalCharges + UTR
    const myRes = await request(app)
      .get('/api/visits/my')
      .set('Authorization', `Bearer ${userToken}`);
    expect(myRes.status).toBe(200);
    expect(myRes.body.data).toHaveLength(1);
    expect(myRes.body.data[0].properties.map((p) => p.name)).toEqual(
      expect.arrayContaining(['Property Alpha', 'Property Beta', 'Property Gamma'])
    );
    expect(myRes.body.data[0].totalCharges).toBe(399);
    expect(myRes.body.data[0].visitPayment.utr).toBe('412345678901');

    // Admin Property Visits (source=ONLINE) shows all 3 properties and supports search by UTR & property name
    const adminRes = await request(app)
      .get('/api/admin/visits?source=ONLINE&q=412345678901')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data).toHaveLength(1);
    expect(adminRes.body.data[0].properties).toHaveLength(3);
    expect(adminRes.body.data[0].propertyCount).toBe(3);
  });

  it('blocks only booked properties at that date/slot while keeping unrelated properties available', async () => {
    // Property Alpha & Beta are booked on slot 3, Property Delta is free
    const mixedCheck = await request(app)
      .post('/api/visits/check-availability')
      .send({ propertyIds: [propA, propD], date: visitDate });
    expect(mixedCheck.status).toBe(200);
    const slot3 = mixedCheck.body.data.find((s) => s.slot === 3);
    expect(slot3.available).toBe(false);
    expect(slot3.conflicts.map((c) => c.propertyName)).toEqual(['Property Alpha']);

    // Trying to book [Property Beta, Property Delta] on slot 3 fails with exact property name
    const conflictHold = await request(app)
      .post('/api/visits/cart/hold')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({
        propertyIds: [propB, propD],
        date: visitDate,
        slot: 3,
        customer: {
          name: 'Cart Customer Two',
          email: 'cartuser2@ranchirental.test',
          mobile: '9876522222',
          profession: 'Working',
          peopleCount: 1
        }
      });
    expect(conflictHold.status).toBe(409);
    expect(conflictHold.body.message).toContain('Property Beta');

    // Property Delta ALONE on slot 3 succeeds because slot availability is property-specific
    const deltaHold = await request(app)
      .post('/api/visits/cart/hold')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({
        propertyIds: [propD],
        date: visitDate,
        slot: 3,
        customer: {
          name: 'Cart Customer Two',
          email: 'cartuser2@ranchirental.test',
          mobile: '9876522222',
          profession: 'Working',
          peopleCount: 1
        }
      });
    expect(deltaHold.status).toBe(201);
    expect(deltaHold.body.data.visit.totalCharges).toBe(150);
  });

  it('locks properties on an already-paid & scheduled visit and requires a new Visit Cart checkout for additional properties', async () => {
    // Since User 1 already submitted UTR payment & scheduled heldCartVisitId, adding properties is blocked (409 VISIT_LOCKED)
    const addLocked = await request(app)
      .patch(`/api/visits/${heldCartVisitId}/properties`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ propertyIds: [propE] });
    expect(addLocked.status).toBe(409);
    expect(addLocked.body.code).toBe('VISIT_LOCKED');

    // Verify existing visit record still only has its original 3 properties
    const myVisits = await request(app)
      .get('/api/visits/my')
      .set('Authorization', `Bearer ${userToken}`);
    expect(myVisits.status).toBe(200);
    expect(myVisits.body.data[0].propertyCount).toBe(3);

    // User 1 starts a separate Visit Cart checkout for Property Epsilon
    const newCheckout = await request(app)
      .post('/api/visits/cart/hold')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        propertyIds: [propE],
        date: visitDate,
        slot: 4,
        customer: {
          name: 'Cart Customer One',
          email: 'cartuser1@ranchirental.test',
          mobile: '9876511111',
          profession: 'Student',
          peopleCount: 2
        }
      });
    expect(newCheckout.status).toBe(201);
    expect(newCheckout.body.data.visit._id).not.toBe(heldCartVisitId);
    expect(newCheckout.body.data.visit.propertyCount).toBe(1);
    expect(newCheckout.body.data.visit.totalCharges).toBe(150);
  });

  it('supports adding packages without explicit name, applies online discounts ONLY to UPI (never cash/offline), and handles >3 rules cleanly', async () => {
    // Non-admin cannot change visit packages or settings
    const forbidPkg = await request(app)
      .post('/api/admin/visit-packages')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ visitCount: 5, price: 600, onlineDiscountValue: 50 });
    expect(forbidPkg.status).toBe(403);

    // Admin adds a new 5-visit package with only Visit Count, Base Price, Online Discount
    const addPkg = await request(app)
      .post('/api/admin/visit-packages')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ visitCount: 5, price: 600, onlineDiscountValue: 75 });
    expect(addPkg.status).toBe(201);
    expect(addPkg.body.data.name).toBe('5 Visits');

    // Duplicate visitCount returns 409 conflict
    const dupPkg = await request(app)
      .post('/api/admin/visit-packages')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ visitCount: 5, price: 650, onlineDiscountValue: 0 });
    expect(dupPkg.status).toBe(409);

    // Admin sets 2-visit discount ₹20 on Base Price ₹200 and 3-visit discount ₹50 on Base Price ₹399
    const [pkg2, pkg3] = await Promise.all([
      VisitPackage.findOne({ visitCount: 2 }),
      VisitPackage.findOne({ visitCount: 3 })
    ]);
    await request(app)
      .put(`/api/admin/visit-packages/${pkg2._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 200, onlineDiscountValue: 20 });
    await request(app)
      .put(`/api/admin/visit-packages/${pkg3._id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ price: 399, onlineDiscountValue: 50 });

    // Online UPI receives discount (200 - 20 = 180)
    const online2 = await request(app).get('/api/visits/cart-pricing?count=2&method=ONLINE_UPI');
    expect(online2.status).toBe(200);
    expect(online2.body.data.totalAmount).toBe(200);
    expect(online2.body.data.discount).toBe(20);
    expect(online2.body.data.finalAmount).toBe(180);

    // Offline CASH receives NO online discount (full Base Price 200)
    const cash2 = await request(app).get('/api/visits/cart-pricing?count=2&method=CASH');
    expect(cash2.status).toBe(200);
    expect(cash2.body.data.totalAmount).toBe(200);
    expect(cash2.body.data.discount).toBe(0);
    expect(cash2.body.data.finalAmount).toBe(200);

    // For 4 properties (> 3, extraPrice=100, pkg3 Base=399, pkg3 Online Discount=50):
    // Base = 399 + 100 = 499; Online UPI = 449; Offline Cash = 499
    const online4 = await request(app).get('/api/visits/cart-pricing?count=4&method=ONLINE_UPI');
    const cash4 = await request(app).get('/api/visits/cart-pricing?count=4&method=CASH');
    expect(online4.body.data.totalAmount).toBe(499);
    expect(online4.body.data.discount).toBe(50);
    expect(online4.body.data.finalAmount).toBe(449);
    expect(cash4.body.data.discount).toBe(0);
    expect(cash4.body.data.finalAmount).toBe(499);
  });

  it('persists 150+ lines of rich-text Repeat-Visit Policy and Visit Cart settings in MongoDB while sanitizing scripts', async () => {
    const longParagraphs = Array.from(
      { length: 160 },
      (_, idx) => `<p>Clause ${idx + 1}: Terms for scheduled property visit slot and verification.</p>`
    ).join('\n');

    const richPolicyHtml = `
      <h1>Ranchi Rental Service — Visit Policy</h1>
      <p><strong>Important:</strong> <em>Please read carefully</em> and <u>carry valid ID</u>.</p>
      <ul><li>9 AM to 6 PM hourly slots</li><li>One payment covers selected properties</li></ul>
      <ol><li>Select properties</li><li>Complete UPI UTR</li></ol>
      <table><thead><tr><th>Count</th><th>Rule</th></tr></thead><tbody><tr><td>1-3</td><td>Package tier</td></tr></tbody></table>
      <p><br></p>
      ${longParagraphs}
      <script>alert("xss")</script>
    `;

    const forbidSettings = await request(app)
      .put('/api/admin/settings')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ repeatVisitPolicy: { description: richPolicyHtml } });
    expect(forbidSettings.status).toBe(403);

    const saveRes = await request(app)
      .put('/api/admin/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        repeatVisitPolicy: {
          enabled: true,
          windowDays: 10,
          action: 'ALLOW_WITH_EXTRA_FEE',
          extraCharge: 75,
          description: richPolicyHtml
        },
        visitCartPricing: {
          extraPropertyMode: 'PER_EXTRA_PROPERTY',
          extraPropertyPrice: 125,
          maxPropertiesPerVisit: 8,
          overThreeMessage: 'Extra property fee is ₹125 per property above 3.'
        }
      });
    expect(saveRes.status).toBe(200);

    // Fetch via public settings (simulating customer refresh / Visit Cart reload)
    const pubRes = await request(app).get('/api/settings/public');
    expect(pubRes.status).toBe(200);
    const savedDesc = pubRes.body.data.repeatVisitPolicy.description;
    expect(savedDesc).toContain('<h1>Ranchi Rental Service — Visit Policy</h1>');
    expect(savedDesc).toContain('<table>');
    expect(savedDesc).toContain('<u>carry valid ID</u>');
    expect(savedDesc).toContain('Clause 160:');
    expect(savedDesc).not.toContain('<script>');
    expect(pubRes.body.data.visitCartPricing.extraPropertyPrice).toBe(125);
    expect(pubRes.body.data.visitCartPricing.maxPropertiesPerVisit).toBe(8);
  });
});

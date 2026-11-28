import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { Locality, PropertyType, SuitableFor, Amenity } from '../src/models/index.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';

const TEST_DB = `ranchi_rental_test_phase3_${Date.now()}`;

describe('Phase 3 — Homepage, Properties & Master Data', () => {
  const app = createApp();
  let adminToken = '';
  let localityId = '';
  let propertyTypeId = '';
  let suitableId = '';
  let amenityId = '';
  let createdPropertyId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    env.jwtSecret = 'test_jwt_secret_for_phase3_suite';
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

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@ranchirental.test',
      password: 'AdminPass123'
    });
    adminToken = loginRes.body.data.token;

    localityId = (await Locality.findOne({ name: 'Lalpur' }))._id.toString();
    propertyTypeId = (await PropertyType.findOne({ name: '1 BHK' }))._id.toString();
    suitableId = (await SuitableFor.findOne({ name: 'Student' }))?._id?.toString() ||
      (await SuitableFor.findOne({ name: 'Boy' }))._id.toString();
    amenityId = (await Amenity.findOne({ name: 'WiFi' }))._id.toString();
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('public master endpoints return seeded Ranchi data and settings', async () => {
    const locRes = await request(app).get('/api/localities');
    expect(locRes.status).toBe(200);
    expect(locRes.body.data.length).toBe(9);

    const setRes = await request(app).get('/api/settings/public');
    expect(setRes.status).toBe(200);
    expect(setRes.body.data.appName).toBe('Ranchi Rental Service');
  });

  it('admin can create a property and public endpoints NEVER expose owner details', async () => {
    const createRes = await request(app)
      .post('/api/admin/properties')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Lalpur Sunshine Residency',
        locality: localityId,
        propertyType: propertyTypeId,
        suitableFor: [suitableId],
        amenities: [amenityId],
        images: [{ url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg', publicId: 'sample', order: 0 }],
        description: 'Spacious furnished room near Lalpur Chowk',
        rating: 4.8,
        pricePerDay: 550,
        checkInTime: '6:00 AM',
        checkOutTime: '6:00 PM',
        availabilityStatus: 'AVAILABLE',
        isFeatured: true,
        owner: {
          name: 'Private Owner Rajesh',
          mobile: '9876511111',
          profession: 'Uncle'
        }
      });

    expect(createRes.status).toBe(201);
    createdPropertyId = createRes.body.data._id;
    expect(createRes.body.data.owner.name).toBe('Private Owner Rajesh');

    // Public list must strip owner
    const listRes = await request(app).get('/api/properties').query({ locality: localityId });
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBe(1);
    expect(listRes.body.data[0].owner).toBeUndefined();

    // Public detail must strip owner
    const detailRes = await request(app).get(`/api/properties/${createdPropertyId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.owner).toBeUndefined();

    // Public availability must strip owner
    const availRes = await request(app).get(`/api/properties/${createdPropertyId}/availability`);
    expect(availRes.status).toBe(200);
    expect(availRes.body.data.pricePerDay).toBe(550);

    // Share links must contain public info only
    const shareRes = await request(app)
      .post('/api/admin/properties/share-links')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ propertyIds: [createdPropertyId] });
    expect(shareRes.status).toBe(200);
    expect(shareRes.body.data[0].owner).toBeUndefined();
    expect(shareRes.body.data[0].name).toBe('Lalpur Sunshine Residency');
  });

  it('admin cannot delete an in-use locality (409 MASTER_IN_USE)', async () => {
    const delRes = await request(app)
      .delete(`/api/admin/master/localities/${localityId}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(delRes.status).toBe(409);
    expect(delRes.body.code).toBe('MASTER_IN_USE');
  });

  it('upload middleware rejects property videos (only images permitted)', async () => {
    const res = await request(app)
      .post('/api/admin/uploads/images')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('images', Buffer.from('fake-video-data'), {
        filename: 'tour.mp4',
        contentType: 'video/mp4'
      });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_FILE_TYPE');
  });
});

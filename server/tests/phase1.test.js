import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import {
  Amenity,
  ApplicationSetting,
  Locality,
  OwnerProfession,
  Property,
  PropertyType,
  SuitableFor,
  User,
  VisitPackage
} from '../src/models/index.js';
import { seedMasterData } from '../src/scripts/seedMasterData.js';
import { createInitialAdmin } from '../src/scripts/seedAdmin.js';
import { countInclusiveDays, datesOverlap } from '../src/utils/dateHelpers.js';

const TEST_DB = `ranchi_rental_test_phase1_${Date.now()}`;

describe('Phase 1 — Architecture & Foundation', () => {
  const app = createApp();

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    await connectDB(process.env.MONGO_URI || 'mongodb://localhost:27017', TEST_DB);
    await Promise.all(
      Object.values(mongoose.connection.models).map((m) => m.syncIndexes())
    );
  });

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
    await disconnectDB();
  });

  it('GET /api/health returns connected status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.dbState).toBe('connected');
  });

  it('unknown routes return standardized 404 JSON error', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('ROUTE_NOT_FOUND');
  });

  it('dateHelpers computes inclusive days and overlaps accurately', () => {
    expect(countInclusiveDays('2026-12-10', '2026-12-10')).toBe(1);
    expect(countInclusiveDays('2026-12-10', '2026-12-12')).toBe(3);
    expect(datesOverlap('2026-12-10', '2026-12-12', '2026-12-12', '2026-12-14')).toBe(true);
    expect(datesOverlap('2026-12-10', '2026-12-12', '2026-12-13', '2026-12-15')).toBe(false);
  });

  it('seedMasterData populates all initial Ranchi localities, types, amenities, and packages idempotently', async () => {
    await seedMasterData();
    await seedMasterData(); // idempotent check

    expect(await Locality.countDocuments()).toBe(9);
    expect(await PropertyType.countDocuments()).toBe(6);
    expect(await SuitableFor.countDocuments()).toBe(4);
    expect(await Amenity.countDocuments()).toBe(9);
    expect(await OwnerProfession.countDocuments()).toBe(5);
    expect(await VisitPackage.countDocuments()).toBe(4);
    expect(await ApplicationSetting.countDocuments()).toBe(1);
  });

  it('createInitialAdmin bootstraps a single admin and blocks duplicate admin creation', async () => {
    const admin = await createInitialAdmin({
      name: 'Platform Admin',
      email: 'admin@ranchirental.test',
      mobile: '9876543210',
      password: 'Password123'
    });

    expect(admin.role).toBe('admin');

    const fetched = await User.findById(admin._id);
    expect(fetched.passwordHash).toBeUndefined();

    await expect(
      createInitialAdmin({
        name: 'Second Admin',
        email: 'admin2@ranchirental.test',
        mobile: '9876543211',
        password: 'Password123'
      })
    ).rejects.toThrow(/already exists/i);
  });

  it('Property hides private owner fields from default queries', async () => {
    const loc = await Locality.findOne();
    const pType = await PropertyType.findOne();

    const created = await Property.create({
      name: 'Test Comfort Stay',
      locality: loc._id,
      propertyType: pType._id,
      pricePerDay: 500,
      checkInTime: '6:00 AM',
      checkOutTime: '6:00 PM',
      owner: {
        name: 'Secret Owner',
        mobile: '9999999999',
        profession: 'Uncle'
      }
    });

    const publicDoc = await Property.findById(created._id).lean();
    expect(publicDoc.owner?.name).toBeUndefined();
    expect(publicDoc.owner?.mobile).toBeUndefined();

    const adminDoc = await Property.findById(created._id)
      .select('+owner.name +owner.mobile +owner.profession')
      .lean();
    expect(adminDoc.owner.name).toBe('Secret Owner');
    expect(adminDoc.owner.mobile).toBe('9999999999');
  });
});

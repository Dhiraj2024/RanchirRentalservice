import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import {
  Locality,
  PropertyType,
  SuitableFor,
  Amenity,
  OwnerProfession,
  VisitPackage,
  ApplicationSetting
} from '../models/index.js';

const INITIAL_LOCALITIES = [
  'Lalpur',
  'Kokar',
  'Ratu Road',
  'Bariatu',
  'Booty More',
  'Kantatoli',
  'Morabadi',
  'Harmu',
  'Ashok Nagar'
];

const INITIAL_PROPERTY_TYPES = ['1 BHK', 'RK', 'Hostel', 'Room', 'Flat', '2 Sharing'];

const INITIAL_SUITABLE_FOR = ['Boy', 'Girl', 'Family', 'Bachelor'];

const INITIAL_AMENITIES = [
  { name: 'AC', icon: 'Wind' },
  { name: 'Kitchen', icon: 'Utensils' },
  { name: '24x7 Electricity', icon: 'Zap' },
  { name: 'Car Parking', icon: 'Car' },
  { name: 'Bike Parking', icon: 'Bike' },
  { name: 'WiFi', icon: 'Wifi' },
  { name: 'Water Supply', icon: 'Droplets' },
  { name: 'Furnished', icon: 'Sofa' },
  { name: 'Attached Bathroom', icon: 'Bath' }
];

const INITIAL_OWNER_PROFESSIONS = ['Student', 'Job', 'Madam', 'Uncle', 'Other'];

const INITIAL_VISIT_PACKAGES = [
  {
    name: '1 Property Visit',
    visitCount: 1,
    price: 150,
    onlineDiscountType: 'FLAT',
    onlineDiscountValue: 20,
    description: 'Single guided property visit'
  },
  {
    name: '2 Property Visits',
    visitCount: 2,
    price: 250,
    onlineDiscountType: 'FLAT',
    onlineDiscountValue: 30,
    description: 'Visit up to 2 properties'
  },
  {
    name: '3 Property Visits',
    visitCount: 3,
    price: 350,
    onlineDiscountType: 'FLAT',
    onlineDiscountValue: 40,
    description: 'Visit up to 3 properties'
  },
  {
    name: '4 Property Visits',
    visitCount: 4,
    price: 450,
    onlineDiscountType: 'FLAT',
    onlineDiscountValue: 50,
    description: 'Visit up to 4 properties'
  }
];

const toSlug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const seedMasterData = async () => {
  for (let i = 0; i < INITIAL_LOCALITIES.length; i += 1) {
    const name = INITIAL_LOCALITIES[i];
    await Locality.updateOne(
      { name },
      { $setOnInsert: { name, slug: toSlug(name), sortOrder: i + 1, isActive: true } },
      { upsert: true }
    );
  }

  for (let i = 0; i < INITIAL_PROPERTY_TYPES.length; i += 1) {
    const name = INITIAL_PROPERTY_TYPES[i];
    await PropertyType.updateOne(
      { name },
      { $setOnInsert: { name, sortOrder: i + 1, isActive: true } },
      { upsert: true }
    );
  }

  for (let i = 0; i < INITIAL_SUITABLE_FOR.length; i += 1) {
    const name = INITIAL_SUITABLE_FOR[i];
    await SuitableFor.updateOne(
      { name },
      { $setOnInsert: { name, sortOrder: i + 1, isActive: true } },
      { upsert: true }
    );
  }

  for (let i = 0; i < INITIAL_AMENITIES.length; i += 1) {
    const item = INITIAL_AMENITIES[i];
    await Amenity.updateOne(
      { name: item.name },
      { $setOnInsert: { name: item.name, icon: item.icon, sortOrder: i + 1, isActive: true } },
      { upsert: true }
    );
  }

  for (let i = 0; i < INITIAL_OWNER_PROFESSIONS.length; i += 1) {
    const name = INITIAL_OWNER_PROFESSIONS[i];
    await OwnerProfession.updateOne(
      { name },
      { $setOnInsert: { name, sortOrder: i + 1, isActive: true } },
      { upsert: true }
    );
  }

  for (const pkg of INITIAL_VISIT_PACKAGES) {
    await VisitPackage.updateOne(
      { visitCount: pkg.visitCount },
      { $setOnInsert: { ...pkg, isActive: true } },
      { upsert: true }
    );
  }

  await ApplicationSetting.updateOne(
    { singletonKey: 'DEFAULT' },
    {
      $setOnInsert: {
        singletonKey: 'DEFAULT',
        contact: {
          phone: env.contactPhone,
          email: env.contactEmail,
          whatsapp: env.whatsappNumber
        }
      }
    },
    { upsert: true }
  );
};

const isDirectExecution = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isDirectExecution) {
  connectDB()
    .then(() => seedMasterData())
    .then(() => {
      console.log('Master data seeded successfully.');
      return disconnectDB();
    })
    .catch(async (err) => {
      console.error('Master data seed failed:', err);
      await disconnectDB();
      process.exit(1);
    });
}

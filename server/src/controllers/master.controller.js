import {
  Amenity,
  ApplicationSetting,
  Locality,
  OwnerProfession,
  Property,
  PropertyType,
  SuitableFor
} from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sanitizeRichHtml } from '../utils/sanitizeHtml.js';
import { recordAudit } from '../services/audit.service.js';
import { env } from '../config/env.js';

const MASTER_MODEL_MAP = {
  localities: { Model: Locality, propertyField: 'locality', hasSlug: true },
  'property-types': { Model: PropertyType, propertyField: 'propertyType' },
  'suitable-for': { Model: SuitableFor, propertyField: 'suitableFor' },
  amenities: { Model: Amenity, propertyField: 'amenities' },
  'owner-professions': { Model: OwnerProfession, propertyField: null }
};

const getMasterMeta = (type) => {
  const meta = MASTER_MODEL_MAP[type];
  if (!meta) {
    throw badRequest(`Unsupported master data type: ${type}`, 'INVALID_MASTER_TYPE');
  }
  return meta;
};

const toSlug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const getPublicLocalities = asyncHandler(async (_req, res) => {
  const [localities, counts] = await Promise.all([
    Locality.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    Property.aggregate([
      { $match: { isDeleted: false } },
      { $group: { _id: '$locality', propertyCount: { $sum: 1 } } }
    ])
  ]);
  const countMap = new Map(counts.map((c) => [c._id.toString(), c.propertyCount]));

  const data = localities.map((loc) => ({
    ...loc,
    propertyCount: countMap.get(loc._id.toString()) || 0
  }));

  res.json({ success: true, data });
});

export const getPublicMasterList = (type) =>
  asyncHandler(async (_req, res) => {
    const { Model } = getMasterMeta(type);
    const items = await Model.find({ isActive: true })
      .sort({ sortOrder: 1, name: 1 })
      .lean();
    res.json({ success: true, data: items });
  });

export const getPublicSettings = asyncHandler(async (_req, res) => {
  let settings = await ApplicationSetting.findOne({ singletonKey: 'DEFAULT' }).lean();
  if (!settings) {
    settings = await ApplicationSetting.create({
      singletonKey: 'DEFAULT',
      contact: {
        phone: env.contactPhone,
        email: env.contactEmail,
        whatsapp: env.whatsappNumber
      }
    });
    settings = settings.toObject();
  }

  res.json({
    success: true,
    data: {
      appName: env.appName,
      about: settings.about,
      contact: {
        phone: settings.contact?.phone || env.contactPhone,
        email: settings.contact?.email || env.contactEmail,
        whatsapp: settings.contact?.whatsapp || env.whatsappNumber
      },
      social: settings.social || { instagram: '', facebook: '', youtube: '', others: [] },
      repeatVisitPolicy: settings.repeatVisitPolicy,
      cancellationPolicy: settings.cancellationPolicy,
      visitCartPricing: settings.visitCartPricing || {
        extraPropertyMode: 'PER_EXTRA_PROPERTY',
        extraPropertyPrice: 100,
        maxPropertiesPerVisit: 10,
        overThreeMessage: 'Additional properties beyond 3 are charged at ₹100 per extra property.'
      }
    }
  });
});

export const listAdminMaster = asyncHandler(async (req, res) => {
  const { Model } = getMasterMeta(req.params.type);
  const items = await Model.find().sort({ sortOrder: 1, name: 1 }).lean();
  res.json({ success: true, data: items });
});

export const createAdminMaster = asyncHandler(async (req, res) => {
  const { type } = req.params;
  const { Model, hasSlug } = getMasterMeta(type);
  const payload = { ...req.body };

  if (hasSlug) {
    payload.slug = toSlug(payload.name);
  }

  const created = await Model.create(payload);

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'MASTER_ITEM_CREATED',
    entityType: type,
    entityId: created._id.toString(),
    after: { name: created.name },
    req
  });

  res.status(201).json({ success: true, data: created });
});

export const updateAdminMaster = asyncHandler(async (req, res) => {
  const { type, id } = req.params;
  const { Model, hasSlug } = getMasterMeta(type);
  const item = await Model.findById(id);
  if (!item) {
    throw notFound('Master item not found');
  }

  const before = item.toObject();
  Object.assign(item, req.body);
  if (hasSlug && req.body.name) {
    item.slug = toSlug(req.body.name);
  }
  await item.save();

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'MASTER_ITEM_UPDATED',
    entityType: type,
    entityId: item._id.toString(),
    before: { name: before.name, isActive: before.isActive },
    after: { name: item.name, isActive: item.isActive },
    req
  });

  res.json({ success: true, data: item });
});

export const deleteAdminMaster = asyncHandler(async (req, res) => {
  const { type, id } = req.params;
  const { Model, propertyField } = getMasterMeta(type);
  const item = await Model.findById(id);
  if (!item) {
    throw notFound('Master item not found');
  }

  if (propertyField) {
    const inUse = await Property.exists({
      isDeleted: false,
      [propertyField]: item._id
    });
    if (inUse) {
      throw conflict(
        `Cannot delete "${item.name}" because it is referenced by active properties. Deactivate it instead.`,
        'MASTER_IN_USE'
      );
    }
  } else if (type === 'owner-professions') {
    const inUse = await Property.exists({
      isDeleted: false,
      'owner.profession': item.name
    });
    if (inUse) {
      throw conflict(
        `Cannot delete "${item.name}" because it is assigned to existing properties.`,
        'MASTER_IN_USE'
      );
    }
  }

  await item.deleteOne();

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'MASTER_ITEM_DELETED',
    entityType: type,
    entityId: id,
    before: { name: item.name },
    req
  });

  res.json({ success: true, message: 'Deleted successfully' });
});

export const getAdminSettings = asyncHandler(async (_req, res) => {
  let settings = await ApplicationSetting.findOne({ singletonKey: 'DEFAULT' });
  if (!settings) {
    settings = await ApplicationSetting.create({
      singletonKey: 'DEFAULT',
      contact: {
        phone: env.contactPhone,
        email: env.contactEmail,
        whatsapp: env.whatsappNumber
      }
    });
  }
  res.json({ success: true, data: settings });
});

export const updateAdminSettings = asyncHandler(async (req, res) => {
  let settings = await ApplicationSetting.findOne({ singletonKey: 'DEFAULT' });
  if (!settings) {
    settings = new ApplicationSetting({ singletonKey: 'DEFAULT' });
  }

  const before = settings.toObject();
  const allowedFields = [
    'about',
    'contact',
    'social',
    'repeatVisitPolicy',
    'cancellationPolicy',
    'visitHoldMinutes',
    'pendingBookingExpiryMinutes',
    'visitCartPricing'
  ];

  for (const key of allowedFields) {
    if (req.body[key] !== undefined) {
      if (key === 'repeatVisitPolicy') {
        const nextPolicy = {
          ...(settings.repeatVisitPolicy?.toObject?.() || settings.repeatVisitPolicy || {}),
          ...req.body.repeatVisitPolicy
        };
        if (nextPolicy.description !== undefined) {
          nextPolicy.description = sanitizeRichHtml(nextPolicy.description);
        }
        settings.repeatVisitPolicy = nextPolicy;
        settings.markModified('repeatVisitPolicy');
      } else if (key === 'visitCartPricing') {
        const nextCart = {
          ...(settings.visitCartPricing?.toObject?.() || settings.visitCartPricing || {}),
          ...req.body.visitCartPricing
        };
        if (nextCart.extraPropertyPrice !== undefined) {
          nextCart.extraPropertyPrice = Math.max(0, Number(nextCart.extraPropertyPrice) || 0);
        }
        if (nextCart.maxPropertiesPerVisit !== undefined) {
          nextCart.maxPropertiesPerVisit = Math.max(1, Number(nextCart.maxPropertiesPerVisit) || 10);
        }
        settings.visitCartPricing = nextCart;
        settings.markModified('visitCartPricing');
      } else {
        settings[key] = req.body[key];
      }
    }
  }

  await settings.save();

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'SETTINGS_UPDATED',
    entityType: 'ApplicationSetting',
    entityId: settings._id.toString(),
    before,
    after: settings.toObject(),
    req
  });

  res.json({ success: true, message: 'Settings updated', data: settings });
});

import mongoose from 'mongoose';
import cloudinary, { isCloudinaryConfigured } from '../config/cloudinary.js';
import { env } from '../config/env.js';
import { Locality, Property, Review, RoomBooking, Visit } from '../models/index.js';
import { ApiError, badRequest, conflict, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { recordAudit } from '../services/audit.service.js';
import { escapeRegex } from '../middleware/sanitizeRequest.js';
import { isSupportedImageBuffer } from '../middleware/upload.js';

const ALLOWED_PROPERTY_STATUSES = new Set([
  'VISIT',
  'AVAILABLE',
  'BOOKED',
  'UPCOMING',
  'UNAVAILABLE'
]);

const PUBLIC_POPULATE = [
  { path: 'locality', select: 'name slug' },
  { path: 'propertyType', select: 'name' },
  { path: 'suitableFor', select: 'name' },
  { path: 'amenities', select: 'name icon' }
];

const toPublicProperty = (doc) => {
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  delete obj.owner;
  delete obj.confirmedRanges;
  return obj;
};

const parseIdList = (value) => {
  if (!value) return [];
  const raw = Array.isArray(value) ? value : String(value).split(',');
  return raw
    .map((v) => v.trim())
    .filter((v) => mongoose.Types.ObjectId.isValid(v));
};

export const listPublicProperties = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(48, Math.max(1, Number(req.query.limit) || 12));
  const skip = (page - 1) * limit;

  const filter = { isDeleted: false };

  if (req.query.locality) {
    if (mongoose.Types.ObjectId.isValid(req.query.locality)) {
      filter.locality = req.query.locality;
    } else {
      const loc = await Locality.findOne({ slug: String(req.query.locality).toLowerCase() }).lean();
      if (loc) {
        filter.locality = loc._id;
      } else {
        return res.json({
          success: true,
          data: [],
          meta: { page, limit, total: 0, totalPages: 0 }
        });
      }
    }
  }

  if (req.query.propertyType && mongoose.Types.ObjectId.isValid(req.query.propertyType)) {
    filter.propertyType = req.query.propertyType;
  }

  const suitableIds = parseIdList(req.query.suitableFor);
  if (suitableIds.length) {
    filter.suitableFor = { $in: suitableIds };
  }

  const amenityIds = parseIdList(req.query.amenities);
  if (amenityIds.length) {
    filter.amenities = { $all: amenityIds };
  }

  const minPrice = Number(req.query.minPrice);
  const maxPrice = Number(req.query.maxPrice);
  if ((req.query.minPrice && Number.isFinite(minPrice)) || (req.query.maxPrice && Number.isFinite(maxPrice))) {
    filter.pricePerDay = {};
    if (req.query.minPrice && Number.isFinite(minPrice)) filter.pricePerDay.$gte = Math.max(0, minPrice);
    if (req.query.maxPrice && Number.isFinite(maxPrice)) filter.pricePerDay.$lte = Math.max(0, maxPrice);
  }

  if (req.query.featured === 'true') {
    filter.isFeatured = true;
  }

  if (req.query.availabilityStatus && ALLOWED_PROPERTY_STATUSES.has(String(req.query.availabilityStatus))) {
    filter.availabilityStatus = String(req.query.availabilityStatus);
  }

  if (req.query.q && String(req.query.q).trim()) {
    const q = escapeRegex(req.query.q);
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } }
      ];
    }
  }

  let sort = { isFeatured: -1, createdAt: -1 };
  if (req.query.sort === 'price_asc') sort = { pricePerDay: 1, createdAt: -1 };
  else if (req.query.sort === 'price_desc') sort = { pricePerDay: -1, createdAt: -1 };
  else if (req.query.sort === 'rating_desc') sort = { rating: -1, createdAt: -1 };

  const [items, total] = await Promise.all([
    Property.find(filter)
      .select('-owner -confirmedRanges')
      .populate(PUBLIC_POPULATE)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Property.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items.map(toPublicProperty),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  });
});

export const getPublicPropertyById = asyncHandler(async (req, res) => {
  const property = await Property.findOne({ _id: req.params.id, isDeleted: false })
    .select('-owner -confirmedRanges')
    .populate(PUBLIC_POPULATE)
    .lean();

  if (!property) {
    throw notFound('Property not found');
  }

  res.json({
    success: true,
    data: toPublicProperty(property)
  });
});

export const getPropertyAvailability = asyncHandler(async (req, res) => {
  const property = await Property.findOne({ _id: req.params.id, isDeleted: false })
    .select('availabilityStatus pricePerDay checkInTime checkOutTime blockedRanges confirmedRanges')
    .lean();

  if (!property) {
    throw notFound('Property not found');
  }

  res.json({
    success: true,
    data: {
      availabilityStatus: property.availabilityStatus,
      pricePerDay: property.pricePerDay,
      checkInTime: property.checkInTime,
      checkOutTime: property.checkOutTime,
      blockedRanges: (property.blockedRanges || []).map((r) => ({
        from: r.from,
        to: r.to
      })),
      confirmedRanges: (property.confirmedRanges || []).map((r) => ({
        from: r.from,
        to: r.to
      }))
    }
  });
});

// ======================== ADMIN PROPERTY CONTROLLERS ========================

export const listAdminProperties = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { isDeleted: false };
  if (req.query.locality && mongoose.Types.ObjectId.isValid(req.query.locality)) {
    filter.locality = req.query.locality;
  }
  if (req.query.status && ALLOWED_PROPERTY_STATUSES.has(String(req.query.status))) {
    filter.availabilityStatus = String(req.query.status);
  }
  if (req.query.featured === 'true') {
    filter.isFeatured = true;
  }
  if (req.query.q && String(req.query.q).trim()) {
    const q = escapeRegex(req.query.q);
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { 'owner.name': { $regex: q, $options: 'i' } },
        { 'owner.mobile': { $regex: q, $options: 'i' } }
      ];
    }
  }

  const [items, total] = await Promise.all([
    Property.find(filter)
      .select('+owner.name +owner.mobile +owner.profession')
      .populate(PUBLIC_POPULATE)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Property.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const getAdminPropertyById = asyncHandler(async (req, res) => {
  const property = await Property.findOne({ _id: req.params.id, isDeleted: false })
    .select('+owner.name +owner.mobile +owner.profession')
    .populate(PUBLIC_POPULATE)
    .lean();

  if (!property) {
    throw notFound('Property not found');
  }

  res.json({ success: true, data: property });
});

export const createProperty = asyncHandler(async (req, res) => {
  const images = (req.body.images || []).map((img, idx) => ({
    url: img.url,
    publicId: img.publicId || '',
    order: img.order ?? idx
  }));

  const created = await Property.create({
    ...req.body,
    images
  });

  const populated = await Property.findById(created._id)
    .select('+owner.name +owner.mobile +owner.profession')
    .populate(PUBLIC_POPULATE)
    .lean();

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'PROPERTY_CREATED',
    entityType: 'Property',
    entityId: created._id.toString(),
    after: { name: created.name, pricePerDay: created.pricePerDay },
    req
  });

  res.status(201).json({
    success: true,
    message: 'Property created successfully',
    data: populated
  });
});

export const updateProperty = asyncHandler(async (req, res) => {
  const property = await Property.findOne({ _id: req.params.id, isDeleted: false }).select(
    '+owner.name +owner.mobile +owner.profession'
  );

  if (!property) {
    throw notFound('Property not found');
  }

  const before = {
    name: property.name,
    pricePerDay: property.pricePerDay,
    availabilityStatus: property.availabilityStatus
  };

  Object.assign(property, req.body);
  if (req.body.images) {
    property.images = req.body.images.map((img, idx) => ({
      url: img.url,
      publicId: img.publicId || '',
      order: img.order ?? idx
    }));
  }

  await property.save();

  const populated = await Property.findById(property._id)
    .select('+owner.name +owner.mobile +owner.profession')
    .populate(PUBLIC_POPULATE)
    .lean();

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'PROPERTY_UPDATED',
    entityType: 'Property',
    entityId: property._id.toString(),
    before,
    after: {
      name: property.name,
      pricePerDay: property.pricePerDay,
      availabilityStatus: property.availabilityStatus
    },
    req
  });

  res.json({
    success: true,
    message: 'Property updated successfully',
    data: populated
  });
});

export const deleteProperty = asyncHandler(async (req, res) => {
  const property = await Property.findOne({ _id: req.params.id, isDeleted: false });
  if (!property) {
    throw notFound('Property not found');
  }

  const hasConfirmedBookings = await RoomBooking.exists({
    $or: [{ property: property._id }, { additionalProperties: property._id }],
    status: { $in: ['BOOKED', 'CANCEL_REQUESTED'] }
  });
  if (hasConfirmedBookings) {
    throw conflict(
      'Cannot delete property while active confirmed bookings exist',
      'PROPERTY_HAS_ACTIVE_BOOKINGS'
    );
  }

  const hasPendingVisits = await Visit.exists({
    $or: [{ property: property._id }, { properties: property._id }],
    status: { $in: ['HELD', 'PENDING', 'APPROVED'] }
  });
  if (hasPendingVisits) {
    throw conflict(
      'Cannot delete property while active visits exist',
      'PROPERTY_HAS_ACTIVE_VISITS'
    );
  }

  if (isCloudinaryConfigured() && Array.isArray(property.images)) {
    const publicIds = property.images
      .map((img) => img?.publicId)
      .filter((pid) => pid && pid.startsWith('ranchi-rental-service/properties/'));
    if (publicIds.length > 0) {
      await Promise.allSettled(publicIds.map((pid) => cloudinary.uploader.destroy(pid)));
    }
  }

  await Promise.all([
    Property.deleteOne({ _id: property._id }),
    Review.deleteMany({ property: property._id })
  ]);

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'PROPERTY_DELETED',
    entityType: 'Property',
    entityId: property._id.toString(),
    before: { name: property.name },
    req
  });

  res.json({ success: true, message: 'Property deleted permanently from database' });
});

export const updatePropertyStatus = asyncHandler(async (req, res) => {
  const property = await Property.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: { availabilityStatus: req.body.availabilityStatus } },
    { new: true }
  ).populate(PUBLIC_POPULATE);

  if (!property) {
    throw notFound('Property not found');
  }

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'PROPERTY_STATUS_UPDATED',
    entityType: 'Property',
    entityId: property._id.toString(),
    after: { availabilityStatus: property.availabilityStatus },
    req
  });

  res.json({ success: true, data: property });
});

export const togglePropertyFeatured = asyncHandler(async (req, res) => {
  const property = await Property.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: { isFeatured: req.body.isFeatured } },
    { new: true }
  ).populate(PUBLIC_POPULATE);

  if (!property) {
    throw notFound('Property not found');
  }

  res.json({ success: true, data: property });
});

export const updatePropertyBlockedDates = asyncHandler(async (req, res) => {
  const property = await Property.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: { blockedRanges: req.body.blockedRanges } },
    { new: true }
  );

  if (!property) {
    throw notFound('Property not found');
  }

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'PROPERTY_BLOCKED_DATES_UPDATED',
    entityType: 'Property',
    entityId: property._id.toString(),
    after: { blockedRanges: property.blockedRanges },
    req
  });

  res.json({ success: true, data: property.blockedRanges });
});

export const reorderPropertyImages = asyncHandler(async (req, res) => {
  const images = req.body.images.map((img, idx) => ({
    url: img.url,
    publicId: img.publicId || '',
    order: idx
  }));

  const property = await Property.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: { images } },
    { new: true }
  );

  if (!property) {
    throw notFound('Property not found');
  }

  res.json({ success: true, data: property.images });
});

const uploadBufferToCloudinary = (buffer) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'ranchi-rental-service/properties',
        resource_type: 'image',
        transformation: [{ width: 1600, crop: 'limit', quality: 'auto', fetch_format: 'auto' }]
      },
      (error, result) => {
        if (error) return reject(error);
        return resolve({
          url: result.secure_url,
          publicId: result.public_id
        });
      }
    );
    stream.end(buffer);
  });

export const uploadPropertyImages = asyncHandler(async (req, res) => {
  const files = req.files || [];
  if (!files.length) {
    throw badRequest('Please select at least one image file to upload', 'NO_FILES');
  }

  for (const file of files) {
    if (!isSupportedImageBuffer(file.buffer)) {
      throw badRequest(
        'Uploaded file content does not match an allowed image format (JPG, PNG, WEBP, AVIF)',
        'INVALID_FILE_TYPE'
      );
    }
  }

  if (!isCloudinaryConfigured()) {
    throw new ApiError(
      500,
      'Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
      'CLOUDINARY_NOT_CONFIGURED'
    );
  }

  const uploaded = await Promise.all(files.map((file) => uploadBufferToCloudinary(file.buffer)));

  res.status(201).json({
    success: true,
    message: `${uploaded.length} image(s) uploaded`,
    data: uploaded
  });
});

export const deleteUploadedImage = asyncHandler(async (req, res) => {
  const publicId = String(req.query.publicId || req.params.publicId || '').trim();
  if (!publicId || !publicId.startsWith('ranchi-rental-service/properties/')) {
    throw badRequest('Valid property image publicId is required', 'INVALID_PUBLIC_ID');
  }

  if (isCloudinaryConfigured()) {
    await cloudinary.uploader.destroy(String(publicId));
  }

  res.json({ success: true, message: 'Image removed' });
});

export const generatePropertyShareLinks = asyncHandler(async (req, res) => {
  const properties = await Property.find({
    _id: { $in: req.body.propertyIds },
    isDeleted: false
  })
    .select('-owner -confirmedRanges -blockedRanges')
    .populate(PUBLIC_POPULATE)
    .lean();

  const baseUrl = env.clientUrls[0] || 'http://localhost:5173';
  const shareItems = properties.map((p) => ({
    id: p._id,
    name: p.name,
    locality: p.locality?.name || '',
    propertyType: p.propertyType?.name || '',
    suitableFor: (p.suitableFor || []).map((s) => s.name),
    amenities: (p.amenities || []).map((a) => a.name),
    pricePerDay: p.pricePerDay,
    checkInTime: p.checkInTime,
    checkOutTime: p.checkOutTime,
    availabilityStatus: p.availabilityStatus,
    image: p.images?.[0]?.url || '',
    url: `${baseUrl}/properties/${p._id}`
  }));

  res.json({
    success: true,
    data: shareItems
  });
});

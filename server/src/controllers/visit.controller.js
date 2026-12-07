import {
  ApplicationSetting,
  Property,
  User,
  Visit,
  VisitPackage,
  VisitPayment
} from '../models/index.js';
import { VISIT_SLOTS } from '../models/Visit.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { isPastDate, isValidDateString, normalizeDateQuery } from '../utils/dateHelpers.js';
import { escapeRegex } from '../middleware/sanitizeRequest.js';
import { generateCode } from '../utils/generateId.js';
import { recordAudit } from '../services/audit.service.js';
import {
  createAndEmitAdminNotification,
  createAndEmitUserNotification
} from '../services/notification.service.js';
import {
  addPropertiesToExistingVisit,
  calculateVisitCartPricing,
  checkPropertiesSlotAvailability,
  computePackagePricing,
  getSlotLabel,
  holdCartVisit,
  holdVisitSlot,
  submitVisitUtr
} from '../services/visit.service.js';

export const listPublicVisitPackages = asyncHandler(async (_req, res) => {
  const [packages, settings] = await Promise.all([
    VisitPackage.find({ isActive: true }).sort({ visitCount: 1 }).lean(),
    ApplicationSetting.findOne({ singletonKey: 'DEFAULT' }).lean()
  ]);

  const data = packages.map((pkg) => ({
    ...pkg,
    onlinePricing: computePackagePricing(pkg, 'ONLINE_UPI', 0),
    cashPricing: computePackagePricing(pkg, 'CASH', 0)
  }));

  res.json({
    success: true,
    data,
    meta: {
      repeatVisitPolicy: settings?.repeatVisitPolicy || null,
      visitHoldMinutes: settings?.visitHoldMinutes || 15,
      visitCartPricing: settings?.visitCartPricing || {
        extraPropertyMode: 'PER_EXTRA_PROPERTY',
        extraPropertyPrice: 100,
        maxPropertiesPerVisit: 10,
        overThreeMessage: 'Additional properties beyond 3 are charged at ₹100 per extra property.'
      }
    }
  });
});

export const getCartPricingQuote = asyncHandler(async (req, res) => {
  const count = Math.max(1, Number(req.query.count) || 1);
  const method = req.query.method ? String(req.query.method).toUpperCase() : 'ONLINE_UPI';
  const result = await calculateVisitCartPricing(count, 0, method);
  res.json({ success: true, data: result });
});

export const checkCartAvailability = asyncHandler(async (req, res) => {
  const slots = await checkPropertiesSlotAvailability(req.body);
  res.json({ success: true, data: slots });
});

export const holdVisitCart = asyncHandler(async (req, res) => {
  const result = await holdCartVisit({
    user: req.user,
    ...req.body,
    req
  });

  res.status(201).json({
    success: true,
    message: 'Visit slot held for 15 minutes for all selected properties. Please complete UPI payment and submit UTR.',
    data: result
  });
});

export const addPropertiesToVisit = asyncHandler(async (req, res) => {
  const updated = await addPropertiesToExistingVisit({
    user: req.user,
    visitId: req.params.id,
    propertyIds: req.body.propertyIds,
    req
  });

  res.json({
    success: true,
    message: 'Additional properties added to your visit.',
    data: updated
  });
});

export const getSlotAvailability = asyncHandler(async (req, res) => {
  const { propertyId, date } = req.query;
  if (!propertyId || !date || !isValidDateString(date)) {
    throw badRequest('Valid propertyId and YYYY-MM-DD date are required', 'INVALID_PARAMS');
  }
  if (isPastDate(date)) {
    throw badRequest('Past dates cannot be selected for visits', 'PAST_DATE');
  }

  // Release any expired holds on this property/date first
  await Visit.updateMany(
    {
      date,
      status: 'HELD',
      heldUntil: { $lt: new Date() },
      $or: [{ properties: propertyId }, { property: propertyId }]
    },
    { $set: { status: 'EXPIRED' } }
  );

  const activeVisits = await Visit.find({
    date,
    status: { $in: ['HELD', 'PENDING', 'APPROVED', 'COMPLETED'] },
    $or: [{ properties: propertyId }, { property: propertyId }]
  })
    .select('slot status user heldUntil')
    .lean();

  const slotMap = new Map(activeVisits.map((v) => [v.slot, v]));

  const slots = VISIT_SLOTS.map((s) => {
    const taken = slotMap.get(s.slot);
    if (!taken) {
      return { slot: s.slot, label: s.label, status: 'available' };
    }
    return {
      slot: s.slot,
      label: s.label,
      status: taken.status === 'HELD' ? 'held' : 'booked',
      heldByMe:
        req.user && taken.user ? taken.user.toString() === req.user._id.toString() : false,
      heldUntil: taken.status === 'HELD' ? taken.heldUntil : null
    };
  });

  res.json({ success: true, data: slots });
});

export const getMyActiveVisitPackages = asyncHandler(async (req, res) => {
  const payments = await VisitPayment.find({
    user: req.user._id,
    status: 'SUCCESS',
    $expr: { $lt: ['$visitsUsed', '$visitCount'] }
  })
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, data: payments });
});

export const holdVisit = asyncHandler(async (req, res) => {
  const result = await holdVisitSlot({
    user: req.user,
    ...req.body,
    req
  });

  res.status(201).json({
    success: true,
    message: result.usingExistingCredit
      ? 'Visit scheduled using your active visit package.'
      : 'Visit slot held for 15 minutes. Please complete UPI payment and submit UTR.',
    data: result
  });
});

export const submitVisitPaymentUtr = asyncHandler(async (req, res) => {
  const result = await submitVisitUtr({
    user: req.user,
    visitId: req.params.id,
    utr: req.body.utr,
    req
  });

  res.json({
    success: true,
    message: 'UTR submitted successfully. Awaiting admin verification.',
    data: result
  });
});

export const getMyVisits = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { user: req.user._id };
  if (req.query.status) filter.status = req.query.status;

  const [items, total] = await Promise.all([
    Visit.find(filter)
      .populate({
        path: 'property',
        select: 'name images locality propertyType pricePerDay',
        populate: [
          { path: 'locality', select: 'name' },
          { path: 'propertyType', select: 'name' }
        ]
      })
      .populate({
        path: 'properties',
        select: 'name images locality propertyType pricePerDay',
        populate: [
          { path: 'locality', select: 'name' },
          { path: 'propertyType', select: 'name' }
        ]
      })
      .populate('visitPayment')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Visit.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const getMyVisitById = asyncHandler(async (req, res) => {
  const visit = await Visit.findOne({ _id: req.params.id, user: req.user._id })
    .populate({
      path: 'property',
      select: 'name images locality propertyType pricePerDay',
      populate: [
        { path: 'locality', select: 'name' },
        { path: 'propertyType', select: 'name' }
      ]
    })
    .populate({
      path: 'properties',
      select: 'name images locality propertyType pricePerDay',
      populate: [
        { path: 'locality', select: 'name' },
        { path: 'propertyType', select: 'name' }
      ]
    })
    .populate('visitPayment')
    .lean();

  if (!visit) {
    throw notFound('Visit not found');
  }

  res.json({ success: true, data: visit });
});

export const cancelMyVisit = asyncHandler(async (req, res) => {
  const visit = await Visit.findOne({ _id: req.params.id, user: req.user._id });
  if (!visit) {
    throw notFound('Visit not found');
  }

  if (['APPROVED', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'REJECTED'].includes(visit.status)) {
    throw badRequest(
      visit.status === 'APPROVED'
        ? 'Approved visits cannot be cancelled directly. Please contact admin for cancellation support.'
        : `Cannot cancel a visit in ${visit.status} status`,
      'CANNOT_CANCEL_VISIT'
    );
  }

  visit.status = 'CANCELLED';
  visit.heldUntil = null;
  visit.cancellationReason = req.body.reason || 'Cancelled by customer';
  await visit.save();

  await createAndEmitAdminNotification({
    type: 'CANCELLATION_REQUESTED',
    socketEvent: 'cancellation:requested',
    title: 'Visit Cancelled',
    message: `Visit ${visit.code} was cancelled by ${visit.customer.name}.`,
    data: { refType: 'Visit', refId: visit._id.toString(), url: '/admin/visits' },
    requiresAction: false
  });

  await recordAudit({
    actor: req.user._id,
    actorRole: req.user.role,
    action: 'VISIT_CANCELLED_BY_USER',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    reason: visit.cancellationReason,
    req
  });

  res.json({ success: true, message: 'Visit cancelled. History preserved.', data: visit });
});

// ======================== ADMIN VISIT PACKAGES ========================

export const listAdminVisitPackages = asyncHandler(async (_req, res) => {
  const packages = await VisitPackage.find().sort({ visitCount: 1 }).lean();
  res.json({ success: true, data: packages });
});

export const createAdminVisitPackage = asyncHandler(async (req, res) => {
  const count = Number(req.body.visitCount);
  const payload = {
    ...req.body,
    name: req.body.name?.trim() || `${count} ${count === 1 ? 'Visit' : 'Visits'}`
  };
  let created;
  try {
    created = await VisitPackage.create(payload);
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict(
        `A package with Visit Count ${count} already exists. Please edit that package instead.`,
        'DUPLICATE_VISIT_COUNT'
      );
    }
    throw err;
  }
  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'VISIT_PACKAGE_CREATED',
    entityType: 'VisitPackage',
    entityId: created._id.toString(),
    after: created.toObject(),
    req
  });
  res.status(201).json({ success: true, data: created });
});

export const updateAdminVisitPackage = asyncHandler(async (req, res) => {
  const updates = { ...req.body };
  if (updates.name !== undefined && !String(updates.name).trim() && updates.visitCount) {
    const count = Number(updates.visitCount);
    updates.name = `${count} ${count === 1 ? 'Visit' : 'Visits'}`;
  }
  let pkg;
  try {
    pkg = await VisitPackage.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict(
        'Another package already uses this Visit Count.',
        'DUPLICATE_VISIT_COUNT'
      );
    }
    throw err;
  }
  if (!pkg) throw notFound('Visit package not found');
  res.json({ success: true, data: pkg });
});

export const toggleAdminVisitPackage = asyncHandler(async (req, res) => {
  const pkg = await VisitPackage.findById(req.params.id);
  if (!pkg) throw notFound('Visit package not found');
  pkg.isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : !pkg.isActive;
  await pkg.save();
  res.json({ success: true, data: pkg });
});

export const deleteAdminVisitPackage = asyncHandler(async (req, res) => {
  const pkg = await VisitPackage.findByIdAndDelete(req.params.id);
  if (!pkg) throw notFound('Visit package not found');
  res.json({ success: true, message: 'Visit package deleted' });
});

// ======================== ADMIN VISITS ========================

export const listAdminVisits = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  const targetDate = normalizeDateQuery(req.query.date);
  if (targetDate) {
    if (!isValidDateString(targetDate)) {
      throw badRequest('Invalid date filter; expected YYYY-MM-DD', 'INVALID_DATE');
    }
    filter.date = targetDate;
  }
  if (req.query.propertyId) {
    filter.$or = [{ properties: req.query.propertyId }, { property: req.query.propertyId }];
  }
  if (req.query.source === 'ONLINE') {
    filter.visitSource = { $in: ['ONLINE', null] };
  } else if (req.query.source === 'OFFLINE') {
    filter.visitSource = 'OFFLINE';
  }

  if (req.query.q && String(req.query.q).trim()) {
    const q = escapeRegex(req.query.q);
    if (q) {
      const matchedProps = await Property.find({ name: { $regex: q, $options: 'i' } })
        .select('_id')
        .lean();
      const matchedPropIds = matchedProps.map((p) => p._id);
      const matchedPayments = await VisitPayment.find({
        $or: [{ utr: { $regex: q, $options: 'i' } }, { code: { $regex: q, $options: 'i' } }]
      })
        .select('_id')
        .lean();
      const matchedPayIds = matchedPayments.map((p) => p._id);

      const searchClause = [
        { code: { $regex: q, $options: 'i' } },
        { 'customer.name': { $regex: q, $options: 'i' } },
        { 'customer.mobile': { $regex: q, $options: 'i' } },
        { 'customer.email': { $regex: q, $options: 'i' } },
        ...(matchedPropIds.length
          ? [{ property: { $in: matchedPropIds } }, { properties: { $in: matchedPropIds } }]
          : []),
        ...(matchedPayIds.length ? [{ visitPayment: { $in: matchedPayIds } }] : [])
      ];

      if (filter.$or) {
        filter.$and = [{ $or: filter.$or }, { $or: searchClause }];
        delete filter.$or;
      } else {
        filter.$or = searchClause;
      }
    }
  }

  const [items, total] = await Promise.all([
    Visit.find(filter)
      .populate('user', 'name email mobile')
      .populate({
        path: 'property',
        select: 'name locality propertyType pricePerDay checkInTime checkOutTime images',
        populate: [
          { path: 'locality', select: 'name' },
          { path: 'propertyType', select: 'name' }
        ]
      })
      .populate({
        path: 'additionalProperties',
        select: 'name locality propertyType pricePerDay checkInTime checkOutTime',
        populate: [
          { path: 'locality', select: 'name' },
          { path: 'propertyType', select: 'name' }
        ]
      })
      .populate({
        path: 'properties',
        select: 'name locality propertyType pricePerDay checkInTime checkOutTime images',
        populate: [
          { path: 'locality', select: 'name' },
          { path: 'propertyType', select: 'name' }
        ]
      })
      .populate('visitPayment')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Visit.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const createAdminOfflineVisit = asyncHandler(async (req, res) => {
  const {
    userId,
    propertyId,
    additionalPropertyIds = [],
    date,
    slot,
    status = 'APPROVED',
    customer,
    offlinePayment
  } = req.body;

  if (!isValidDateString(date)) {
    throw badRequest('Visit date must be in YYYY-MM-DD format', 'INVALID_VISIT_DATE');
  }

  const slotLabel = getSlotLabel(slot);
  if (!slotLabel) {
    throw badRequest('Invalid visit time slot', 'INVALID_SLOT');
  }

  const uniqueAdditionalIds = [
    ...new Set(additionalPropertyIds.filter((id) => String(id) !== String(propertyId)))
  ];

  const [property, additionalProps, linkedUser] = await Promise.all([
    Property.findOne({ _id: propertyId, isDeleted: false }).lean(),
    uniqueAdditionalIds.length
      ? Property.find({ _id: { $in: uniqueAdditionalIds }, isDeleted: false }).lean()
      : [],
    userId ? User.findById(userId).lean() : null
  ]);

  if (!property) throw notFound('Selected property not found');
  if (additionalProps.length !== uniqueAdditionalIds.length) {
    throw badRequest('One or more additional properties were not found', 'INVALID_PROPERTIES');
  }
  if (userId && !linkedUser) {
    throw notFound('Selected customer user not found');
  }

  let visit;
  try {
    visit = await Visit.create({
      code: generateCode('VIS'),
      user: linkedUser ? linkedUser._id : null,
      visitSource: 'OFFLINE',
      property: property._id,
      additionalProperties: additionalProps.map((p) => p._id),
      date,
      slot,
      slotLabel,
      status,
      isLocked: true,
      customer: {
        name: customer.name,
        email: customer.email || linkedUser?.email || '',
        mobile: customer.mobile,
        profession: customer.profession,
        peopleCount: customer.peopleCount,
        finalBookingAround: customer.finalBookingAround || ''
      },
      totalCharges: Number(offlinePayment?.amount || 0),
      offlinePayment: offlinePayment || {
        method: 'NONE',
        amount: 0,
        status: 'UNPAID',
        notes: ''
      },
      approvedBy: status === 'APPROVED' || status === 'COMPLETED' ? req.user._id : null,
      approvedAt: status === 'APPROVED' || status === 'COMPLETED' ? new Date() : null
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict(
        'This property + date + time slot is already reserved by an active visit',
        'SLOT_UNAVAILABLE'
      );
    }
    throw err;
  }

  const populated = await Visit.findById(visit._id)
    .populate('user', 'name email mobile')
    .populate({
      path: 'property',
      select: 'name locality propertyType pricePerDay checkInTime checkOutTime',
      populate: [
        { path: 'locality', select: 'name' },
        { path: 'propertyType', select: 'name' }
      ]
    })
    .populate({
      path: 'additionalProperties',
      select: 'name locality propertyType pricePerDay',
      populate: [
        { path: 'locality', select: 'name' },
        { path: 'propertyType', select: 'name' }
      ]
    })
    .lean();

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'OFFLINE_VISIT_CREATED',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    after: {
      code: visit.code,
      propertyId: property._id,
      additionalPropertyIds: uniqueAdditionalIds,
      date,
      slot
    },
    req
  });

  res.status(201).json({
    success: true,
    message: 'Offline visit registered successfully',
    data: populated
  });
});

export const approveAdminVisit = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.id);
  if (!visit) throw notFound('Visit not found');

  if (visit.status === 'APPROVED' || visit.status === 'COMPLETED') {
    return res.json({ success: true, data: visit });
  }

  if (visit.status === 'EXPIRED' || visit.status === 'CANCELLED') {
    throw badRequest(`Cannot approve a ${visit.status} visit`);
  }

  if (visit.visitSource !== 'OFFLINE' || visit.visitPayment) {
    const payment = await VisitPayment.findById(visit.visitPayment);
    if (!payment || payment.status !== 'SUCCESS') {
      throw badRequest(
        'Verify and approve the Visit Payment first before approving the visit',
        'PAYMENT_NOT_VERIFIED'
      );
    }

    const alreadyCounted = (payment.usageHistory || []).some(
      (u) => u.visit.toString() === visit._id.toString()
    );

    if (!alreadyCounted) {
      const consumed = await VisitPayment.findOneAndUpdate(
        { _id: payment._id, $expr: { $lt: ['$visitsUsed', '$visitCount'] } },
        {
          $inc: { visitsUsed: 1 },
          $push: { usageHistory: { visit: visit._id, property: visit.property, usedAt: new Date() } }
        },
        { new: true }
      );
      if (!consumed) {
        throw conflict('All visits in this package have already been used', 'PACKAGE_EXHAUSTED');
      }
    }
  }

  visit.status = 'APPROVED';
  visit.heldUntil = null;
  visit.isLocked = true;
  visit.approvedBy = req.user._id;
  visit.approvedAt = new Date();
  await visit.save();

  if (visit.user) {
    await createAndEmitUserNotification({
      userId: visit.user,
      type: 'VISIT_APPROVED',
      socketEvent: 'visit:approved',
      title: 'Property Visit Approved',
      message: `Your visit ${visit.code} on ${visit.date} (${visit.slotLabel}) has been approved.`,
      data: { refType: 'Visit', refId: visit._id.toString(), url: '/my-visits' }
    });
  }

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'VISIT_APPROVED',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    req
  });

  res.json({ success: true, message: 'Visit approved', data: visit });
});

export const rejectAdminVisit = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.id);
  if (!visit) throw notFound('Visit not found');

  visit.status = 'REJECTED';
  visit.heldUntil = null;
  visit.rejectionReason = req.body.reason || 'Rejected by admin';
  await visit.save();

  if (visit.user) {
    await createAndEmitUserNotification({
      userId: visit.user,
      type: 'VISIT_REJECTED',
      socketEvent: 'visit:rejected',
      title: 'Property Visit Rejected',
      message: `Your visit ${visit.code} was rejected: ${visit.rejectionReason}`,
      data: { refType: 'Visit', refId: visit._id.toString(), url: '/my-visits' }
    });
  }

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'VISIT_REJECTED',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    reason: visit.rejectionReason,
    req
  });

  res.json({ success: true, message: 'Visit rejected and slot released', data: visit });
});

export const completeAdminVisit = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.id);
  if (!visit) throw notFound('Visit not found');

  if (visit.status !== 'APPROVED') {
    throw badRequest('Only approved visits can be marked completed');
  }

  visit.status = 'COMPLETED';
  await visit.save();

  res.json({ success: true, message: 'Visit marked as completed', data: visit });
});

export const recordAdminCashVisit = asyncHandler(async (req, res) => {
  const { userId, propertyId, packageId, date, slot, customer, notes } = req.body;

  if (!isValidDateString(date) || isPastDate(date)) {
    throw badRequest('Visit date must be today or future');
  }

  const slotLabel = getSlotLabel(slot);
  if (!slotLabel) throw badRequest('Invalid slot');

  const [user, property, pkg] = await Promise.all([
    User.findById(userId),
    Property.findOne({ _id: propertyId, isDeleted: false }),
    VisitPackage.findById(packageId)
  ]);

  if (!user) throw notFound('Customer not found');
  if (!property) throw notFound('Property not found');
  if (!pkg) throw notFound('Visit package not found');

  // Cash payments receive NO online discount
  const pricing = computePackagePricing(pkg, 'CASH', 0);

  const payment = await VisitPayment.create({
    code: generateCode('VPAY'),
    user: user._id,
    package: pkg._id,
    packageName: pkg.name,
    visitCount: pkg.visitCount,
    visitsUsed: 1,
    totalAmount: pricing.totalAmount,
    discount: 0,
    finalAmount: pricing.finalAmount,
    method: 'CASH',
    status: 'SUCCESS',
    submittedAt: new Date(),
    verifiedBy: req.user._id,
    verifiedAt: new Date(),
    recordedByAdmin: req.user._id,
    notes: notes || 'Cash payment recorded by admin'
  });

  let visit;
  try {
    visit = await Visit.create({
      code: generateCode('VIS'),
      user: user._id,
      property: property._id,
      package: pkg._id,
      visitPayment: payment._id,
      date,
      slot,
      slotLabel,
      status: 'APPROVED',
      isLocked: true,
      customer,
      approvedBy: req.user._id,
      approvedAt: new Date()
    });
  } catch (err) {
    await payment.deleteOne();
    if (err?.code === 11000) {
      throw conflict('Selected visit slot is already taken', 'SLOT_UNAVAILABLE');
    }
    throw err;
  }

  payment.usageHistory.push({ visit: visit._id, property: property._id, usedAt: new Date() });
  await payment.save();

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'CASH_VISIT_RECORDED',
    entityType: 'VisitPayment',
    entityId: payment._id.toString(),
    after: { method: 'CASH', finalAmount: payment.finalAmount, visitCode: visit.code },
    req
  });

  res.status(201).json({
    success: true,
    message: 'Cash visit payment recorded and visit approved',
    data: { visit, payment }
  });
});

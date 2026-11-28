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
import { isPastDate, isValidDateString } from '../utils/dateHelpers.js';
import { generateCode } from '../utils/generateId.js';
import { recordAudit } from '../services/audit.service.js';
import {
  createAndEmitAdminNotification,
  createAndEmitUserNotification
} from '../services/notification.service.js';
import {
  computePackagePricing,
  getSlotLabel,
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
      visitHoldMinutes: settings?.visitHoldMinutes || 15
    }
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
    { property: propertyId, date, status: 'HELD', heldUntil: { $lt: new Date() } },
    { $set: { status: 'EXPIRED' } }
  );

  const activeVisits = await Visit.find({
    property: propertyId,
    date,
    status: { $in: ['HELD', 'PENDING', 'APPROVED', 'COMPLETED'] }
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
      heldByMe: req.user ? taken.user.toString() === req.user._id.toString() : false,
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
        select: 'name images locality propertyType',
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

  if (['COMPLETED', 'CANCELLED', 'EXPIRED', 'REJECTED'].includes(visit.status)) {
    throw badRequest(`Cannot cancel a visit in ${visit.status} status`);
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
  const created = await VisitPackage.create(req.body);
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
  const pkg = await VisitPackage.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true
  });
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
  if (req.query.date) filter.date = req.query.date;
  if (req.query.propertyId) filter.property = req.query.propertyId;

  const [items, total] = await Promise.all([
    Visit.find(filter)
      .populate('user', 'name email mobile')
      .populate({
        path: 'property',
        select: 'name locality propertyType',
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

export const approveAdminVisit = asyncHandler(async (req, res) => {
  const visit = await Visit.findById(req.params.id);
  if (!visit) throw notFound('Visit not found');

  if (visit.status === 'APPROVED' || visit.status === 'COMPLETED') {
    return res.json({ success: true, data: visit });
  }

  if (visit.status === 'EXPIRED' || visit.status === 'CANCELLED') {
    throw badRequest(`Cannot approve a ${visit.status} visit`);
  }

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

  visit.status = 'APPROVED';
  visit.heldUntil = null;
  visit.approvedBy = req.user._id;
  visit.approvedAt = new Date();
  await visit.save();

  await createAndEmitUserNotification({
    userId: visit.user,
    type: 'VISIT_APPROVED',
    socketEvent: 'visit:approved',
    title: 'Property Visit Approved',
    message: `Your visit ${visit.code} on ${visit.date} (${visit.slotLabel}) has been approved.`,
    data: { refType: 'Visit', refId: visit._id.toString(), url: '/my-visits' }
  });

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

  await createAndEmitUserNotification({
    userId: visit.user,
    type: 'VISIT_REJECTED',
    socketEvent: 'visit:rejected',
    title: 'Property Visit Rejected',
    message: `Your visit ${visit.code} was rejected: ${visit.rejectionReason}`,
    data: { refType: 'Visit', refId: visit._id.toString(), url: '/my-visits' }
  });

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

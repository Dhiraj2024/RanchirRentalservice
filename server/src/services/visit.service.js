import {
  ApplicationSetting,
  Property,
  Visit,
  VisitPackage,
  VisitPayment
} from '../models/index.js';
import { VISIT_SLOTS } from '../models/Visit.js';
import { badRequest, conflict, gone, notFound } from '../utils/ApiError.js';
import { addMinutes, isPastDate, isValidDateString } from '../utils/dateHelpers.js';
import { generateCode } from '../utils/generateId.js';
import { recordAudit } from './audit.service.js';
import { createAndEmitAdminNotification } from './notification.service.js';
import { reserveActiveUtr } from './payment.service.js';

export const computePackagePricing = (pkg, method = 'ONLINE_UPI', repeatVisitFee = 0) => {
  const basePrice = Number(pkg.price);
  let discount = 0;

  if (method === 'ONLINE_UPI' && pkg.onlineDiscountValue > 0) {
    if (pkg.onlineDiscountType === 'PERCENT') {
      discount = Math.round((basePrice * pkg.onlineDiscountValue) / 100);
    } else {
      discount = Math.min(basePrice, Number(pkg.onlineDiscountValue));
    }
  }

  const finalAmount = Math.max(0, basePrice - discount + Number(repeatVisitFee || 0));
  return { totalAmount: basePrice, discount, repeatVisitFee: Number(repeatVisitFee || 0), finalAmount };
};

export const checkRepeatVisitPolicy = async ({ userId, propertyId }) => {
  const settings = await ApplicationSetting.findOne({ singletonKey: 'DEFAULT' }).lean();
  const policy = settings?.repeatVisitPolicy || {
    enabled: true,
    windowDays: 7,
    action: 'ALLOW_WITH_EXTRA_FEE',
    extraCharge: 50,
    description: 'Repeat visits within 7 days may carry an extra fee.'
  };

  if (!policy.enabled) {
    return { isRepeatVisit: false, repeatVisitFee: 0, policy };
  }

  const windowStart = new Date(Date.now() - policy.windowDays * 24 * 60 * 60 * 1000);
  const recentVisit = await Visit.findOne({
    user: userId,
    property: propertyId,
    status: { $in: ['PENDING', 'APPROVED', 'COMPLETED'] },
    createdAt: { $gte: windowStart }
  }).lean();

  if (!recentVisit) {
    return { isRepeatVisit: false, repeatVisitFee: 0, policy };
  }

  if (policy.action === 'BLOCK') {
    throw conflict(
      `Repeat visits to the same property within ${policy.windowDays} days are not allowed under current policy.`,
      'REPEAT_VISIT_BLOCKED'
    );
  }

  const repeatVisitFee = policy.action === 'ALLOW_WITH_EXTRA_FEE' ? Number(policy.extraCharge || 0) : 0;
  return { isRepeatVisit: true, repeatVisitFee, policy };
};

export const getSlotLabel = (slotNumber) => {
  const found = VISIT_SLOTS.find((s) => s.slot === Number(slotNumber));
  return found ? found.label : null;
};

export const holdVisitSlot = async ({
  user,
  propertyId,
  date,
  slot,
  packageId,
  existingVisitPaymentId,
  customer,
  req
}) => {
  if (!isValidDateString(date) || isPastDate(date)) {
    throw badRequest('Visit date must be today or a future date', 'INVALID_VISIT_DATE');
  }

  const slotLabel = getSlotLabel(slot);
  if (!slotLabel) {
    throw badRequest('Invalid visit time slot', 'INVALID_SLOT');
  }

  const property = await Property.findOne({ _id: propertyId, isDeleted: false }).lean();
  if (!property) {
    throw notFound('Property not found');
  }

  // Expire any stale holds for this slot before reserving
  await Visit.updateMany(
    { property: propertyId, date, slot, status: 'HELD', heldUntil: { $lt: new Date() } },
    { $set: { status: 'EXPIRED' } }
  );

  const { isRepeatVisit, repeatVisitFee, policy } = await checkRepeatVisitPolicy({
    userId: user._id,
    propertyId
  });

  const settings = await ApplicationSetting.findOne({ singletonKey: 'DEFAULT' }).lean();
  const holdMinutes = settings?.visitHoldMinutes || 15;
  const heldUntil = addMinutes(new Date(), holdMinutes);

  let visitPayment = null;
  let pkg = null;
  let usingExistingCredit = false;

  if (existingVisitPaymentId) {
    visitPayment = await VisitPayment.findOne({
      _id: existingVisitPaymentId,
      user: user._id,
      status: 'SUCCESS',
      $expr: { $lt: ['$visitsUsed', '$visitCount'] }
    });
    if (!visitPayment) {
      throw badRequest(
        'Selected visit package has no remaining visits or is not approved yet',
        'NO_PACKAGE_CREDITS'
      );
    }
    pkg = await VisitPackage.findById(visitPayment.package).lean();
    usingExistingCredit = true;
  } else {
    if (!packageId) {
      throw badRequest('Please select a visit package', 'PACKAGE_REQUIRED');
    }
    pkg = await VisitPackage.findOne({ _id: packageId, isActive: true }).lean();
    if (!pkg) {
      throw notFound('Visit package not found or inactive');
    }
  }

  let visit;
  try {
    visit = await Visit.create({
      code: generateCode('VIS'),
      user: user._id,
      property: property._id,
      package: pkg?._id || null,
      visitPayment: visitPayment?._id || null,
      date,
      slot,
      slotLabel,
      status: usingExistingCredit ? 'PENDING' : 'HELD',
      heldUntil: usingExistingCredit ? null : heldUntil,
      customer,
      isRepeatVisit,
      repeatVisitFee
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict(
        'This visit slot is currently held or already booked by another customer',
        'SLOT_UNAVAILABLE'
      );
    }
    throw err;
  }

  if (!usingExistingCredit) {
    const pricing = computePackagePricing(pkg, 'ONLINE_UPI', repeatVisitFee);
    visitPayment = await VisitPayment.create({
      code: generateCode('VPAY'),
      user: user._id,
      package: pkg._id,
      packageName: pkg.name,
      visitCount: pkg.visitCount,
      visitsUsed: 0,
      totalAmount: pricing.totalAmount,
      discount: pricing.discount,
      repeatVisitFee: pricing.repeatVisitFee,
      finalAmount: pricing.finalAmount,
      method: 'ONLINE_UPI',
      status: 'PENDING'
    });
    visit.visitPayment = visitPayment._id;
    await visit.save();
  } else {
    await createAndEmitAdminNotification({
      type: 'VISIT_REQUESTED',
      socketEvent: 'visit:requested',
      title: 'New Visit Scheduled (Package Credit)',
      message: `${customer.name} requested a visit for ${property.name} on ${date} (${slotLabel}).`,
      data: { refType: 'Visit', refId: visit._id.toString(), url: '/admin/visits' },
      requiresAction: true
    });
  }

  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: usingExistingCredit ? 'VISIT_CREATED_WITH_PACKAGE' : 'VISIT_SLOT_HELD',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    after: { date, slot, status: visit.status, heldUntil: visit.heldUntil },
    req
  });

  return { visit, visitPayment, policy, usingExistingCredit };
};

export const submitVisitUtr = async ({ user, visitId, utr, req }) => {
  const visit = await Visit.findOne({ _id: visitId, user: user._id });
  if (!visit) {
    throw notFound('Visit record not found');
  }

  if (visit.status === 'EXPIRED' || visit.status === 'CANCELLED') {
    throw gone('This visit hold has expired or was cancelled', 'VISIT_EXPIRED');
  }

  if (visit.status === 'HELD' && visit.heldUntil && visit.heldUntil.getTime() < Date.now()) {
    visit.status = 'EXPIRED';
    await visit.save();
    throw gone(
      'Your 15-minute slot hold expired before UTR submission. Please select an available slot again.',
      'HOLD_EXPIRED'
    );
  }

  const payment = await VisitPayment.findById(visit.visitPayment);
  if (!payment) {
    throw notFound('Associated visit payment record not found');
  }

  if (payment.status === 'SUCCESS') {
    throw conflict('Payment for this visit is already verified', 'ALREADY_PAID');
  }

  if (payment.status === 'PENDING' && payment.utr) {
    throw conflict('UTR already submitted and awaiting admin verification', 'UTR_ALREADY_SUBMITTED');
  }

  await reserveActiveUtr({
    utr,
    paymentType: 'VISIT',
    paymentId: payment._id,
    userId: user._id
  });

  payment.utr = utr;
  payment.status = 'PENDING';
  payment.rejectionReason = '';
  payment.submittedAt = new Date();
  await payment.save();

  visit.status = 'PENDING';
  visit.heldUntil = null;
  await visit.save();

  await createAndEmitAdminNotification({
    type: 'UTR_SUBMITTED',
    socketEvent: 'utr:submitted',
    title: 'Visit UTR Submitted',
    message: `${visit.customer.name} submitted UTR ${utr} (₹${payment.finalAmount}) for visit ${visit.code}.`,
    data: { refType: 'VisitPayment', refId: payment._id.toString(), url: '/admin/payments' },
    requiresAction: true
  });

  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'VISIT_UTR_SUBMITTED',
    entityType: 'VisitPayment',
    entityId: payment._id.toString(),
    after: { utr, visitCode: visit.code },
    req
  });

  return { visit, payment };
};

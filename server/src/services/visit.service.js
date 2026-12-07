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
    $or: [{ properties: propertyId }, { property: propertyId }],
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
      isLocked: usingExistingCredit,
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
  visit.isLocked = true;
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

const DEFAULT_CART_TIERS = { 1: 150, 2: 250, 3: 399 };

export const calculateVisitCartPricing = async (
  propertyCount,
  repeatVisitFee = 0,
  method = 'ONLINE_UPI'
) => {
  const count = Math.max(1, Number(propertyCount) || 1);
  const [packages, settings] = await Promise.all([
    VisitPackage.find({ isActive: true }).sort({ visitCount: 1 }).lean(),
    ApplicationSetting.findOne({ singletonKey: 'DEFAULT' }).lean()
  ]);

  const cartPolicy = settings?.visitCartPricing || {
    extraPropertyMode: 'PER_EXTRA_PROPERTY',
    extraPropertyPrice: 100,
    maxPropertiesPerVisit: 10,
    overThreeMessage: 'Additional properties beyond 3 are charged at ₹100 per extra property.'
  };

  if (count > 3 && cartPolicy.extraPropertyMode === 'BLOCK_WITH_MESSAGE') {
    return {
      allowed: false,
      message:
        cartPolicy.overThreeMessage ||
        'Maximum 3 properties can be selected per visit. Please contact admin for more.',
      propertyCount: count,
      cartPolicy
    };
  }

  if (count > (cartPolicy.maxPropertiesPerVisit || 10)) {
    return {
      allowed: false,
      message: `You can select up to ${cartPolicy.maxPropertiesPerVisit || 10} properties per visit.`,
      propertyCount: count,
      cartPolicy
    };
  }

  const exactPkg = packages.find((p) => p.visitCount === count);
  if (exactPkg) {
    const pricing = computePackagePricing(exactPkg, method, repeatVisitFee);
    const onlinePricing = computePackagePricing(exactPkg, 'ONLINE_UPI', repeatVisitFee);
    const cashPricing = computePackagePricing(exactPkg, 'CASH', repeatVisitFee);
    return {
      allowed: true,
      package: exactPkg,
      packageName: exactPkg.name,
      propertyCount: count,
      method,
      ...pricing,
      onlineFinalAmount: onlinePricing.finalAmount,
      offlineFinalAmount: cashPricing.finalAmount,
      cartPolicy
    };
  }

  if (count <= 3) {
    const basePrice = DEFAULT_CART_TIERS[count] ?? 150;
    const fee = Number(repeatVisitFee || 0);
    return {
      allowed: true,
      package: null,
      packageName: `${count} Property Visit${count > 1 ? 's' : ''}`,
      propertyCount: count,
      method,
      totalAmount: basePrice,
      discount: 0,
      repeatVisitFee: fee,
      finalAmount: basePrice + fee,
      onlineFinalAmount: basePrice + fee,
      offlineFinalAmount: basePrice + fee,
      cartPolicy
    };
  }

  const pkg3 = packages.find((p) => p.visitCount === 3);
  const pkg3Base = pkg3 ? Number(pkg3.price) : 399;
  const pkg3OnlinePricing = pkg3
    ? computePackagePricing(pkg3, 'ONLINE_UPI', 0)
    : { discount: 0 };
  const extraCount = count - 3;
  const extraFee = extraCount * Number(cartPolicy.extraPropertyPrice ?? 100);
  const baseTotal = pkg3Base + extraFee;
  const onlineDiscount = method === 'ONLINE_UPI' ? pkg3OnlinePricing.discount : 0;
  const fee = Number(repeatVisitFee || 0);

  return {
    allowed: true,
    package: pkg3 || null,
    packageName: `${count} Property Visits (3 + ${extraCount} extra)`,
    propertyCount: count,
    method,
    totalAmount: baseTotal,
    discount: onlineDiscount,
    repeatVisitFee: fee,
    finalAmount: Math.max(0, baseTotal - onlineDiscount + fee),
    onlineFinalAmount: Math.max(0, baseTotal - pkg3OnlinePricing.discount + fee),
    offlineFinalAmount: Math.max(0, baseTotal + fee),
    cartPolicy
  };
};

export const checkPropertiesSlotAvailability = async ({ propertyIds, date }) => {
  if (!isValidDateString(date)) {
    throw badRequest('Valid YYYY-MM-DD date is required', 'INVALID_VISIT_DATE');
  }
  if (isPastDate(date)) {
    throw badRequest('Past dates cannot be selected for visits', 'PAST_DATE');
  }

  const uniqueIds = [...new Set(propertyIds.map(String))];
  const props = await Property.find({ _id: { $in: uniqueIds }, isDeleted: false })
    .select('name')
    .lean();

  if (props.length !== uniqueIds.length) {
    throw notFound('One or more selected properties were not found');
  }

  const propNameMap = new Map(props.map((p) => [p._id.toString(), p.name]));

  // Release any expired holds on this date for these properties
  await Visit.updateMany(
    {
      date,
      status: 'HELD',
      heldUntil: { $lt: new Date() },
      $or: [{ properties: { $in: uniqueIds } }, { property: { $in: uniqueIds } }]
    },
    { $set: { status: 'EXPIRED' } }
  );

  const activeVisits = await Visit.find({
    date,
    status: { $in: ['HELD', 'PENDING', 'APPROVED', 'COMPLETED'] },
    $or: [{ properties: { $in: uniqueIds } }, { property: { $in: uniqueIds } }]
  })
    .select('slot status property properties')
    .lean();

  const slots = VISIT_SLOTS.map((s) => {
    const conflicts = [];
    for (const v of activeVisits) {
      if (v.slot !== s.slot) continue;
      const bookedPropIds = new Set(
        [v.property, ...(v.properties || [])].filter(Boolean).map((id) => id.toString())
      );
      for (const pid of uniqueIds) {
        if (bookedPropIds.has(pid) && !conflicts.some((c) => c.propertyId === pid)) {
          conflicts.push({
            propertyId: pid,
            propertyName: propNameMap.get(pid) || 'Selected Property',
            status: v.status === 'HELD' ? 'held' : 'booked'
          });
        }
      }
    }

    return {
      slot: s.slot,
      label: s.label,
      available: conflicts.length === 0,
      conflicts
    };
  });

  return slots;
};

export const holdCartVisit = async ({ user, propertyIds, date, slot, customer, req }) => {
  if (!isValidDateString(date) || isPastDate(date)) {
    throw badRequest('Visit date must be today or a future date', 'INVALID_VISIT_DATE');
  }

  const slotLabel = getSlotLabel(slot);
  if (!slotLabel) {
    throw badRequest('Invalid visit time slot', 'INVALID_SLOT');
  }

  const uniqueIds = [...new Set(propertyIds.map(String))];
  const props = await Property.find({ _id: { $in: uniqueIds }, isDeleted: false })
    .select('name')
    .lean();

  if (props.length !== uniqueIds.length) {
    throw notFound('One or more selected properties are no longer available');
  }

  const propNameMap = new Map(props.map((p) => [p._id.toString(), p.name]));

  const activeHeldCount = await Visit.countDocuments({
    user: user._id,
    status: 'HELD',
    heldUntil: { $gte: new Date() }
  });
  if (activeHeldCount >= 3) {
    throw badRequest(
      'You already have 3 active visit slot holds awaiting payment. Complete or cancel an existing hold first.',
      'TOO_MANY_ACTIVE_HOLDS'
    );
  }

  // Expire any stale holds for these properties on this date/slot
  await Visit.updateMany(
    {
      date,
      slot,
      status: 'HELD',
      heldUntil: { $lt: new Date() },
      $or: [{ properties: { $in: uniqueIds } }, { property: { $in: uniqueIds } }]
    },
    { $set: { status: 'EXPIRED' } }
  );

  // Check per-property slot availability
  const conflictingVisits = await Visit.find({
    date,
    slot,
    status: { $in: ['HELD', 'PENDING', 'APPROVED', 'COMPLETED'] },
    $or: [{ properties: { $in: uniqueIds } }, { property: { $in: uniqueIds } }]
  })
    .select('property properties status')
    .lean();

  if (conflictingVisits.length > 0) {
    const conflictNames = [];
    for (const v of conflictingVisits) {
      const takenSet = new Set(
        [v.property, ...(v.properties || [])].filter(Boolean).map((id) => id.toString())
      );
      for (const pid of uniqueIds) {
        if (takenSet.has(pid)) {
          const name = propNameMap.get(pid);
          if (name && !conflictNames.includes(name)) conflictNames.push(name);
        }
      }
    }
    throw conflict(
      `Selected slot (${slotLabel}) is unavailable for: ${conflictNames.join(', ')}. Please choose another time or remove the unavailable property.`,
      'SLOT_UNAVAILABLE',
      conflictNames.map((name) => ({ field: 'slot', message: `${name} is unavailable at ${slotLabel}` }))
    );
  }

  // Check repeat visit policy across selected properties
  let isRepeatVisit = false;
  let maxRepeatFee = 0;
  let policy = null;
  for (const pid of uniqueIds) {
    const check = await checkRepeatVisitPolicy({ userId: user._id, propertyId: pid });
    policy = check.policy;
    if (check.isRepeatVisit) {
      isRepeatVisit = true;
      if (check.repeatVisitFee > maxRepeatFee) {
        maxRepeatFee = check.repeatVisitFee;
      }
    }
  }

  const pricing = await calculateVisitCartPricing(uniqueIds.length, maxRepeatFee);
  if (!pricing.allowed) {
    throw badRequest(pricing.message, 'VISIT_CART_LIMIT_EXCEEDED');
  }

  const settings = await ApplicationSetting.findOne({ singletonKey: 'DEFAULT' }).lean();
  const holdMinutes = settings?.visitHoldMinutes || 15;
  const heldUntil = addMinutes(new Date(), holdMinutes);

  let visit;
  try {
    visit = await Visit.create({
      code: generateCode('VIS'),
      user: user._id,
      visitSource: 'ONLINE',
      property: uniqueIds[0],
      additionalProperties: uniqueIds.slice(1),
      properties: uniqueIds,
      propertyCount: uniqueIds.length,
      totalCharges: pricing.finalAmount,
      package: pricing.package?._id || null,
      date,
      slot,
      slotLabel,
      status: 'HELD',
      heldUntil,
      customer: {
        ...customer,
        email: customer.email || user.email || ''
      },
      isRepeatVisit,
      repeatVisitFee: maxRepeatFee
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict(
        'One or more selected properties were just reserved for this slot. Please recheck slot availability.',
        'SLOT_UNAVAILABLE'
      );
    }
    throw err;
  }

  let visitPayment;
  try {
    visitPayment = await VisitPayment.create({
      code: generateCode('VPAY'),
      user: user._id,
      package: pricing.package?._id || null,
      packageName: pricing.packageName,
      visitCount: 1,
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
  } catch (err) {
    await Visit.findByIdAndDelete(visit._id).catch(() => {});
    throw err;
  }

  const populatedVisit = await Visit.findById(visit._id)
    .populate({
      path: 'properties',
      select: 'name images locality propertyType pricePerDay',
      populate: [
        { path: 'locality', select: 'name' },
        { path: 'propertyType', select: 'name' }
      ]
    })
    .lean();

  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'VISIT_CART_HELD',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    after: {
      code: visit.code,
      propertyCount: uniqueIds.length,
      totalCharges: pricing.finalAmount,
      date,
      slot
    },
    req
  });

  return { visit: populatedVisit, visitPayment, policy, pricing };
};

export const addPropertiesToExistingVisit = async ({ user, visitId, propertyIds, req }) => {
  const visit = await Visit.findOne({ _id: visitId, user: user._id });
  if (!visit) {
    throw notFound('Visit not found');
  }

  const linkedPayment = visit.visitPayment
    ? await VisitPayment.findById(visit.visitPayment).lean()
    : null;

  if (
    visit.isLocked ||
    visit.visitSource === 'OFFLINE' ||
    visit.status !== 'HELD' ||
    linkedPayment?.status === 'SUCCESS' ||
    Boolean(linkedPayment?.utr)
  ) {
    throw conflict(
      'This visit is locked after payment and scheduling. Please start a new Visit Cart checkout to visit additional properties.',
      'VISIT_LOCKED'
    );
  }

  const existingIds = new Set(
    [visit.property, ...(visit.additionalProperties || []), ...(visit.properties || [])]
      .filter(Boolean)
      .map((id) => id.toString())
  );

  const newIds = [...new Set(propertyIds.map(String))].filter((id) => !existingIds.has(id));
  if (newIds.length === 0) {
    throw badRequest('All selected properties are already included in this visit');
  }

  const newProps = await Property.find({ _id: { $in: newIds }, isDeleted: false })
    .select('name')
    .lean();
  if (newProps.length !== newIds.length) {
    throw notFound('One or more selected properties were not found');
  }

  const newPropMap = new Map(newProps.map((p) => [p._id.toString(), p.name]));

  // Expire stale holds and check slot availability for the newly added properties
  await Visit.updateMany(
    {
      date: visit.date,
      slot: visit.slot,
      status: 'HELD',
      heldUntil: { $lt: new Date() }
    },
    { $set: { status: 'EXPIRED' } }
  );

  const conflicts = await Visit.find({
    _id: { $ne: visit._id },
    date: visit.date,
    slot: visit.slot,
    status: { $in: ['HELD', 'PENDING', 'APPROVED', 'COMPLETED'] },
    $or: [{ properties: { $in: newIds } }, { property: { $in: newIds } }]
  })
    .select('property properties')
    .lean();

  if (conflicts.length > 0) {
    const names = [];
    for (const c of conflicts) {
      const taken = new Set([c.property, ...(c.properties || [])].filter(Boolean).map(String));
      for (const nid of newIds) {
        if (taken.has(nid)) {
          const n = newPropMap.get(nid);
          if (n && !names.includes(n)) names.push(n);
        }
      }
    }
    throw conflict(
      `Unavailable at ${visit.date} (${visit.slotLabel}): ${names.join(', ')}`,
      'SLOT_UNAVAILABLE'
    );
  }

  const mergedIds = [...existingIds, ...newIds];
  const pricing = await calculateVisitCartPricing(mergedIds.length, visit.repeatVisitFee || 0);
  if (!pricing.allowed) {
    throw badRequest(pricing.message, 'VISIT_CART_LIMIT_EXCEEDED');
  }

  visit.additionalProperties = mergedIds.slice(1);
  visit.properties = mergedIds;
  visit.propertyCount = mergedIds.length;
  visit.totalCharges = pricing.finalAmount;

  try {
    await visit.save();
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict('One of the added properties was just booked for this slot', 'SLOT_UNAVAILABLE');
    }
    throw err;
  }

  if (visit.visitPayment) {
    const pay = await VisitPayment.findById(visit.visitPayment);
    if (pay && pay.status === 'PENDING' && !pay.utr) {
      pay.packageName = pricing.packageName;
      pay.totalAmount = pricing.totalAmount;
      pay.discount = pricing.discount;
      pay.finalAmount = pricing.finalAmount;
      await pay.save();
    }
  }

  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'VISIT_PROPERTIES_ADDED',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    after: { propertyCount: mergedIds.length, added: newIds },
    req
  });

  const populated = await Visit.findById(visit._id)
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

  return populated;
};

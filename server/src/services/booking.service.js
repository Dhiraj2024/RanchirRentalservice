import {
  ApplicationSetting,
  Property,
  Refund,
  RoomBooking,
  RoomPayment
} from '../models/index.js';
import { badRequest, conflict, gone, notFound } from '../utils/ApiError.js';
import {
  addMinutes,
  countInclusiveDays,
  datesOverlap,
  isPastDate,
  isValidDateString
} from '../utils/dateHelpers.js';
import { generateCode } from '../utils/generateId.js';
import { recordAudit } from './audit.service.js';
import {
  createAndEmitAdminNotification,
  createAndEmitUserNotification
} from './notification.service.js';
import { reserveActiveUtr } from './payment.service.js';

export const assertPropertyDatesAvailable = (property, checkIn, checkOut) => {
  if (!property || property.isDeleted) {
    throw notFound('Property not found');
  }
  if (property.availabilityStatus === 'UNAVAILABLE') {
    throw conflict('This property is currently marked unavailable', 'PROPERTY_UNAVAILABLE');
  }

  for (const b of property.blockedRanges || []) {
    if (datesOverlap(checkIn, checkOut, b.from, b.to)) {
      throw conflict(
        `Selected dates overlap with blocked period (${b.from} to ${b.to})`,
        'DATES_BLOCKED'
      );
    }
  }

  for (const c of property.confirmedRanges || []) {
    if (datesOverlap(checkIn, checkOut, c.from, c.to)) {
      throw conflict(
        `Selected dates overlap with an already confirmed booking (${c.from} to ${c.to})`,
        'DATES_ALREADY_BOOKED'
      );
    }
  }
};

export const calculateBookingQuote = async ({ propertyId, checkIn, checkOut }) => {
  if (!isValidDateString(checkIn) || !isValidDateString(checkOut)) {
    throw badRequest('Invalid check-in or check-out date', 'INVALID_DATES');
  }
  if (isPastDate(checkIn)) {
    throw badRequest('Check-in date cannot be in the past', 'PAST_DATE');
  }
  if (checkOut < checkIn) {
    throw badRequest('Check-out date cannot be before check-in date', 'INVALID_DATE_RANGE');
  }

  const property = await Property.findOne({ _id: propertyId, isDeleted: false })
    .populate('locality', 'name')
    .lean();

  assertPropertyDatesAvailable(property, checkIn, checkOut);

  const days = countInclusiveDays(checkIn, checkOut);
  const totalAmount = days * Number(property.pricePerDay);

  return {
    property,
    checkIn,
    checkOut,
    days,
    pricePerDay: property.pricePerDay,
    checkInTime: property.checkInTime,
    checkOutTime: property.checkOutTime,
    totalAmount
  };
};

export const createRoomBooking = async ({
  user,
  propertyId,
  checkIn,
  checkOut,
  customer,
  req
}) => {
  const quote = await calculateBookingQuote({ propertyId, checkIn, checkOut });

  const [pendingCount, duplicatePending] = await Promise.all([
    RoomBooking.countDocuments({ user: user._id, status: 'PENDING' }),
    RoomBooking.exists({
      user: user._id,
      property: quote.property._id,
      status: 'PENDING',
      checkIn: { $lte: checkOut },
      checkOut: { $gte: checkIn }
    })
  ]);

  if (duplicatePending) {
    throw conflict(
      'You already have a pending booking for this property and overlapping dates. Complete or cancel it first.',
      'DUPLICATE_PENDING_BOOKING'
    );
  }
  if (pendingCount >= 5) {
    throw badRequest(
      'You have too many pending bookings awaiting payment. Please complete or cancel an existing pending booking first.',
      'TOO_MANY_PENDING_BOOKINGS'
    );
  }

  const settings = await ApplicationSetting.findOne({ singletonKey: 'DEFAULT' }).lean();
  const expiryMinutes = settings?.pendingBookingExpiryMinutes || 30;

  const customerInfo = {
    name: customer?.name || user.name || 'Customer',
    email: customer?.email || user.email || '',
    mobile: customer?.mobile || user.mobile || '',
    profession: customer?.profession || '',
    peopleCount: Number(customer?.peopleCount || 1)
  };

  const booking = await RoomBooking.create({
    code: generateCode('BKG'),
    user: user._id,
    property: quote.property._id,
    customer: customerInfo,
    checkIn,
    checkOut,
    days: quote.days,
    pricePerDay: quote.pricePerDay,
    totalAmount: quote.totalAmount,
    checkInTime: quote.checkInTime,
    checkOutTime: quote.checkOutTime,
    status: 'PENDING',
    expiresAt: addMinutes(new Date(), expiryMinutes)
  });

  await createAndEmitAdminNotification({
    type: 'BOOKING_REQUESTED',
    socketEvent: 'booking:requested',
    title: 'New Room Booking Created',
    message: `${customerInfo.name} initiated booking ${booking.code} for ${quote.property.name} (${checkIn} to ${checkOut}, ₹${booking.totalAmount}).`,
    data: { refType: 'RoomBooking', refId: booking._id.toString(), url: '/admin/bookings' },
    requiresAction: false
  });

  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'ROOM_BOOKING_CREATED',
    entityType: 'RoomBooking',
    entityId: booking._id.toString(),
    after: {
      code: booking.code,
      checkIn,
      checkOut,
      days: booking.days,
      totalAmount: booking.totalAmount
    },
    req
  });

  return { booking, property: quote.property };
};

export const submitRoomBookingUtr = async ({ user, bookingId, utr, req }) => {
  const booking = await RoomBooking.findOne({ _id: bookingId, user: user._id }).populate(
    'property',
    'name'
  );
  if (!booking) {
    throw notFound('Booking not found');
  }

  if (['BOOKED', 'CANCELLED', 'EXPIRED'].includes(booking.status)) {
    throw gone(`Cannot submit payment for a ${booking.status} booking`, 'BOOKING_CLOSED');
  }

  if (
    booking.status === 'PENDING' &&
    !booking.roomPayment &&
    booking.expiresAt &&
    booking.expiresAt.getTime() < Date.now()
  ) {
    booking.status = 'EXPIRED';
    await booking.save();
    throw gone('This pending booking expired before payment submission', 'BOOKING_EXPIRED');
  }

  let payment = booking.roomPayment ? await RoomPayment.findById(booking.roomPayment) : null;

  if (payment) {
    if (payment.status === 'SUCCESS') {
      throw conflict('Payment is already verified', 'ALREADY_PAID');
    }
    if (payment.status === 'PENDING' && payment.utr) {
      throw conflict('UTR already submitted and awaiting verification', 'UTR_ALREADY_SUBMITTED');
    }
    if (['REFUND_REQUIRED', 'REFUND_PENDING', 'REFUNDED'].includes(payment.status)) {
      throw conflict('This payment is marked for refund and cannot be resubmitted', 'REFUND_FLOW');
    }

    await reserveActiveUtr({
      utr,
      paymentType: 'ROOM',
      paymentId: payment._id,
      userId: user._id
    });

    payment.utr = utr;
    payment.status = 'PENDING';
    payment.rejectionReason = '';
    payment.submittedAt = new Date();
    await payment.save();
  } else {
    payment = new RoomPayment({
      code: generateCode('RPAY'),
      user: user._id,
      property: booking.property._id,
      booking: booking._id,
      propertyName: booking.property.name,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      pricePerDay: booking.pricePerDay,
      days: booking.days,
      totalAmount: booking.totalAmount,
      utr,
      status: 'PENDING',
      submittedAt: new Date()
    });

    await reserveActiveUtr({
      utr,
      paymentType: 'ROOM',
      paymentId: payment._id,
      userId: user._id
    });

    await payment.save();
    booking.roomPayment = payment._id;
  }

  booking.expiresAt = null;
  await booking.save();

  await createAndEmitAdminNotification({
    type: 'UTR_SUBMITTED',
    socketEvent: 'utr:submitted',
    title: 'Room Booking UTR Submitted',
    message: `${user.name} submitted UTR ${utr} (₹${payment.totalAmount}) for booking ${booking.code}.`,
    data: { refType: 'RoomPayment', refId: payment._id.toString(), url: '/admin/payments' },
    requiresAction: true
  });

  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'ROOM_UTR_SUBMITTED',
    entityType: 'RoomPayment',
    entityId: payment._id.toString(),
    after: { utr, bookingCode: booking.code },
    req
  });

  return { booking, payment };
};

/**
 * Atomically verifies property availability and confirms the room booking.
 * If another booking was already confirmed for overlapping dates, marks payment REFUND_REQUIRED
 * and creates a Refund record instead of confirming.
 */
export const approveRoomPaymentAtomically = async ({ paymentId, adminUser, req }) => {
  const payment = await RoomPayment.findById(paymentId);
  if (!payment) {
    throw notFound('Room payment not found');
  }

  if (payment.status === 'SUCCESS') {
    const existingBooking = await RoomBooking.findById(payment.booking);
    return { conflictDetected: false, payment, booking: existingBooking };
  }

  if (['REFUND_REQUIRED', 'REFUND_PENDING', 'REFUNDED'].includes(payment.status)) {
    throw conflict(
      'This payment is already flagged as REFUND REQUIRED and cannot be confirmed',
      'REFUND_REQUIRED'
    );
  }

  if (!payment.utr) {
    throw badRequest('No UTR submitted for this payment', 'UTR_MISSING');
  }

  const booking = await RoomBooking.findById(payment.booking);
  if (!booking) {
    throw notFound('Linked room booking not found');
  }

  const property = await Property.findOne({ _id: booking.property, isDeleted: false }).lean();
  if (!property) {
    throw notFound('Property no longer exists');
  }

  const blockedOverlap = (property.blockedRanges || []).some((b) =>
    datesOverlap(booking.checkIn, booking.checkOut, b.from, b.to)
  );
  if (blockedOverlap) {
    throw conflict('Selected dates fall inside an admin-blocked period', 'DATES_BLOCKED');
  }

  // Atomic single-document conditional update: succeeds ONLY if no overlapping confirmedRanges exist
  const guardedProperty = await Property.findOneAndUpdate(
    {
      _id: booking.property,
      confirmedRanges: {
        $not: {
          $elemMatch: {
            from: { $lte: booking.checkOut },
            to: { $gte: booking.checkIn }
          }
        }
      }
    },
    {
      $push: {
        confirmedRanges: {
          from: booking.checkIn,
          to: booking.checkOut,
          bookingId: booking._id
        }
      }
    },
    { new: true }
  );

  if (!guardedProperty) {
    // Conflict detected — another customer already confirmed overlapping dates!
    const latestProp = await Property.findById(booking.property).lean();
    const overlapping = (latestProp?.confirmedRanges || []).find((c) =>
      datesOverlap(booking.checkIn, booking.checkOut, c.from, c.to)
    );

    payment.status = 'REFUND_REQUIRED';
    payment.verifiedBy = adminUser._id;
    payment.verifiedAt = new Date();
    payment.conflict = {
      detected: true,
      conflictingBooking: overlapping?.bookingId || null,
      detectedAt: new Date()
    };
    await payment.save();

    booking.status = 'REJECTED';
    await booking.save();

    const refund = await Refund.create({
      code: generateCode('RFD'),
      type: 'ROOM',
      paymentId: payment._id,
      bookingId: booking._id,
      user: payment.user,
      amount: payment.totalAmount,
      reason: 'PROPERTY_ALREADY_BOOKED',
      status: 'REQUIRED',
      notes: 'Property already booked for overlapping dates by another confirmed customer.'
    });

    await createAndEmitUserNotification({
      userId: payment.user,
      type: 'REFUND_REQUIRED',
      socketEvent: 'refund:required',
      title: 'Booking Conflict — Refund Required',
      message: `Your requested dates (${booking.checkIn} to ${booking.checkOut}) for ${payment.propertyName} were already confirmed for another booking. Our team will contact you for a refund of ₹${payment.totalAmount}.`,
      data: { refType: 'Refund', refId: refund._id.toString(), url: '/my-bookings' }
    });

    await recordAudit({
      actor: adminUser._id,
      actorRole: 'admin',
      action: 'ROOM_BOOKING_CONFLICT_REFUND_REQUIRED',
      entityType: 'RoomPayment',
      entityId: payment._id.toString(),
      after: {
        status: 'REFUND_REQUIRED',
        conflictingBooking: overlapping?.bookingId || null,
        refundCode: refund.code
      },
      req
    });

    return { conflictDetected: true, payment, booking, refund };
  }

  try {
    payment.status = 'SUCCESS';
    payment.verifiedBy = adminUser._id;
    payment.verifiedAt = new Date();
    payment.rejectionReason = '';
    await payment.save();

    booking.status = 'BOOKED';
    booking.confirmedAt = new Date();
    booking.expiresAt = null;
    await booking.save();
  } catch (err) {
    // Compensate by removing pushed confirmedRange if DB save failed
    await Property.updateOne(
      { _id: booking.property },
      { $pull: { confirmedRanges: { bookingId: booking._id } } }
    );
    throw err;
  }

  await createAndEmitUserNotification({
    userId: booking.user,
    type: 'BOOKING_CONFIRMED',
    socketEvent: 'booking:confirmed',
    title: 'Room Booking Confirmed!',
    message: `Your booking ${booking.code} for ${payment.propertyName} (${booking.checkIn} to ${booking.checkOut}) is confirmed. You can now download your PDF/TXT certificate.`,
    data: { refType: 'RoomBooking', refId: booking._id.toString(), url: '/my-bookings' }
  });

  await recordAudit({
    actor: adminUser._id,
    actorRole: 'admin',
    action: 'ROOM_BOOKING_CONFIRMED',
    entityType: 'RoomBooking',
    entityId: booking._id.toString(),
    after: { code: booking.code, paymentCode: payment.code, utr: payment.utr },
    req
  });

  return { conflictDetected: false, payment, booking };
};

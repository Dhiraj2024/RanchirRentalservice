import {
  Property,
  Refund,
  RoomBooking,
  RoomPayment,
  User
} from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  countInclusiveDays,
  datesOverlap,
  getIstDayRange,
  isValidDateString,
  normalizeDateQuery
} from '../utils/dateHelpers.js';
import { generateCode } from '../utils/generateId.js';
import { recordAudit } from '../services/audit.service.js';
import {
  createAndEmitAdminNotification,
  createAndEmitUserNotification
} from '../services/notification.service.js';
import {
  assertPropertyDatesAvailable,
  calculateBookingQuote,
  createRoomBooking,
  submitRoomBookingUtr
} from '../services/booking.service.js';
import {
  generateBookingConfirmationPdf,
  generateBookingConfirmationTxt
} from '../services/pdf.service.js';

export const getBookingQuote = asyncHandler(async (req, res) => {
  const quote = await calculateBookingQuote(req.body);
  res.json({
    success: true,
    data: {
      propertyId: quote.property._id,
      propertyName: quote.property.name,
      checkIn: quote.checkIn,
      checkOut: quote.checkOut,
      days: quote.days,
      pricePerDay: quote.pricePerDay,
      checkInTime: quote.checkInTime,
      checkOutTime: quote.checkOutTime,
      totalAmount: quote.totalAmount
    }
  });
});

export const createBooking = asyncHandler(async (req, res) => {
  const { booking, property } = await createRoomBooking({
    user: req.user,
    propertyId: req.body.propertyId,
    checkIn: req.body.checkIn,
    checkOut: req.body.checkOut,
    customer: req.body.customer,
    req
  });

  res.status(201).json({
    success: true,
    message: 'Booking created. Please complete UPI payment and submit your 12-digit UTR.',
    data: { booking, property }
  });
});

export const submitBookingPayment = asyncHandler(async (req, res) => {
  const result = await submitRoomBookingUtr({
    user: req.user,
    bookingId: req.params.id,
    utr: req.body.utr,
    req
  });

  res.json({
    success: true,
    message: 'Payment UTR submitted. Awaiting admin verification.',
    data: result
  });
});

export const getMyBookings = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { user: req.user._id };
  if (req.query.status) filter.status = req.query.status;

  const [items, total] = await Promise.all([
    RoomBooking.find(filter)
      .populate({
        path: 'property',
        select: 'name images locality propertyType',
        populate: [
          { path: 'locality', select: 'name' },
          { path: 'propertyType', select: 'name' }
        ]
      })
      .populate('roomPayment')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    RoomBooking.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const getMyBookingById = asyncHandler(async (req, res) => {
  const booking = await RoomBooking.findOne({ _id: req.params.id, user: req.user._id })
    .populate({
      path: 'property',
      select: 'name images locality propertyType',
      populate: [
        { path: 'locality', select: 'name' },
        { path: 'propertyType', select: 'name' }
      ]
    })
    .populate('roomPayment')
    .lean();

  if (!booking) {
    throw notFound('Booking not found');
  }

  res.json({ success: true, data: booking });
});

export const requestCancelBooking = asyncHandler(async (req, res) => {
  const booking = await RoomBooking.findOneAndUpdate(
    {
      _id: req.params.id,
      user: req.user._id,
      status: { $in: ['PENDING', 'BOOKED'] }
    },
    {
      $set: {
        status: 'CANCEL_REQUESTED',
        cancellation: {
          requestedAt: new Date(),
          reason: req.body.reason,
          decision: 'NONE'
        }
      }
    },
    { new: true }
  );

  if (!booking) {
    const existing = await RoomBooking.findOne({ _id: req.params.id, user: req.user._id }).lean();
    if (!existing) {
      throw notFound('Booking not found');
    }
    throw badRequest(`Cannot request cancellation for a booking in ${existing.status} status`);
  }

  await createAndEmitAdminNotification({
    type: 'CANCELLATION_REQUESTED',
    socketEvent: 'cancellation:requested',
    title: 'Booking Cancellation Request',
    message: `Cancellation requested for booking ${booking.code}: ${req.body.reason}`,
    data: { refType: 'RoomBooking', refId: booking._id.toString(), url: '/admin/bookings' },
    requiresAction: true
  });

  await recordAudit({
    actor: req.user._id,
    actorRole: 'user',
    action: 'BOOKING_CANCELLATION_REQUESTED',
    entityType: 'RoomBooking',
    entityId: booking._id.toString(),
    reason: req.body.reason,
    req
  });

  res.json({
    success: true,
    message: 'Cancellation request submitted for admin review. Booking history preserved.',
    data: booking
  });
});

export const requestBookingRefund = asyncHandler(async (req, res) => {
  const booking = await RoomBooking.findOne({ _id: req.params.id, user: req.user._id }).populate(
    'roomPayment'
  );
  if (!booking) {
    throw notFound('Booking not found');
  }

  if (!booking.roomPayment) {
    throw badRequest('No payment record found for this booking');
  }

  if (!['SUCCESS', 'REFUND_REQUIRED'].includes(booking.roomPayment.status)) {
    throw badRequest(
      'Refunds can only be requested for verified (SUCCESS) or conflict-flagged payments',
      'PAYMENT_NOT_VERIFIED'
    );
  }

  const existingRefund = await Refund.findOne({ bookingId: booking._id });
  if (existingRefund) {
    return res.json({
      success: true,
      message: 'A refund record already exists for this booking',
      data: existingRefund
    });
  }

  let refund;
  try {
    refund = await Refund.create({
      code: generateCode('RFD'),
      type: 'ROOM',
      paymentId: booking.roomPayment._id,
      bookingId: booking._id,
      user: req.user._id,
      amount: booking.roomPayment.totalAmount,
      reason: 'CUSTOMER_REQUEST',
      status: 'REQUIRED',
      notes: req.body.notes
    });
  } catch (err) {
    if (err?.code === 11000) {
      const dup = await Refund.findOne({ bookingId: booking._id });
      return res.json({
        success: true,
        message: 'A refund record already exists for this booking',
        data: dup
      });
    }
    throw err;
  }

  await createAndEmitAdminNotification({
    type: 'REFUND_REQUESTED',
    socketEvent: 'refund:requested',
    title: 'Customer Refund Request',
    message: `Refund request ${refund.code} (₹${refund.amount}) submitted for booking ${booking.code}.`,
    data: { refType: 'Refund', refId: refund._id.toString(), url: '/admin/payments' },
    requiresAction: true
  });

  res.status(201).json({
    success: true,
    message: 'Refund request submitted for admin verification',
    data: refund
  });
});

const loadAuthorizedConfirmedBooking = async (req) => {
  const filter =
    req.user.role === 'admin'
      ? { _id: req.params.id }
      : { _id: req.params.id, user: req.user._id };

  const booking = await RoomBooking.findOne(filter)
    .populate('user', 'name email mobile')
    .populate({
      path: 'property',
      select: 'name locality',
      populate: { path: 'locality', select: 'name' }
    })
    .populate('roomPayment')
    .lean();

  if (!booking) {
    throw notFound('Booking not found');
  }

  if (booking.status !== 'BOOKED') {
    throw badRequest(
      'Confirmation documents are available only for confirmed (BOOKED) bookings',
      'CONFIRMATION_NOT_AVAILABLE'
    );
  }

  return booking;
};

export const downloadConfirmationPdf = asyncHandler(async (req, res) => {
  const booking = await loadAuthorizedConfirmedBooking(req);
  const pdfBuffer = await generateBookingConfirmationPdf(booking);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${booking.code}_confirmation.pdf"`);
  res.send(pdfBuffer);
});

export const downloadConfirmationTxt = asyncHandler(async (req, res) => {
  const booking = await loadAuthorizedConfirmedBooking(req);
  const txtContent = await generateBookingConfirmationTxt(booking);

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${booking.code}_confirmation.txt"`);
  res.send(txtContent);
});

// ======================== ADMIN BOOKINGS ========================

export const listAdminBookings = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  const andClauses = [];
  if (req.query.status) filter.status = req.query.status;
  if (req.query.propertyId) filter.property = req.query.propertyId;
  if (req.query.source === 'ONLINE') {
    andClauses.push({ $or: [{ bookingSource: 'ONLINE' }, { bookingSource: { $exists: false } }] });
  } else if (req.query.source === 'OFFLINE') {
    filter.bookingSource = 'OFFLINE';
  }

  const targetDate = normalizeDateQuery(req.query.date);
  if (targetDate) {
    if (!isValidDateString(targetDate)) {
      throw badRequest('Invalid date filter; expected YYYY-MM-DD', 'INVALID_DATE');
    }
    const dayRange = getIstDayRange(targetDate);
    andClauses.push({ $or: [{ createdAt: dayRange }, { checkIn: targetDate }] });
  }

  if (andClauses.length === 1) {
    Object.assign(filter, andClauses[0]);
  } else if (andClauses.length > 1) {
    filter.$and = andClauses;
  }

  const [items, total] = await Promise.all([
    RoomBooking.find(filter)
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
      .populate('roomPayment')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    RoomBooking.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const createAdminOfflineBooking = asyncHandler(async (req, res) => {
  const {
    userId,
    propertyId,
    additionalPropertyIds = [],
    checkIn,
    checkOut,
    status = 'BOOKED',
    customer,
    offlinePayment
  } = req.body;

  if (!isValidDateString(checkIn) || !isValidDateString(checkOut) || checkOut < checkIn) {
    throw badRequest('Invalid check-in or check-out dates', 'INVALID_DATE_RANGE');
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

  const allProperties = [property, ...additionalProps];
  for (const prop of allProperties) {
    assertPropertyDatesAvailable(prop, checkIn, checkOut);
  }

  const days = countInclusiveDays(checkIn, checkOut);
  const combinedDailyPrice = allProperties.reduce((sum, p) => sum + Number(p.pricePerDay), 0);
  const totalAmount = days * combinedDailyPrice;

  const booking = new RoomBooking({
    code: generateCode('BKG'),
    user: linkedUser ? linkedUser._id : null,
    bookingSource: 'OFFLINE',
    property: property._id,
    additionalProperties: additionalProps.map((p) => p._id),
    checkIn,
    checkOut,
    days,
    pricePerDay: combinedDailyPrice,
    totalAmount,
    checkInTime: property.checkInTime,
    checkOutTime: property.checkOutTime,
    status,
    confirmedAt: status === 'BOOKED' ? new Date() : null,
    customer: {
      name: customer.name,
      email: customer.email || linkedUser?.email || '',
      mobile: customer.mobile,
      peopleCount: customer.peopleCount || 1,
      notes: customer.notes || ''
    },
    offlinePayment: offlinePayment || {
      method: 'CASH',
      amountPaid: status === 'BOOKED' ? totalAmount : 0,
      status: status === 'BOOKED' ? 'PAID' : 'PENDING',
      reference: ''
    }
  });

  if (status === 'BOOKED') {
    const lockedIds = [];
    try {
      for (const prop of allProperties) {
        const guarded = await Property.findOneAndUpdate(
          {
            _id: prop._id,
            confirmedRanges: {
              $not: { $elemMatch: { from: { $lte: checkOut }, to: { $gte: checkIn } } }
            }
          },
          {
            $push: {
              confirmedRanges: { from: checkIn, to: checkOut, bookingId: booking._id }
            }
          },
          { new: true }
        );
        if (!guarded) {
          throw conflict(
            `Property "${prop.name}" already has a confirmed booking overlapping ${checkIn} to ${checkOut}`,
            'PROPERTY_ALREADY_BOOKED'
          );
        }
        lockedIds.push(prop._id);
      }
      await booking.save();
    } catch (err) {
      if (lockedIds.length) {
        await Property.updateMany(
          { _id: { $in: lockedIds } },
          { $pull: { confirmedRanges: { bookingId: booking._id } } }
        );
      }
      throw err;
    }
  } else {
    await booking.save();
  }

  const populated = await RoomBooking.findById(booking._id)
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
    action: 'OFFLINE_BOOKING_CREATED',
    entityType: 'RoomBooking',
    entityId: booking._id.toString(),
    after: {
      code: booking.code,
      propertyId: property._id,
      additionalPropertyIds: uniqueAdditionalIds,
      checkIn,
      checkOut,
      totalAmount,
      status
    },
    req
  });

  res.status(201).json({
    success: true,
    message: 'Offline room booking saved successfully',
    data: populated
  });
});

export const decideBookingCancellation = asyncHandler(async (req, res) => {
  const { decision, createRefund, adminNote } = req.body;
  const booking = await RoomBooking.findById(req.params.id);
  if (!booking) throw notFound('Booking not found');

  if (booking.status !== 'CANCEL_REQUESTED') {
    throw badRequest('Booking does not have a pending cancellation request');
  }

  booking.cancellation.decision = decision;
  booking.cancellation.decidedBy = req.user._id;
  booking.cancellation.decidedAt = new Date();
  booking.cancellation.adminNote = adminNote || '';

  let refund = null;

  if (decision === 'APPROVED') {
    booking.status = 'CANCELLED';
    // Release confirmed range from primary and any additional properties
    const propIds = [booking.property, ...(booking.additionalProperties || [])];
    await Property.updateMany(
      { _id: { $in: propIds } },
      { $pull: { confirmedRanges: { bookingId: booking._id } } }
    );

    if (booking.roomPayment && createRefund) {
      const payment = await RoomPayment.findById(booking.roomPayment);
      if (payment && payment.status === 'SUCCESS') {
        payment.status = 'REFUND_REQUIRED';
        await payment.save();

        refund = await Refund.create({
          code: generateCode('RFD'),
          type: 'ROOM',
          paymentId: payment._id,
          bookingId: booking._id,
          user: booking.user,
          amount: payment.totalAmount,
          reason: 'CANCELLATION',
          status: 'REQUIRED',
          notes: adminNote || 'Cancellation approved by admin'
        });
      }
    }
  } else {
    const payment = booking.roomPayment ? await RoomPayment.findById(booking.roomPayment) : null;
    booking.status = payment?.status === 'SUCCESS' ? 'BOOKED' : 'PENDING';
  }

  await booking.save();

  if (booking.user) {
    await createAndEmitUserNotification({
      userId: booking.user,
      type: 'CANCELLATION_UPDATED',
      socketEvent: 'cancellation:updated',
      title: `Cancellation ${decision === 'APPROVED' ? 'Approved' : 'Declined'}`,
      message:
        decision === 'APPROVED'
          ? `Your cancellation request for ${booking.code} was approved.${refund ? ` Refund ${refund.code} created.` : ''}`
          : `Your cancellation request for ${booking.code} was declined.`,
      data: { refType: 'RoomBooking', refId: booking._id.toString(), url: '/my-bookings' }
    });
  }

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: `BOOKING_CANCELLATION_${decision}`,
    entityType: 'RoomBooking',
    entityId: booking._id.toString(),
    reason: adminNote,
    req
  });

  res.json({
    success: true,
    message: `Cancellation ${decision.toLowerCase()}`,
    data: { booking, refund }
  });
});

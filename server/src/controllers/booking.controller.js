import {
  Property,
  Refund,
  RoomBooking,
  RoomPayment
} from '../models/index.js';
import { badRequest, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { generateCode } from '../utils/generateId.js';
import { recordAudit } from '../services/audit.service.js';
import {
  createAndEmitAdminNotification,
  createAndEmitUserNotification
} from '../services/notification.service.js';
import {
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
  const booking = await RoomBooking.findOne({ _id: req.params.id, user: req.user._id });
  if (!booking) {
    throw notFound('Booking not found');
  }

  if (['CANCELLED', 'REJECTED', 'EXPIRED', 'CANCEL_REQUESTED'].includes(booking.status)) {
    throw badRequest(`Cannot request cancellation for a booking in ${booking.status} status`);
  }

  booking.status = 'CANCEL_REQUESTED';
  booking.cancellation = {
    requestedAt: new Date(),
    reason: req.body.reason,
    decision: 'NONE'
  };
  await booking.save();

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

  const existingRefund = await Refund.findOne({ bookingId: booking._id });
  if (existingRefund) {
    return res.json({
      success: true,
      message: 'A refund record already exists for this booking',
      data: existingRefund
    });
  }

  const refund = await Refund.create({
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
  if (req.query.status) filter.status = req.query.status;
  if (req.query.propertyId) filter.property = req.query.propertyId;

  const [items, total] = await Promise.all([
    RoomBooking.find(filter)
      .populate('user', 'name email mobile')
      .populate({
        path: 'property',
        select: 'name locality propertyType',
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
    // Release confirmed range so dates become available again
    await Property.updateOne(
      { _id: booking.property },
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
    // Denied -> restore BOOKED if payment was SUCCESS, else PENDING
    const payment = booking.roomPayment ? await RoomPayment.findById(booking.roomPayment) : null;
    booking.status = payment?.status === 'SUCCESS' ? 'BOOKED' : 'PENDING';
  }

  await booking.save();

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

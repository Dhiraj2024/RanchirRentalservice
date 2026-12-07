import { env } from '../config/env.js';
import {
  RoomPayment,
  Visit,
  VisitPayment
} from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getIstDayRange, isValidDateString, normalizeDateQuery } from '../utils/dateHelpers.js';
import { recordAudit } from '../services/audit.service.js';
import { createAndEmitUserNotification } from '../services/notification.service.js';
import { releaseUtr } from '../services/payment.service.js';
import { approveRoomPaymentAtomically } from '../services/booking.service.js';

export const getPublicUpiDetails = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    data: {
      upiId: env.adminUpiId,
      upiName: env.adminUpiName
    }
  });
});

const resolvePaymentDateFilter = (rawDate) => {
  const targetDate = normalizeDateQuery(rawDate);
  if (!targetDate) return null;
  if (!isValidDateString(targetDate)) {
    throw badRequest('Invalid date filter; expected YYYY-MM-DD', 'INVALID_DATE');
  }
  const dayRange = getIstDayRange(targetDate);
  return { $or: [{ submittedAt: dayRange }, { createdAt: dayRange }] };
};

export const listAdminVisitPayments = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.onlySubmitted === 'true') {
    filter.utr = { $ne: null };
  }
  const dateClause = resolvePaymentDateFilter(req.query.date);
  if (dateClause) {
    Object.assign(filter, dateClause);
  }

  const [items, total] = await Promise.all([
    VisitPayment.find(filter)
      .populate('user', 'name email mobile')
      .populate('package', 'name visitCount price')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    VisitPayment.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const approveAdminVisitPayment = asyncHandler(async (req, res) => {
  const payment = await VisitPayment.findById(req.params.id);
  if (!payment) {
    throw notFound('Visit payment not found');
  }

  if (payment.status === 'SUCCESS') {
    return res.json({ success: true, message: 'Already approved', data: payment });
  }

  if (!payment.utr && payment.method === 'ONLINE_UPI') {
    throw badRequest('Customer has not submitted a 12-digit UTR yet', 'UTR_MISSING');
  }

  payment.status = 'SUCCESS';
  payment.verifiedBy = req.user._id;
  payment.verifiedAt = new Date();
  payment.rejectionReason = '';
  await payment.save();

  // Approve any linked HELD/PENDING visit waiting on this payment
  const linkedVisits = await Visit.find({
    visitPayment: payment._id,
    status: { $in: ['HELD', 'PENDING'] }
  });

  for (const visit of linkedVisits) {
    const consumed = await VisitPayment.findOneAndUpdate(
      { _id: payment._id, $expr: { $lt: ['$visitsUsed', '$visitCount'] } },
      {
        $inc: { visitsUsed: 1 },
        $push: { usageHistory: { visit: visit._id, property: visit.property, usedAt: new Date() } }
      },
      { new: true }
    );

    if (consumed) {
      visit.status = 'APPROVED';
      visit.heldUntil = null;
      visit.isLocked = true;
      visit.approvedBy = req.user._id;
      visit.approvedAt = new Date();
      await visit.save();

      await createAndEmitUserNotification({
        userId: visit.user,
        type: 'VISIT_APPROVED',
        socketEvent: 'visit:approved',
        title: 'Visit Payment Approved',
        message: `Your payment (${payment.code}) and visit ${visit.code} on ${visit.date} (${visit.slotLabel}) are approved.`,
        data: { refType: 'Visit', refId: visit._id.toString(), url: '/my-visits' }
      });
    }
  }

  await createAndEmitUserNotification({
    userId: payment.user,
    type: 'PAYMENT_APPROVED',
    socketEvent: 'payment:approved',
    title: 'Visit Package Payment Verified',
    message: `Your UPI payment ${payment.code} (₹${payment.finalAmount}) has been approved.`,
    data: { refType: 'VisitPayment', refId: payment._id.toString(), url: '/my-visits' }
  });

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'VISIT_PAYMENT_APPROVED',
    entityType: 'VisitPayment',
    entityId: payment._id.toString(),
    after: { utr: payment.utr, status: payment.status },
    req
  });

  res.json({
    success: true,
    message: 'Visit payment approved and linked visit confirmed',
    data: payment
  });
});

export const rejectAdminPayment = asyncHandler(async (req, res) => {
  const { type, id } = req.params;
  const { reason } = req.body;

  const Model = type === 'visit' ? VisitPayment : type === 'room' ? RoomPayment : null;
  if (!Model) {
    throw badRequest('Payment type must be "visit" or "room"');
  }

  const payment = await Model.findById(id);
  if (!payment) {
    throw notFound('Payment record not found');
  }

  if (payment.status === 'SUCCESS') {
    throw conflict('Cannot reject an already verified payment');
  }

  const rejectedUtr = payment.utr;
  if (rejectedUtr) {
    payment.rejectedUtrs.push(rejectedUtr);
    await releaseUtr({ utr: rejectedUtr, paymentId: payment._id });
  }

  // Clear active UTR field after recording it in rejectedUtrs[] so customer can submit corrected UTR
  payment.utr = null;
  payment.status = 'REJECTED';
  payment.rejectionReason = reason;
  payment.verifiedBy = req.user._id;
  payment.verifiedAt = new Date();
  await payment.save();

  await createAndEmitUserNotification({
    userId: payment.user,
    type: 'PAYMENT_REJECTED',
    socketEvent: 'payment:rejected',
    title: 'Payment UTR Rejected',
    message: `Your payment ${payment.code} was rejected (${reason}). Please verify your 12-digit UTR and resubmit.`,
    data: {
      refType: type === 'visit' ? 'VisitPayment' : 'RoomPayment',
      refId: payment._id.toString(),
      url: type === 'visit' ? '/my-visits' : '/my-bookings'
    }
  });

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: `${type.toUpperCase()}_PAYMENT_REJECTED`,
    entityType: type === 'visit' ? 'VisitPayment' : 'RoomPayment',
    entityId: payment._id.toString(),
    before: { utr: rejectedUtr },
    after: { status: 'REJECTED', rejectedUtrs: payment.rejectedUtrs },
    reason,
    req
  });

  res.json({
    success: true,
    message: 'Payment rejected and UTR released for resubmission',
    data: payment
  });
});

export const listAdminRoomPayments = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  const dateClause = resolvePaymentDateFilter(req.query.date);
  if (dateClause) {
    Object.assign(filter, dateClause);
  }

  const [items, total] = await Promise.all([
    RoomPayment.find(filter)
      .populate('user', 'name email mobile')
      .populate('booking', 'code checkIn checkOut days status')
      .populate('property', 'name locality')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    RoomPayment.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const approveAdminRoomPayment = asyncHandler(async (req, res) => {
  const result = await approveRoomPaymentAtomically({
    paymentId: req.params.id,
    adminUser: req.user,
    req
  });

  if (result.conflictDetected) {
    return res.status(409).json({
      success: false,
      code: 'PROPERTY_ALREADY_BOOKED',
      message: 'REFUND REQUIRED — PROPERTY ALREADY BOOKED for overlapping dates.',
      data: {
        payment: result.payment,
        booking: result.booking,
        refund: result.refund
      }
    });
  }

  return res.json({
    success: true,
    message: 'Room payment approved and booking confirmed!',
    data: {
      payment: result.payment,
      booking: result.booking
    }
  });
});

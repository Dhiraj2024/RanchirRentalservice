import {
  Refund,
  RoomPayment,
  VisitPayment
} from '../models/index.js';
import { badRequest, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getIstDayRange, isValidDateString, normalizeDateQuery } from '../utils/dateHelpers.js';
import { recordAudit } from '../services/audit.service.js';
import { createAndEmitUserNotification } from '../services/notification.service.js';

export const listAdminRefunds = asyncHandler(async (req, res) => {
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
    filter.createdAt = getIstDayRange(targetDate);
  }

  const [items, total] = await Promise.all([
    Refund.find(filter)
      .populate('user', 'name email mobile')
      .populate('bookingId', 'code checkIn checkOut totalAmount')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Refund.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const initiateAdminRefund = asyncHandler(async (req, res) => {
  const refund = await Refund.findById(req.params.id);
  if (!refund) throw notFound('Refund record not found');

  if (refund.status === 'REFUNDED') {
    throw badRequest('Refund is already completed');
  }

  refund.status = 'PENDING';
  refund.refundReference = req.body.refundReference;
  refund.initiatedBy = req.user._id;
  refund.initiatedAt = new Date();
  if (req.body.notes) refund.notes = req.body.notes;
  await refund.save();

  const PaymentModel = refund.type === 'VISIT' ? VisitPayment : RoomPayment;
  await PaymentModel.updateOne(
    { _id: refund.paymentId },
    { $set: { status: 'REFUND_PENDING' } }
  );

  await createAndEmitUserNotification({
    userId: refund.user,
    type: 'REFUND_PROCESSED',
    socketEvent: 'refund:processed',
    title: 'Refund Initiated',
    message: `Your refund ${refund.code} (₹${refund.amount}) has been initiated. Reference: ${refund.refundReference}.`,
    data: { refType: 'Refund', refId: refund._id.toString(), url: '/my-bookings' }
  });

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'REFUND_INITIATED',
    entityType: 'Refund',
    entityId: refund._id.toString(),
    after: { status: 'PENDING', refundReference: refund.refundReference },
    req
  });

  res.json({ success: true, message: 'Refund marked as initiated', data: refund });
});

export const completeAdminRefund = asyncHandler(async (req, res) => {
  const refund = await Refund.findById(req.params.id);
  if (!refund) throw notFound('Refund record not found');

  if (refund.status === 'REFUNDED') {
    return res.json({ success: true, data: refund });
  }

  refund.status = 'REFUNDED';
  if (req.body.refundReference) refund.refundReference = req.body.refundReference;
  if (req.body.notes) refund.notes = req.body.notes;
  refund.completedBy = req.user._id;
  refund.completedAt = new Date();
  await refund.save();

  const PaymentModel = refund.type === 'VISIT' ? VisitPayment : RoomPayment;
  await PaymentModel.updateOne({ _id: refund.paymentId }, { $set: { status: 'REFUNDED' } });

  await createAndEmitUserNotification({
    userId: refund.user,
    type: 'REFUND_PROCESSED',
    socketEvent: 'refund:processed',
    title: 'Refund Completed',
    message: `Your refund ${refund.code} (₹${refund.amount}) has been completed.${
      refund.refundReference ? ` Reference: ${refund.refundReference}` : ''
    }`,
    data: { refType: 'Refund', refId: refund._id.toString(), url: '/my-bookings' }
  });

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'REFUND_COMPLETED',
    entityType: 'Refund',
    entityId: refund._id.toString(),
    after: { status: 'REFUNDED', refundReference: refund.refundReference },
    req
  });

  res.json({ success: true, message: 'Refund marked as completed', data: refund });
});

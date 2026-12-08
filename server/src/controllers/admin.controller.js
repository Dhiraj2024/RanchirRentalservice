import bcrypt from 'bcryptjs';
import {
  AuditLog,
  Notification,
  Otp,
  Property,
  Refund,
  Review,
  RoomBooking,
  RoomPayment,
  User,
  Visit,
  VisitPayment
} from '../models/index.js';
import { recomputePropertyRating } from './review.controller.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { getTodayIST } from '../utils/dateHelpers.js';
import { issueOtp, verifyOtpCode } from '../services/otp.service.js';
import { recordAudit } from '../services/audit.service.js';
import { escapeRegex } from '../middleware/sanitizeRequest.js';

export const requestEmailChange = asyncHandler(async (req, res) => {
  const { currentPassword, newEmail } = req.body;

  const admin = await User.findById(req.user._id).select('+passwordHash');
  const isMatch = await bcrypt.compare(currentPassword, admin.passwordHash);
  if (!isMatch) {
    throw badRequest('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  if (admin.email === newEmail) {
    throw badRequest('New email must be different from current email', 'SAME_EMAIL');
  }

  const existing = await User.findOne({ email: newEmail });
  if (existing) {
    throw conflict('This email address is already in use', 'EMAIL_EXISTS');
  }

  await issueOtp({
    email: newEmail,
    purpose: 'ADMIN_EMAIL_CHANGE',
    enforceCooldown: true
  });

  res.json({
    success: true,
    message: `Verification OTP sent to ${newEmail}`
  });
});

export const confirmEmailChange = asyncHandler(async (req, res) => {
  const { newEmail, otp } = req.body;

  const existing = await User.findOne({ email: newEmail });
  if (existing) {
    throw conflict('This email address is already in use', 'EMAIL_EXISTS');
  }

  await verifyOtpCode({
    email: newEmail,
    purpose: 'ADMIN_EMAIL_CHANGE',
    otp,
    issueResetToken: false
  });

  const beforeEmail = req.user.email;
  req.user.email = newEmail;
  req.user.emailVerified = true;
  await req.user.save();

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'ADMIN_EMAIL_CHANGED',
    entityType: 'User',
    entityId: req.user._id.toString(),
    before: { email: beforeEmail },
    after: { email: newEmail },
    req
  });

  res.json({
    success: true,
    message: 'Admin email updated successfully',
    data: { email: req.user.email }
  });
});

export const getDashboardStats = asyncHandler(async (_req, res) => {
  const today = getTodayIST();

  const [
    totalCustomers,
    totalProperties,
    availableProperties,
    bookedProperties,
    totalVisits,
    todaysVisits,
    totalRoomBookings,
    pendingVisitPayments,
    pendingRoomPayments,
    successVisitPayments,
    successRoomPayments,
    refundRequests
  ] = await Promise.all([
    User.countDocuments({ role: 'user', status: { $ne: 'deleted' } }),
    Property.countDocuments({ isDeleted: false }),
    Property.countDocuments({ isDeleted: false, availabilityStatus: 'AVAILABLE' }),
    Property.countDocuments({ isDeleted: false, availabilityStatus: 'BOOKED' }),
    Visit.countDocuments(),
    Visit.countDocuments({ date: today, status: { $in: ['PENDING', 'APPROVED', 'COMPLETED'] } }),
    RoomBooking.countDocuments(),
    VisitPayment.countDocuments({ status: 'PENDING', utr: { $ne: null } }),
    RoomPayment.countDocuments({ status: 'PENDING', utr: { $ne: null } }),
    VisitPayment.countDocuments({ status: 'SUCCESS' }),
    RoomPayment.countDocuments({ status: 'SUCCESS' }),
    Refund.countDocuments({ status: { $in: ['REQUIRED', 'PENDING'] } })
  ]);

  res.json({
    success: true,
    data: {
      totalCustomers,
      totalProperties,
      availableProperties,
      bookedProperties,
      totalVisits,
      todaysVisits,
      totalRoomBookings,
      pendingPayments: pendingVisitPayments + pendingRoomPayments,
      successfulPayments: successVisitPayments + successRoomPayments,
      refundRequests
    }
  });
});

export const listCustomers = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = { role: 'user', status: { $ne: 'deleted' } };
  if (req.query.q && String(req.query.q).trim()) {
    const q = escapeRegex(req.query.q);
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { mobile: { $regex: q, $options: 'i' } }
      ];
    }
  }

  const [customers, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter)
  ]);

  const userIds = customers.map((c) => c._id);
  const [visitCounts, bookingCounts] = await Promise.all([
    Visit.aggregate([
      { $match: { user: { $in: userIds } } },
      { $group: { _id: '$user', count: { $sum: 1 } } }
    ]),
    RoomBooking.aggregate([
      { $match: { user: { $in: userIds } } },
      { $group: { _id: '$user', count: { $sum: 1 } } }
    ])
  ]);

  const visitMap = new Map(visitCounts.map((v) => [v._id.toString(), v.count]));
  const bookingMap = new Map(bookingCounts.map((b) => [b._id.toString(), b.count]));

  const data = customers.map((c) => ({
    ...c,
    visitCount: visitMap.get(c._id.toString()) || 0,
    bookingCount: bookingMap.get(c._id.toString()) || 0
  }));

  res.json({
    success: true,
    data,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const getCustomerHistory = asyncHandler(async (req, res) => {
  const customer = await User.findOne({ _id: req.params.id, role: 'user' }).lean();
  if (!customer) throw notFound('Customer not found');

  const [visits, bookings, visitPayments, roomPayments, refunds] = await Promise.all([
    Visit.find({ user: customer._id }).populate('property', 'name').sort({ createdAt: -1 }).lean(),
    RoomBooking.find({ user: customer._id })
      .populate('property', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    VisitPayment.find({ user: customer._id }).sort({ createdAt: -1 }).lean(),
    RoomPayment.find({ user: customer._id }).sort({ createdAt: -1 }).lean(),
    Refund.find({ user: customer._id }).sort({ createdAt: -1 }).lean()
  ]);

  res.json({
    success: true,
    data: { customer, visits, bookings, visitPayments, roomPayments, refunds }
  });
});

export const blockCustomer = asyncHandler(async (req, res) => {
  const customer = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'user' },
    { $set: { status: 'blocked' }, $inc: { tokenVersion: 1 } },
    { new: true }
  );
  if (!customer) throw notFound('Customer not found');

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'CUSTOMER_BLOCKED',
    entityType: 'User',
    entityId: customer._id.toString(),
    req
  });

  res.json({ success: true, message: 'Customer blocked', data: customer });
});

export const unblockCustomer = asyncHandler(async (req, res) => {
  const customer = await User.findOneAndUpdate(
    { _id: req.params.id, role: 'user' },
    { $set: { status: 'active' } },
    { new: true }
  );
  if (!customer) throw notFound('Customer not found');

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'CUSTOMER_UNBLOCKED',
    entityType: 'User',
    entityId: customer._id.toString(),
    req
  });

  res.json({ success: true, message: 'Customer unblocked', data: customer });
});

export const deleteCustomer = asyncHandler(async (req, res) => {
  const customer = await User.findOne({ _id: req.params.id, role: 'user' });
  if (!customer) throw notFound('Customer not found');

  const userReviews = await Review.find({ user: customer._id }).select('property').lean();
  const affectedPropertyIds = [
    ...new Set(userReviews.map((r) => r.property?.toString()).filter(Boolean))
  ];

  await Promise.all([
    User.deleteOne({ _id: customer._id }),
    Notification.deleteMany({ user: customer._id }),
    Otp.deleteMany({ email: customer.email }),
    Review.deleteMany({ user: customer._id })
  ]);

  if (affectedPropertyIds.length > 0) {
    await Promise.all(affectedPropertyIds.map((pid) => recomputePropertyRating(pid)));
  }

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'CUSTOMER_DELETED',
    entityType: 'User',
    entityId: customer._id.toString(),
    before: { name: customer.name, email: customer.email, mobile: customer.mobile },
    req
  });

  res.json({ success: true, message: 'Customer deleted permanently from database' });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const skip = (page - 1) * limit;

  const filter = {};
  if (typeof req.query.entityType === 'string' && req.query.entityType.trim()) {
    filter.entityType = req.query.entityType.trim();
  }
  if (typeof req.query.action === 'string' && req.query.action.trim()) {
    filter.action = req.query.action.trim();
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter).populate('actor', 'name email role').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

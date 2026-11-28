import { Review, RoomBooking, Visit } from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createAndEmitAdminNotification } from '../services/notification.service.js';

export const createReview = asyncHandler(async (req, res) => {
  const { bookingId, visitId, rating, comment } = req.body;
  let propertyId = null;

  if (bookingId) {
    const booking = await RoomBooking.findOne({ _id: bookingId, user: req.user._id }).lean();
    if (!booking) throw notFound('Booking not found');
    if (booking.status !== 'BOOKED') {
      throw badRequest('You can only review confirmed (BOOKED) room bookings', 'NOT_ELIGIBLE');
    }
    propertyId = booking.property;
  } else {
    const visit = await Visit.findOne({ _id: visitId, user: req.user._id }).lean();
    if (!visit) throw notFound('Visit not found');
    if (visit.status !== 'COMPLETED') {
      throw badRequest('You can only review COMPLETED property visits', 'NOT_ELIGIBLE');
    }
    propertyId = visit.property;
  }

  let review;
  try {
    review = await Review.create({
      user: req.user._id,
      property: propertyId,
      booking: bookingId || null,
      visit: visitId || null,
      rating,
      comment,
      status: 'PENDING'
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict('You have already submitted a review for this record', 'REVIEW_EXISTS');
    }
    throw err;
  }

  await createAndEmitAdminNotification({
    type: 'REVIEW_SUBMITTED',
    socketEvent: 'review:submitted',
    title: 'New Review Submitted',
    message: `${req.user.name} submitted a ${rating}-star review awaiting moderation.`,
    data: { refType: 'Review', refId: review._id.toString(), url: '/admin/reviews' },
    requiresAction: true
  });

  res.status(201).json({
    success: true,
    message: 'Review submitted for admin approval',
    data: review
  });
});

export const getMyReviews = asyncHandler(async (req, res) => {
  const reviews = await Review.find({ user: req.user._id })
    .populate('property', 'name images locality')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, data: reviews });
});

export const getPropertyReviews = asyncHandler(async (req, res) => {
  const reviews = await Review.find({
    property: req.params.id,
    status: 'APPROVED'
  })
    .populate('user', 'name')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.json({ success: true, data: reviews });
});

export const getFeaturedReviews = asyncHandler(async (_req, res) => {
  const reviews = await Review.find({
    status: 'APPROVED',
    isFeatured: true
  })
    .populate('user', 'name')
    .populate({
      path: 'property',
      select: 'name locality',
      populate: { path: 'locality', select: 'name' }
    })
    .sort({ createdAt: -1 })
    .limit(12)
    .lean();

  res.json({ success: true, data: reviews });
});

// ======================== ADMIN REVIEWS ========================

export const listAdminReviews = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.rating) filter.rating = Number(req.query.rating);

  const [items, total] = await Promise.all([
    Review.find(filter)
      .populate('user', 'name email mobile')
      .populate('property', 'name')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter)
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) }
  });
});

export const approveAdminReview = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndUpdate(
    req.params.id,
    { $set: { status: 'APPROVED', moderatedBy: req.user._id, moderatedAt: new Date() } },
    { new: true }
  );
  if (!review) throw notFound('Review not found');
  res.json({ success: true, data: review });
});

export const rejectAdminReview = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndUpdate(
    req.params.id,
    { $set: { status: 'REJECTED', isFeatured: false, moderatedBy: req.user._id, moderatedAt: new Date() } },
    { new: true }
  );
  if (!review) throw notFound('Review not found');
  res.json({ success: true, data: review });
});

export const toggleAdminReviewFeatured = asyncHandler(async (req, res) => {
  const review = await Review.findById(req.params.id);
  if (!review) throw notFound('Review not found');
  if (review.status !== 'APPROVED') {
    throw badRequest('Only APPROVED reviews can be featured on the homepage');
  }
  review.isFeatured = !review.isFeatured;
  await review.save();
  res.json({ success: true, data: review });
});

export const deleteAdminReview = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndDelete(req.params.id);
  if (!review) throw notFound('Review not found');
  res.json({ success: true, message: 'Review deleted' });
});

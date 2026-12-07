import mongoose from 'mongoose';
import { Property, Review, RoomBooking, Visit } from '../models/index.js';
import { badRequest, conflict, notFound } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { createAndEmitAdminNotification } from '../services/notification.service.js';

export const recomputePropertyRating = async (propertyId) => {
  const objId = new mongoose.Types.ObjectId(String(propertyId));
  const stats = await Review.aggregate([
    { $match: { property: objId, status: 'APPROVED' } },
    {
      $group: {
        _id: '$property',
        avgRating: { $avg: '$rating' },
        reviewCount: { $sum: 1 }
      }
    }
  ]);

  const summary = stats[0];
  const reviewCount = summary ? summary.reviewCount : 0;
  const rating = summary ? Number(summary.avgRating.toFixed(1)) : 0;

  await Property.findByIdAndUpdate(objId, { $set: { rating, reviewCount } });
  return { rating, reviewCount };
};

export const createReview = asyncHandler(async (req, res) => {
  const propertyIdParam = req.params.id;
  const { bookingId, visitId, propertyId: bodyPropertyId, rating, comment } = req.body;
  const directPropertyId = propertyIdParam || bodyPropertyId;

  let targetPropertyId = null;
  let initialStatus = 'PENDING';

  if (directPropertyId) {
    const prop = await Property.findOne({ _id: directPropertyId, isDeleted: false }).lean();
    if (!prop) throw notFound('Property not found');

    const alreadyReviewed = await Review.exists({
      user: req.user._id,
      property: prop._id
    });
    if (alreadyReviewed) {
      throw conflict(
        'You have already reviewed this property. Please edit your existing review instead.',
        'REVIEW_EXISTS'
      );
    }

    targetPropertyId = prop._id;
    initialStatus = 'APPROVED';
  } else if (bookingId) {
    const booking = await RoomBooking.findOne({ _id: bookingId, user: req.user._id }).lean();
    if (!booking) throw notFound('Booking not found');
    if (booking.status !== 'BOOKED') {
      throw badRequest('You can only review confirmed (BOOKED) room bookings', 'NOT_ELIGIBLE');
    }
    targetPropertyId = booking.property;
  } else {
    const visit = await Visit.findOne({ _id: visitId, user: req.user._id }).lean();
    if (!visit) throw notFound('Visit not found');
    if (visit.status !== 'COMPLETED') {
      throw badRequest('You can only review COMPLETED property visits', 'NOT_ELIGIBLE');
    }
    targetPropertyId = visit.property;
  }

  let review;
  try {
    review = await Review.create({
      user: req.user._id,
      property: targetPropertyId,
      booking: bookingId || null,
      visit: visitId || null,
      rating,
      comment,
      status: initialStatus
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict('You have already submitted a review for this property', 'REVIEW_EXISTS');
    }
    throw err;
  }

  let propertySummary = null;
  if (initialStatus === 'APPROVED') {
    propertySummary = await recomputePropertyRating(targetPropertyId);
  }

  await createAndEmitAdminNotification({
    type: 'REVIEW_SUBMITTED',
    socketEvent: 'review:submitted',
    title: 'New Review Submitted',
    message:
      initialStatus === 'APPROVED'
        ? `${req.user.name} posted a ${rating}-star review.`
        : `${req.user.name} submitted a ${rating}-star review awaiting moderation.`,
    data: { refType: 'Review', refId: review._id.toString(), url: '/admin/reviews' },
    requiresAction: initialStatus !== 'APPROVED'
  });

  const populatedReview = await Review.findById(review._id).populate('user', 'name').lean();

  res.status(201).json({
    success: true,
    message:
      initialStatus === 'APPROVED'
        ? 'Review published successfully'
        : 'Review submitted for admin approval',
    data: populatedReview,
    ...(propertySummary ? { meta: propertySummary } : {})
  });
});

export const updateMyReview = asyncHandler(async (req, res) => {
  const { rating, comment } = req.body;
  const filter = req.baseUrl?.includes('/properties')
    ? { property: req.params.id, user: req.user._id }
    : { _id: req.params.id, user: req.user._id };

  const review = await Review.findOne(filter);
  if (!review) {
    throw notFound('Review not found');
  }

  review.rating = rating;
  review.comment = comment;
  await review.save();

  const propertySummary = await recomputePropertyRating(review.property);
  const populated = await Review.findById(review._id).populate('user', 'name').lean();

  res.json({
    success: true,
    message: 'Review updated successfully',
    data: populated,
    meta: propertySummary
  });
});

export const getMyReviews = asyncHandler(async (req, res) => {
  const reviews = await Review.find({ user: req.user._id })
    .populate('property', 'name images locality rating reviewCount')
    .sort({ createdAt: -1 })
    .lean();

  res.json({ success: true, data: reviews });
});

export const getPropertyReviews = asyncHandler(async (req, res) => {
  const [reviews, property] = await Promise.all([
    Review.find({
      property: req.params.id,
      status: 'APPROVED'
    })
      .populate('user', 'name')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    Property.findOne({ _id: req.params.id, isDeleted: false })
      .select('rating reviewCount')
      .lean()
  ]);

  if (!property) {
    throw notFound('Property not found');
  }

  const totalReviews = reviews.length;
  const averageRating =
    totalReviews > 0
      ? Number((reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / totalReviews).toFixed(1))
      : 0;

  res.json({
    success: true,
    data: reviews,
    meta: {
      averageRating,
      totalReviews
    }
  });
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
  await recomputePropertyRating(review.property);
  res.json({ success: true, data: review });
});

export const hideAdminReview = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndUpdate(
    req.params.id,
    { $set: { status: 'HIDDEN', isFeatured: false, moderatedBy: req.user._id, moderatedAt: new Date() } },
    { new: true }
  );
  if (!review) throw notFound('Review not found');
  await recomputePropertyRating(review.property);
  res.json({ success: true, data: review });
});

export const rejectAdminReview = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndUpdate(
    req.params.id,
    { $set: { status: 'REJECTED', isFeatured: false, moderatedBy: req.user._id, moderatedAt: new Date() } },
    { new: true }
  );
  if (!review) throw notFound('Review not found');
  await recomputePropertyRating(review.property);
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
  await recomputePropertyRating(review.property);
  res.json({ success: true, message: 'Review deleted' });
});

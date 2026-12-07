import bcrypt from 'bcryptjs';
import { User } from '../models/index.js';
import { badRequest } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { recordAudit } from '../services/audit.service.js';

export const getProfile = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        mobile: req.user.mobile,
        role: req.user.role,
        status: req.user.status,
        emailVerified: req.user.emailVerified,
        createdAt: req.user.createdAt
      }
    }
  });
});

export const updateProfile = asyncHandler(async (req, res) => {
  const { name, mobile } = req.body;
  const before = { name: req.user.name, mobile: req.user.mobile };

  req.user.name = name;
  req.user.mobile = mobile;
  await req.user.save();

  await recordAudit({
    actor: req.user._id,
    actorRole: req.user.role,
    action: 'PROFILE_UPDATED',
    entityType: 'User',
    entityId: req.user._id.toString(),
    before,
    after: { name: req.user.name, mobile: req.user.mobile },
    req
  });

  res.json({
    success: true,
    message: 'Profile updated successfully',
    data: {
      user: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        mobile: req.user.mobile,
        role: req.user.role
      }
    }
  });
});

export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const user = await User.findById(req.user._id).select('+passwordHash');
  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    throw badRequest('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await recordAudit({
    actor: user._id,
    actorRole: user.role,
    action: 'PASSWORD_CHANGED',
    entityType: 'User',
    entityId: user._id.toString(),
    req
  });

  res.json({
    success: true,
    message: 'Password changed successfully'
  });
});

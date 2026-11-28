import { UtrRegistry } from '../models/index.js';
import { conflict } from '../utils/ApiError.js';
import { recordAudit } from './audit.service.js';

/**
 * Reserves a 12-digit UTR in UtrRegistry so it cannot be reused by any active Visit or Room payment.
 */
export const reserveActiveUtr = async ({ utr, paymentType, paymentId, userId }) => {
  try {
    await UtrRegistry.create({
      utr,
      paymentType,
      paymentId,
      user: userId
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw conflict(
        'This 12-digit UTR is already submitted on an active or verified payment. Contact admin if you need assistance.',
        'DUPLICATE_UTR'
      );
    }
    throw err;
  }
};

/**
 * Releases a UTR from UtrRegistry (e.g. upon rejection) while keeping it in payment history and audit log.
 */
export const releaseUtr = async ({ utr, paymentId }) => {
  if (!utr) return;
  await UtrRegistry.deleteOne({ utr, paymentId });
};

/**
 * Admin manual override to release a duplicate UTR lock with mandatory audit logging.
 */
export const adminOverrideDuplicateUtr = async ({ utr, adminUser, reason, req }) => {
  const existing = await UtrRegistry.findOne({ utr });
  if (existing) {
    await existing.deleteOne();
  }

  await recordAudit({
    actor: adminUser._id,
    actorRole: 'admin',
    action: 'DUPLICATE_UTR_MANUAL_OVERRIDE',
    entityType: 'UtrRegistry',
    entityId: utr,
    before: existing ? existing.toObject() : null,
    after: null,
    reason,
    req
  });
};

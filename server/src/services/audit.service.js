import { AuditLog } from '../models/AuditLog.js';

export const recordAudit = async ({
  actor = null,
  actorRole = 'system',
  action,
  entityType,
  entityId,
  before = null,
  after = null,
  reason = '',
  req = null
}) => {
  return AuditLog.create({
    actor,
    actorRole,
    action,
    entityType,
    entityId: String(entityId),
    before,
    after,
    reason,
    ip: req?.ip || '',
    userAgent: req?.get?.('user-agent') || ''
  });
};

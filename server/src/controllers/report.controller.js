import { asyncHandler } from '../utils/asyncHandler.js';
import { recordAudit } from '../services/audit.service.js';
import { generateReportExport } from '../services/report.service.js';

export const exportAdminReport = asyncHandler(async (req, res) => {
  const { type = 'bookings', format = 'xlsx', range = 'all', from, to } = req.query;

  const { filename, contentType, body } = await generateReportExport({
    type: String(type),
    format: String(format),
    range: String(range),
    from: from ? String(from) : undefined,
    to: to ? String(to) : undefined
  });

  await recordAudit({
    actor: req.user._id,
    actorRole: 'admin',
    action: 'REPORT_EXPORTED',
    entityType: 'Report',
    entityId: filename,
    after: { type, format, range, from, to },
    req
  });

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
});

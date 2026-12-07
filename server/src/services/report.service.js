import ExcelJS from 'exceljs';
import {
  Amenity,
  ApplicationSetting,
  AuditLog,
  Locality,
  Notification,
  OwnerProfession,
  Property,
  PropertyType,
  Refund,
  Review,
  RoomBooking,
  RoomPayment,
  SuitableFor,
  User,
  Visit,
  VisitPackage,
  VisitPayment
} from '../models/index.js';
import { badRequest } from '../utils/ApiError.js';
import { getTodayIST, isValidDateString } from '../utils/dateHelpers.js';

const IST_OFFSET = '+05:30';

export const resolveDateRange = ({ range = 'all', from, to }) => {
  const today = getTodayIST();
  const todayDt = new Date(`${today}T00:00:00${IST_OFFSET}`);

  if (range === 'all') {
    return { filter: {}, label: today };
  }

  let start;
  let end = new Date(`${today}T23:59:59.999${IST_OFFSET}`);
  let label = today;

  if (range === 'today') {
    start = todayDt;
  } else if (range === 'yesterday') {
    start = new Date(todayDt.getTime() - 24 * 60 * 60 * 1000);
    end = new Date(todayDt.getTime() - 1);
    label = start.toISOString().slice(0, 10);
  } else if (range === 'last7') {
    start = new Date(todayDt.getTime() - 6 * 24 * 60 * 60 * 1000);
    label = `${start.toISOString().slice(0, 10)}_to_${today}`;
  } else if (range === 'last30') {
    start = new Date(todayDt.getTime() - 29 * 24 * 60 * 60 * 1000);
    label = `${start.toISOString().slice(0, 10)}_to_${today}`;
  } else if (range === 'month') {
    const monthStart = `${today.slice(0, 7)}-01`;
    start = new Date(`${monthStart}T00:00:00${IST_OFFSET}`);
    label = `${monthStart}_to_${today}`;
  } else if (range === 'custom') {
    if (!isValidDateString(from) || !isValidDateString(to) || to < from) {
      throw badRequest('Provide valid custom from and to dates (YYYY-MM-DD)', 'INVALID_DATE_RANGE');
    }
    start = new Date(`${from}T00:00:00${IST_OFFSET}`);
    end = new Date(`${to}T23:59:59.999${IST_OFFSET}`);
    label = `${from}_to_${to}`;
  } else {
    throw badRequest(`Invalid date range preset: ${range}`, 'INVALID_RANGE');
  }

  return {
    filter: { createdAt: { $gte: start, $lte: end } },
    label
  };
};

const fmtDate = (d) => {
  if (!d) return '';
  const ist = new Date(new Date(d).getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().replace('T', ' ').slice(0, 19);
};

const fetchCategoryDataset = async (type, dateFilter) => {
  switch (type) {
    case 'customers': {
      const rows = await User.find({ role: 'user', ...dateFilter })
        .select('-passwordHash')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((u) => ({
        ID: u._id.toString(),
        Name: u.name,
        Email: u.email,
        Mobile: u.mobile,
        AccountStatus: u.status,
        LastLoginAt: fmtDate(u.lastLoginAt),
        CreatedAt: fmtDate(u.createdAt),
        UpdatedAt: fmtDate(u.updatedAt)
      }));
    }
    case 'properties': {
      const rows = await Property.find({ isDeleted: false, ...dateFilter })
        .select('+owner.name +owner.mobile +owner.profession')
        .populate('locality', 'name')
        .populate('propertyType', 'name')
        .populate('suitableFor', 'name')
        .populate('amenities', 'name')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((p) => ({
        ID: p._id.toString(),
        PropertyName: p.name,
        Locality: p.locality?.name || '',
        PropertyType: p.propertyType?.name || '',
        SuitableFor: (p.suitableFor || []).map((s) => s.name).join(', '),
        Amenities: (p.amenities || []).map((a) => a.name).join(', '),
        DailyPrice: p.pricePerDay,
        CheckInTime: p.checkInTime,
        CheckOutTime: p.checkOutTime,
        AvailabilityStatus: p.availabilityStatus,
        Featured: p.isFeatured ? 'Yes' : 'No',
        OwnerName: p.owner?.name || '',
        OwnerMobile: p.owner?.mobile || '',
        OwnerProfession: p.owner?.profession || '',
        CreatedAt: fmtDate(p.createdAt),
        UpdatedAt: fmtDate(p.updatedAt)
      }));
    }
    case 'visits': {
      const rows = await Visit.find(dateFilter)
        .populate('user', 'name mobile email')
        .populate({
          path: 'property',
          select: 'name locality propertyType',
          populate: [
            { path: 'locality', select: 'name' },
            { path: 'propertyType', select: 'name' }
          ]
        })
        .populate('properties', 'name')
        .populate('additionalProperties', 'name')
        .populate('visitPayment', 'code finalAmount status utr method')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((v) => {
        const allProps = v.properties?.length
          ? v.properties
          : [v.property, ...(v.additionalProperties || [])].filter(Boolean);
        return {
          VisitID: v.code,
          Source: v.visitSource || 'ONLINE',
          CustomerName: v.customer?.name || v.user?.name || '',
          CustomerEmail: v.customer?.email || v.user?.email || '',
          Mobile: v.customer?.mobile || v.user?.mobile || '',
          Profession: v.customer?.profession || '',
          PeopleCount: v.customer?.peopleCount || 1,
          PropertyCount: v.propertyCount || allProps.length || 1,
          SelectedProperties: allProps.map((p) => p.name).join('; '),
          PropertyName: v.property?.name || '',
          Locality: v.property?.locality?.name || '',
          PropertyType: v.property?.propertyType?.name || '',
          AdditionalProperties: (v.additionalProperties || []).map((ap) => ap.name).join('; '),
          VisitDate: v.date,
          VisitSlot: v.slotLabel,
          Amount: v.totalCharges ?? v.visitPayment?.finalAmount ?? v.offlinePayment?.amount ?? 0,
          PaymentMethod: v.visitPayment?.method || v.offlinePayment?.method || '',
          UTR: v.visitPayment?.utr || '',
          PaymentStatus: v.visitPayment?.status || v.offlinePayment?.status || '',
          VisitStatus: v.status,
          CreatedAt: fmtDate(v.createdAt),
          UpdatedAt: fmtDate(v.updatedAt)
        };
      });
    }
    case 'bookings': {
      const rows = await RoomBooking.find(dateFilter)
        .populate('user', 'name mobile email')
        .populate({
          path: 'property',
          select: 'name locality propertyType',
          populate: [
            { path: 'locality', select: 'name' },
            { path: 'propertyType', select: 'name' }
          ]
        })
        .populate('additionalProperties', 'name')
        .populate('roomPayment', 'code utr status')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((b) => ({
        BookingID: b.code,
        Source: b.bookingSource || 'ONLINE',
        CustomerName: b.user?.name || b.customer?.name || '',
        CustomerEmail: b.user?.email || b.customer?.email || '',
        Mobile: b.user?.mobile || b.customer?.mobile || '',
        PeopleCount: b.customer?.peopleCount || 1,
        PropertyName: b.property?.name || '',
        Locality: b.property?.locality?.name || '',
        AdditionalProperties: (b.additionalProperties || []).map((ap) => ap.name).join('; '),
        CheckInDate: b.checkIn,
        CheckOutDate: b.checkOut,
        CheckInTime: b.checkInTime,
        CheckOutTime: b.checkOutTime,
        Days: b.days,
        DailyPrice: b.pricePerDay,
        TotalAmount: b.totalAmount,
        PaymentMethod: b.roomPayment ? 'ONLINE_UPI' : b.offlinePayment?.method || 'NONE',
        UTR: b.roomPayment?.utr || b.offlinePayment?.reference || '',
        PaymentStatus: b.roomPayment?.status || b.offlinePayment?.status || 'UNPAID',
        BookingStatus: b.status,
        CreatedAt: fmtDate(b.createdAt),
        UpdatedAt: fmtDate(b.updatedAt)
      }));
    }
    case 'visit-payments': {
      const rows = await VisitPayment.find(dateFilter)
        .populate('user', 'name mobile email')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((p) => ({
        PaymentID: p.code,
        CustomerName: p.user?.name || '',
        Mobile: p.user?.mobile || '',
        Email: p.user?.email || '',
        Package: p.packageName,
        VisitCount: p.visitCount,
        VisitsUsed: p.visitsUsed,
        TotalAmount: p.totalAmount,
        Discount: p.discount,
        FinalAmount: p.finalAmount,
        Method: p.method,
        UTR: p.utr || '',
        RejectedUTRs: (p.rejectedUtrs || []).join('; '),
        PaymentStatus: p.status,
        CreatedAt: fmtDate(p.createdAt),
        UpdatedAt: fmtDate(p.updatedAt)
      }));
    }
    case 'room-payments': {
      const rows = await RoomPayment.find(dateFilter)
        .populate('user', 'name mobile email')
        .populate('booking', 'code status')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((p) => ({
        PaymentID: p.code,
        BookingID: p.booking?.code || '',
        CustomerName: p.user?.name || '',
        Mobile: p.user?.mobile || '',
        Email: p.user?.email || '',
        PropertyName: p.propertyName,
        Dates: `${p.checkIn} to ${p.checkOut}`,
        Days: p.days,
        TotalAmount: p.totalAmount,
        UTR: p.utr || '',
        RejectedUTRs: (p.rejectedUtrs || []).join('; '),
        PaymentStatus: p.status,
        BookingStatus: p.booking?.status || '',
        ConflictDetected: p.conflict?.detected ? 'Yes' : 'No',
        CreatedAt: fmtDate(p.createdAt),
        UpdatedAt: fmtDate(p.updatedAt)
      }));
    }
    case 'refunds': {
      const rows = await Refund.find(dateFilter)
        .populate('user', 'name mobile email')
        .populate('bookingId', 'code')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((r) => ({
        RefundID: r.code,
        Type: r.type,
        BookingID: r.bookingId?.code || '',
        CustomerName: r.user?.name || '',
        Mobile: r.user?.mobile || '',
        Amount: r.amount,
        Reason: r.reason,
        RefundReference: r.refundReference || '',
        Status: r.status,
        Notes: r.notes || '',
        CreatedAt: fmtDate(r.createdAt),
        UpdatedAt: fmtDate(r.updatedAt)
      }));
    }
    case 'reviews': {
      const rows = await Review.find(dateFilter)
        .populate('user', 'name mobile')
        .populate('property', 'name')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((r) => ({
        ID: r._id.toString(),
        CustomerName: r.user?.name || '',
        Mobile: r.user?.mobile || '',
        PropertyName: r.property?.name || '',
        Rating: r.rating,
        Comment: r.comment,
        Status: r.status,
        Featured: r.isFeatured ? 'Yes' : 'No',
        CreatedAt: fmtDate(r.createdAt),
        UpdatedAt: fmtDate(r.updatedAt)
      }));
    }
    case 'notifications': {
      const rows = await Notification.find(dateFilter)
        .populate('recipientUser', 'name mobile')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((n) => ({
        ID: n._id.toString(),
        RecipientRole: n.recipientRole,
        RecipientName: n.recipientUser?.name || 'Admin',
        Type: n.type,
        Title: n.title,
        Message: n.message,
        IsRead: n.isRead ? 'Yes' : 'No',
        CreatedAt: fmtDate(n.createdAt),
        UpdatedAt: fmtDate(n.updatedAt)
      }));
    }
    case 'audit-logs': {
      const rows = await AuditLog.find(dateFilter)
        .populate('actor', 'name email role')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((a) => ({
        ID: a._id.toString(),
        ActorName: a.actor?.name || 'System',
        ActorEmail: a.actor?.email || '',
        ActorRole: a.actorRole,
        Action: a.action,
        EntityType: a.entityType,
        EntityID: a.entityId,
        Reason: a.reason || '',
        CreatedAt: fmtDate(a.createdAt)
      }));
    }
    default:
      throw badRequest(`Unsupported report category: ${type}`, 'INVALID_REPORT_TYPE');
  }
};

const fetchCompleteBackup = async (dateFilter, rangeLabel) => {
  const [
    users,
    localities,
    propertyTypes,
    suitableFor,
    amenities,
    ownerProfessions,
    properties,
    visitPackages,
    visits,
    visitPayments,
    bookings,
    roomPayments,
    refunds,
    reviews,
    notifications,
    auditLogs,
    settings
  ] = await Promise.all([
    User.find(dateFilter)
      .select('-passwordHash -failedLoginCount -lockUntil -tokenVersion')
      .sort({ createdAt: -1 })
      .lean(),
    Locality.find().sort({ sortOrder: 1, name: 1 }).lean(),
    PropertyType.find().sort({ sortOrder: 1, name: 1 }).lean(),
    SuitableFor.find().sort({ sortOrder: 1, name: 1 }).lean(),
    Amenity.find().sort({ sortOrder: 1, name: 1 }).lean(),
    OwnerProfession.find().sort({ sortOrder: 1, name: 1 }).lean(),
    Property.find(dateFilter)
      .select('+owner.name +owner.mobile +owner.profession')
      .populate('locality', 'name')
      .populate('propertyType', 'name')
      .populate('suitableFor', 'name')
      .populate('amenities', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    VisitPackage.find().sort({ visitCount: 1 }).lean(),
    Visit.find(dateFilter)
      .populate('user', 'name email mobile')
      .populate('property', 'name pricePerDay')
      .populate('additionalProperties', 'name pricePerDay')
      .populate('visitPayment', 'code finalAmount status utr method')
      .sort({ createdAt: -1 })
      .lean(),
    VisitPayment.find(dateFilter).populate('user', 'name email mobile').sort({ createdAt: -1 }).lean(),
    RoomBooking.find(dateFilter)
      .populate('user', 'name email mobile')
      .populate('property', 'name pricePerDay checkInTime checkOutTime')
      .populate('additionalProperties', 'name pricePerDay')
      .populate('roomPayment', 'code utr status totalAmount')
      .sort({ createdAt: -1 })
      .lean(),
    RoomPayment.find(dateFilter)
      .populate('user', 'name email mobile')
      .populate('booking', 'code status')
      .sort({ createdAt: -1 })
      .lean(),
    Refund.find(dateFilter)
      .populate('user', 'name email mobile')
      .populate('bookingId', 'code')
      .sort({ createdAt: -1 })
      .lean(),
    Review.find(dateFilter)
      .populate('user', 'name email')
      .populate('property', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    Notification.find(dateFilter)
      .populate('recipientUser', 'name email')
      .sort({ createdAt: -1 })
      .lean(),
    AuditLog.find(dateFilter).populate('actor', 'name email role').sort({ createdAt: -1 }).lean(),
    ApplicationSetting.find().lean()
  ]);

  return {
    metadata: {
      appName: 'Ranchi Rental Service',
      exportedAt: new Date().toISOString(),
      dateRange: rangeLabel,
      counts: {
        users: users.length,
        properties: properties.length,
        visitsTotal: visits.length,
        onlineVisits: visits.filter((v) => (v.visitSource || 'ONLINE') === 'ONLINE').length,
        offlineVisits: visits.filter((v) => v.visitSource === 'OFFLINE').length,
        bookingsTotal: bookings.length,
        onlineBookings: bookings.filter((b) => (b.bookingSource || 'ONLINE') === 'ONLINE').length,
        offlineBookings: bookings.filter((b) => b.bookingSource === 'OFFLINE').length,
        visitPayments: visitPayments.length,
        roomPayments: roomPayments.length,
        refunds: refunds.length,
        reviews: reviews.length,
        notifications: notifications.length,
        auditLogs: auditLogs.length
      }
    },
    exportedAt: new Date().toISOString(),
    collections: {
      users,
      localities,
      propertyTypes,
      suitableFor,
      amenities,
      ownerProfessions,
      properties,
      visitPackages,
      visits,
      visitPayments,
      bookings,
      roomPayments,
      refunds,
      reviews,
      notifications,
      auditLogs,
      settings
    }
  };
};

const neutralizeFormula = (str) => (/^[=+\-@\t\r]/.test(str) ? `'${str}` : str);

const escapeCsvValue = (val) => {
  const raw = val === null || val === undefined ? '' : String(val);
  const str = neutralizeFormula(raw);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const rowsToCsvLines = (rows) => {
  if (!rows.length) return ['No records found'];
  const headers = Object.keys(rows[0]);
  const lines = [headers.map(escapeCsvValue).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvValue(row[h])).join(','));
  }
  return lines;
};

const rowsToCsv = (rows) => `\uFEFF${rowsToCsvLines(rows).join('\r\n')}\r\n`;

const addWorksheetFromRows = (workbook, sheetName, rows) => {
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  if (!rows.length) {
    sheet.addRow(['No records found']);
    sheet.getColumn(1).width = 24;
    return;
  }

  const headers = Object.keys(rows[0]);
  sheet.columns = headers.map((h) => {
    let maxLen = h.length;
    for (const row of rows) {
      const valLen = String(row[h] ?? '').length;
      if (valLen > maxLen) maxLen = valLen;
    }
    return {
      header: h,
      key: h,
      width: Math.min(48, Math.max(14, maxLen + 4))
    };
  });

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' }
  };
  headerRow.alignment = { vertical: 'middle' };
  headerRow.height = 24;

  rows.forEach((r) => {
    const safeRow = {};
    for (const key of headers) {
      const val = r[key];
      safeRow[key] = typeof val === 'string' ? neutralizeFormula(val) : val;
    }
    const added = sheet.addRow(safeRow);
    added.alignment = { vertical: 'top', wrapText: true };
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: headers.length }
  };
};

export const generateReportExport = async ({ type, format, range = 'all', from, to }) => {
  const { filter, label } = resolveDateRange({ range, from, to });
  const baseName = type === 'complete' ? `complete_backup_${label}` : `${type}_${label}`;

  if (format === 'json') {
    const payload =
      type === 'complete'
        ? await fetchCompleteBackup(filter, label)
        : {
            exportedAt: new Date().toISOString(),
            category: type,
            dateRange: label,
            count: 0,
            records: await fetchCategoryDataset(type, filter)
          };
    if (type !== 'complete') {
      payload.count = payload.records.length;
    }
    return {
      filename: `${baseName}.json`,
      contentType: 'application/json; charset=utf-8',
      body: Buffer.from(JSON.stringify(payload, null, 2), 'utf8')
    };
  }

  if (format === 'csv') {
    if (type === 'complete') {
      const categories = [
        'customers',
        'properties',
        'visits',
        'bookings',
        'visit-payments',
        'room-payments',
        'refunds',
        'reviews',
        'notifications',
        'audit-logs'
      ];
      const sections = [];
      for (const cat of categories) {
        const rows = await fetchCategoryDataset(cat, filter);
        sections.push(`=== ${cat.toUpperCase()} (${rows.length}) ===`);
        sections.push(...rowsToCsvLines(rows));
        sections.push('');
      }
      return {
        filename: `${baseName}.csv`,
        contentType: 'text/csv; charset=utf-8',
        body: Buffer.from(`\uFEFF${sections.join('\r\n')}\r\n`, 'utf8')
      };
    }

    const rows = await fetchCategoryDataset(type, filter);
    return {
      filename: `${baseName}.csv`,
      contentType: 'text/csv; charset=utf-8',
      body: Buffer.from(rowsToCsv(rows), 'utf8')
    };
  }

  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Ranchi Rental Service';
    workbook.created = new Date();

    if (type === 'complete') {
      const categories = [
        'customers',
        'properties',
        'visits',
        'bookings',
        'visit-payments',
        'room-payments',
        'refunds',
        'reviews',
        'notifications',
        'audit-logs'
      ];

      const summaryRows = [];
      const datasets = {};

      for (const cat of categories) {
        const rows = await fetchCategoryDataset(cat, filter);
        datasets[cat] = rows;
        summaryRows.push({
          Section: cat,
          RecordCount: rows.length,
          DateFilter: label,
          ExportedAt: fmtDate(new Date())
        });
      }

      addWorksheetFromRows(workbook, 'overview', summaryRows);
      for (const cat of categories) {
        addWorksheetFromRows(workbook, cat, datasets[cat]);
      }

      const [localities, propertyTypes, suitableFor, amenities, ownerProfessions, visitPackages] =
        await Promise.all([
          Locality.find().lean(),
          PropertyType.find().lean(),
          SuitableFor.find().lean(),
          Amenity.find().lean(),
          OwnerProfession.find().lean(),
          VisitPackage.find().lean()
        ]);

      const masterRows = [
        ...localities.map((x) => ({ Type: 'Locality', Name: x.name, Active: x.isActive ? 'Yes' : 'No', Details: x.slug })),
        ...propertyTypes.map((x) => ({ Type: 'PropertyType', Name: x.name, Active: x.isActive ? 'Yes' : 'No', Details: '' })),
        ...suitableFor.map((x) => ({ Type: 'SuitableFor', Name: x.name, Active: x.isActive ? 'Yes' : 'No', Details: '' })),
        ...amenities.map((x) => ({ Type: 'Amenity', Name: x.name, Active: x.isActive ? 'Yes' : 'No', Details: '' })),
        ...ownerProfessions.map((x) => ({ Type: 'OwnerProfession', Name: x.name, Active: x.isActive ? 'Yes' : 'No', Details: '' })),
        ...visitPackages.map((x) => ({ Type: 'VisitPackage', Name: x.name, Active: x.isActive ? 'Yes' : 'No', Details: `${x.visitCount} visit(s), ₹${x.price}` }))
      ];
      addWorksheetFromRows(workbook, 'master-data', masterRows);
    } else {
      const rows = await fetchCategoryDataset(type, filter);
      addWorksheetFromRows(workbook, type, rows);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return {
      filename: `${baseName}.xlsx`,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      body: Buffer.from(buffer)
    };
  }

  throw badRequest(`Unsupported export format: ${format}`, 'INVALID_FORMAT');
};

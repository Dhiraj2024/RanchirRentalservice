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

const fmtDate = (d) => (d ? new Date(d).toISOString() : '');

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
        CreatedAt: fmtDate(u.createdAt),
        UpdatedAt: fmtDate(u.updatedAt)
      }));
    }
    case 'properties': {
      const rows = await Property.find({ isDeleted: false, ...dateFilter })
        .select('+owner.name +owner.mobile +owner.profession')
        .populate('locality', 'name')
        .populate('propertyType', 'name')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((p) => ({
        ID: p._id.toString(),
        PropertyName: p.name,
        Locality: p.locality?.name || '',
        PropertyType: p.propertyType?.name || '',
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
        .populate({ path: 'property', select: 'name locality', populate: { path: 'locality', select: 'name' } })
        .populate('visitPayment', 'code finalAmount status utr method')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((v) => ({
        VisitID: v.code,
        CustomerName: v.customer?.name || v.user?.name || '',
        Mobile: v.customer?.mobile || v.user?.mobile || '',
        Profession: v.customer?.profession || '',
        PeopleCount: v.customer?.peopleCount || 1,
        PropertyName: v.property?.name || '',
        Locality: v.property?.locality?.name || '',
        VisitDate: v.date,
        VisitSlot: v.slotLabel,
        Amount: v.visitPayment?.finalAmount ?? 0,
        UTR: v.visitPayment?.utr || v.visitPayment?.method || '',
        PaymentStatus: v.visitPayment?.status || '',
        VisitStatus: v.status,
        CreatedAt: fmtDate(v.createdAt),
        UpdatedAt: fmtDate(v.updatedAt)
      }));
    }
    case 'bookings': {
      const rows = await RoomBooking.find(dateFilter)
        .populate('user', 'name mobile email')
        .populate({ path: 'property', select: 'name locality', populate: { path: 'locality', select: 'name' } })
        .populate('roomPayment', 'code utr status')
        .sort({ createdAt: -1 })
        .lean();
      return rows.map((b) => ({
        BookingID: b.code,
        CustomerName: b.user?.name || '',
        Mobile: b.user?.mobile || '',
        PropertyName: b.property?.name || '',
        Locality: b.property?.locality?.name || '',
        CheckInDate: b.checkIn,
        CheckOutDate: b.checkOut,
        Days: b.days,
        DailyPrice: b.pricePerDay,
        TotalAmount: b.totalAmount,
        UTR: b.roomPayment?.utr || '',
        PaymentStatus: b.roomPayment?.status || 'UNPAID',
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
    default:
      throw badRequest(`Unsupported report category: ${type}`, 'INVALID_REPORT_TYPE');
  }
};

const fetchCompleteBackup = async (dateFilter) => {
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
    User.find(dateFilter).select('-passwordHash').lean(),
    Locality.find().lean(),
    PropertyType.find().lean(),
    SuitableFor.find().lean(),
    Amenity.find().lean(),
    OwnerProfession.find().lean(),
    Property.find(dateFilter).select('+owner.name +owner.mobile +owner.profession').lean(),
    VisitPackage.find().lean(),
    Visit.find(dateFilter).lean(),
    VisitPayment.find(dateFilter).lean(),
    RoomBooking.find(dateFilter).lean(),
    RoomPayment.find(dateFilter).lean(),
    Refund.find(dateFilter).lean(),
    Review.find(dateFilter).lean(),
    Notification.find(dateFilter).lean(),
    AuditLog.find(dateFilter).lean(),
    ApplicationSetting.find().lean()
  ]);

  return {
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

const escapeCsvValue = (val) => {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const rowsToCsv = (rows) => {
  if (!rows.length) {
    return '\uFEFFNo records found\r\n';
  }
  const headers = Object.keys(rows[0]);
  const lines = [headers.map(escapeCsvValue).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvValue(row[h])).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
};

const addWorksheetFromRows = (workbook, sheetName, rows) => {
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));
  if (!rows.length) {
    sheet.addRow(['No records found']);
    return;
  }
  const headers = Object.keys(rows[0]);
  sheet.columns = headers.map((h) => ({
    header: h,
    key: h,
    width: Math.max(14, Math.min(36, h.length + 6))
  }));
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  rows.forEach((r) => sheet.addRow(r));
};

export const generateReportExport = async ({ type, format, range = 'all', from, to }) => {
  const { filter, label } = resolveDateRange({ range, from, to });
  const baseName = type === 'complete' ? `complete_backup_${label}` : `${type}_${label}`;

  if (format === 'json') {
    const payload =
      type === 'complete'
        ? await fetchCompleteBackup(filter)
        : {
            exportedAt: new Date().toISOString(),
            category: type,
            records: await fetchCategoryDataset(type, filter)
          };
    return {
      filename: `${baseName}.json`,
      contentType: 'application/json; charset=utf-8',
      body: Buffer.from(JSON.stringify(payload, null, 2), 'utf8')
    };
  }

  if (format === 'csv') {
    if (type === 'complete') {
      throw badRequest(
        'CSV format supports individual categories; use XLSX or JSON for complete backup.',
        'USE_XLSX_OR_JSON'
      );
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
        'notifications'
      ];
      for (const cat of categories) {
        const rows = await fetchCategoryDataset(cat, filter);
        addWorksheetFromRows(workbook, cat, rows);
      }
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

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TXT_TEMPLATE_PATH = path.resolve(__dirname, '../templates/bookingConfirmation.txt');

const buildContext = (booking) => {
  const confirmationDate = booking.confirmedAt
    ? new Date(booking.confirmedAt).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  return {
    BOOKING_CODE: booking.code,
    BOOKING_STATUS: booking.status,
    PAYMENT_STATUS: booking.roomPayment?.status || 'SUCCESS',
    CONFIRMATION_DATE: confirmationDate,
    CUSTOMER_NAME: booking.customer?.name || booking.user?.name || 'Customer',
    CUSTOMER_MOBILE: booking.customer?.mobile || booking.user?.mobile || '',
    CUSTOMER_EMAIL: booking.customer?.email || booking.user?.email || '',
    PROPERTY_NAME: booking.property?.name || '',
    LOCALITY: booking.property?.locality?.name || 'Ranchi',
    CHECK_IN: booking.checkIn,
    CHECK_IN_TIME: booking.checkInTime,
    CHECK_OUT: booking.checkOut,
    CHECK_OUT_TIME: booking.checkOutTime,
    DAYS: String(booking.days),
    PRICE_PER_DAY: Number(booking.pricePerDay).toLocaleString('en-IN'),
    TOTAL_AMOUNT: Number(booking.totalAmount).toLocaleString('en-IN'),
    UTR: booking.roomPayment?.utr || 'N/A'
  };
};

export const generateBookingConfirmationTxt = async (booking) => {
  let content = await fs.readFile(TXT_TEMPLATE_PATH, 'utf8');
  const ctx = buildContext(booking);
  for (const [key, value] of Object.entries(ctx)) {
    content = content.replaceAll(`{{${key}}}`, String(value));
  }
  return content;
};

export const generateBookingConfirmationPdf = (booking) =>
  new Promise((resolve, reject) => {
    const ctx = buildContext(booking);
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];

    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fillColor('#1e3a8a').fontSize(22).text('Ranchi Rental Service', { align: 'center' });
    doc
      .fillColor('#475569')
      .fontSize(11)
      .text('ROOM BOOKING CONFIRMATION CERTIFICATE', { align: 'center' });
    doc.moveDown(1.2);

    doc
      .strokeColor('#cbd5e1')
      .lineWidth(1)
      .moveTo(50, doc.y)
      .lineTo(545, doc.y)
      .stroke();
    doc.moveDown(1);

    const rows = [
      ['Booking ID', ctx.BOOKING_CODE],
      ['Booking Status', ctx.BOOKING_STATUS],
      ['Payment Status', ctx.PAYMENT_STATUS],
      ['Confirmation Date', ctx.CONFIRMATION_DATE],
      ['Customer Name', ctx.CUSTOMER_NAME],
      ['Customer Mobile', ctx.CUSTOMER_MOBILE],
      ['Property Name', ctx.PROPERTY_NAME],
      ['Locality', ctx.LOCALITY],
      ['Check-in Date & Time', `${ctx.CHECK_IN} (${ctx.CHECK_IN_TIME})`],
      ['Check-out Date & Time', `${ctx.CHECK_OUT} (${ctx.CHECK_OUT_TIME})`],
      ['Number of Days', `${ctx.DAYS} day(s)`],
      ['Daily Price', `INR ${ctx.PRICE_PER_DAY}`],
      ['Total Amount', `INR ${ctx.TOTAL_AMOUNT}`],
      ['Verified UTR', ctx.UTR]
    ];

    doc.fontSize(11);
    for (const [label, value] of rows) {
      const y = doc.y;
      doc.fillColor('#475569').font('Helvetica-Bold').text(label, 55, y, { width: 180 });
      doc.fillColor('#0f172a').font('Helvetica').text(String(value), 245, y, { width: 295 });
      doc.moveDown(0.65);
    }

    doc.moveDown(1.2);
    doc
      .strokeColor('#cbd5e1')
      .lineWidth(1)
      .moveTo(50, doc.y)
      .lineTo(545, doc.y)
      .stroke();
    doc.moveDown(0.8);

    doc
      .fillColor('#64748b')
      .fontSize(9.5)
      .text(
        "Thank you for choosing Ranchi Rental Service. More Than Just a Room, It's Where Memories Begin.",
        { align: 'center' }
      );

    doc.end();
  });

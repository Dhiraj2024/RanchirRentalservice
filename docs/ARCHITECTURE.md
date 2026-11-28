# Ranchi Rental Service - Architecture

Status: **Implemented across Phases 1–6.**

---

## 1. System Architecture

```
 Browser (React + Vite, Vercel)
   |  HTTPS REST (TanStack Query)        |  WebSocket (Socket.IO, JWT auth)
   v                                      v
 Express API (Render) ---------------- Socket.IO server
   |        |          |          |
   |        |          |          +--> Brevo (OTP emails)
   |        |          +-------------> Cloudinary (property images)
   |        +------------------------> node-cron jobs (hold expiry, pending cleanup)
   v
 MongoDB Atlas (Mongoose)
```

**Layers (server):** `routes -> middleware (auth, role, validate, rateLimit) -> controllers -> services -> models`.
Controllers stay thin. All business rules (pricing, conflict checks, UTR rules) live in services.

**Principles**
- Backend is the source of truth for price, role, user ID, payment status and approval.
- History is never deleted. Status fields and audit logs carry the story.
- Anything that must be safe under concurrency uses a unique index or an atomic conditional update.

---

## 2. Folder Structure

See `README.md` and `create-structure.ps1`. Summary:

```
client/src: components, pages, layouts, routes, hooks, services, queries, context, validations, utils, features/{auth,properties,visits,bookings,payments,reviews,dashboard,reports}
server/src: config, controllers, models, routes, middleware, services, validations, utils, sockets, scripts, jobs, templates
```

---

## 3. Database Schema and Relationships

All collections have `createdAt` and `updatedAt`. IDs are Mongo ObjectIds; human-readable IDs (`VIS-000123`, `BKG-000123`) are stored in `code`.

### Users
`name, email (unique, lowercase), mobile, passwordHash, role (user|admin), status (active|blocked), emailVerified, lastLoginAt, failedLoginCount, lockUntil`
Indexes: `email` unique, `role`.

### Master data (Localities, PropertyTypes, Amenities, SuitableFor, OwnerProfessions)
`name (unique), isActive, sortOrder`
Owner professions can live in `ApplicationSettings` or a small collection of the same shape.

### Properties
`name, locality -> Locality, propertyType -> PropertyType, suitableFor[] -> SuitableFor, amenities[] -> Amenity, images[{url, publicId, order}], description, rating (admin value), pricePerDay, checkInTime, checkOutTime, availabilityStatus (VISIT|AVAILABLE|BOOKED|UPCOMING|UNAVAILABLE), isFeatured, blockedRanges[{from,to,reason}], confirmedRanges[{from,to,bookingId}], owner{name, mobile, profession}`
- `owner` is excluded from every public query (`select: false` plus explicit projection in public services).
- `confirmedRanges` is the atomic guard for booking overlap (see section 7).
Indexes: `locality`, `propertyType`, `availabilityStatus`, `isFeatured`, `pricePerDay`, text index on `name`.

### VisitPackages
`visitCount, price, onlineDiscountPercent (or flat), isActive, repeatVisitPolicy{windowDays: 7, rule, extraCharge}`
Global repeat-visit settings may also sit in `ApplicationSettings`.

### Visits (one document per property visit slot)
`code, user, property, visitPayment -> VisitPayment, package -> VisitPackage, date (YYYY-MM-DD), slot (1..9), status, heldUntil, customer{name, mobile, profession, peopleCount, finalBookingAround}, approvedBy, approvedAt`
`status`: `HELD | PENDING | APPROVED | REJECTED | COMPLETED | EXPIRED | CANCELLED`
Indexes:
- **Unique partial index** `{property, date, slot}` where `status in [HELD, PENDING, APPROVED, COMPLETED]`. Expired, rejected and cancelled visits release the slot but stay in history.
- `{user, createdAt}`, `{status, heldUntil}`.

### VisitPayments (purchase of a visit package)
`user, package -> VisitPackage, visitCount, visitsUsed, totalAmount, discount, finalAmount, method (ONLINE_UPI|CASH), utr, status, submittedAt, verifiedBy, verifiedAt, rejectionReason, usageHistory[{visit, usedAt}]`
`visitsUsed <= visitCount` is enforced with a conditional `$inc` (`visitsUsed < visitCount`).

### RoomBookings
`code, user, property, checkIn (date), checkOut (date), days, pricePerDay (snapshot), totalAmount, checkInTime (snapshot), checkOutTime (snapshot), status, roomPayment -> RoomPayment, confirmedAt, cancellation{requestedAt, reason, decision, decidedBy}, expiresAt`
`status`: `PENDING | BOOKED | REJECTED | CANCEL_REQUESTED | CANCELLED | EXPIRED`
Indexes: `{property, checkIn, checkOut}`, `{user, createdAt}`, `{status}`.

### RoomPayments
`user, property, booking, propertyName (snapshot), checkIn, checkOut, pricePerDay, days, totalAmount, utr, status, submittedAt, verifiedBy, verifiedAt, rejectionReason, conflict{detected, conflictingBooking}`
`status`: `PENDING | SUCCESS | REJECTED | REFUND_REQUIRED | REFUND_PENDING | REFUNDED`

### UTR uniqueness across both payment collections
Each payment collection has a unique partial index on `utr` for active statuses. Because MongoDB cannot enforce uniqueness across two collections, a tiny internal `UtrRegistry` collection (`utr` unique, `paymentType`, `paymentId`) is written first on submission and deleted when a payment is rejected. A duplicate insert error means the UTR is in use. Rejected UTRs remain visible in the payment history and audit log.

### Refunds
`type (VISIT|ROOM), payment, booking, user, amount, reason (PROPERTY_ALREADY_BOOKED|CANCELLATION|OTHER), status (REQUIRED|PENDING|REFUNDED), initiatedBy, initiatedAt, refundReference, completedBy, completedAt, notes`

### Reviews
`user, property, booking|visit (exactly one), rating (1-5), comment, status (PENDING|APPROVED|REJECTED), isFeatured, moderatedBy`
Unique index on `{user, booking}` and `{user, visit}` (partial) gives one review per record. Only eligible when the booking/visit is completed.

### Notifications
`recipient (user or "admin" role target), type, title, message, data{refType, refId}, isRead, readAt`
Index: `{recipient, isRead, createdAt}`.

### OTPs
`email, purpose, otpHash, attempts, maxAttempts (5), expiresAt (5 min), lastSentAt, consumed`
A TTL index on a **separate** `purgeAt` field is acceptable here because OTPs are disposable, not business history.

### AuditLogs
`actor, actorRole, action, entityType, entityId, before, after, ip, userAgent, note`
Append-only. No update or delete endpoints exist.

### ApplicationSettings
Single document: `contact{phone, email, whatsapp}, social{instagram, facebook, youtube, others[]}, about, upi{id, name} (read from env, exposed via public payment API), visitPolicy, cancellationPolicy, bookingHoldMinutes, ownerProfessions[]`

### Relationship summary
```
User 1--* Visit, VisitPayment, RoomBooking, RoomPayment, Review, Notification
Property 1--* Visit, RoomBooking, Review
VisitPackage 1--* VisitPayment
VisitPayment 1--* Visit (visits consumed from the package)
RoomBooking 1--1 RoomPayment
RoomPayment / VisitPayment 1--* Refund
```

---

## 4. Authentication and Authorization Flow

1. **Register:** Zod validation, bcryptjs hash, role forced to `user` on the server. Reserved admin emails are rejected.
2. **Login:** rate limited, failed-attempt counter and temporary lockout, returns JWT (60d) in an `httpOnly`, `secure`, `sameSite` cookie. A Bearer header is also accepted for Socket.IO and tools.
3. **Middleware:** `auth` verifies JWT and loads the user (blocked users are rejected). `role('admin')` guards admin routes. The user ID always comes from the JWT.
4. **Admin bootstrap:** CLI `npm run seed:admin`, refuses if an admin exists, prompts for credentials, never reads them from code.
5. **Forgot password:** request OTP (generic response, no email enumeration) -> 6-digit OTP via `crypto.randomInt`, stored hashed, 5-min expiry, 60s resend cooldown, 5 attempts -> verify OTP -> short-lived reset token -> reset password -> OTP consumed.
6. **Admin email change:** requires current password plus OTP sent to the new email.

---

## 5. Visit Booking Flow

1. Customer (logged in) picks property, date (today or later) and slot.
2. `POST /visits/hold`: server validates the date, buys or selects a visit package, and creates a Visit with `status=HELD, heldUntil=now+15min`. The unique partial index rejects a concurrent duplicate atomically.
3. Customer sees the repeat-visit policy and final price, pays via UPI, submits UTR before `heldUntil`.
4. On UTR submit: Visit becomes `PENDING`, `heldUntil` is cleared, admin is notified.
5. Admin verifies and approves -> `APPROVED` (slot stays reserved). Reject -> `REJECTED` (slot released, UTR released).
6. **Expiry job** (`node-cron`, every minute): `updateMany({status:'HELD', heldUntil:{$lt: now}}, {status:'EXPIRED'})`. Records are kept, only the status changes, so the slot becomes free again.
7. Slot availability endpoint returns booked and held slots so the UI can mark them unavailable.
8. Package usage: each approved visit increments `visitsUsed` with a conditional update so a customer can never exceed the purchased count.
9. Cash: admin records a cash payment manually (`method=CASH`, no online discount, flagged separately from UPI).

---

## 6. Room Booking Flow

1. Customer selects property and dates. `GET /properties/:id/availability` returns blocked and confirmed ranges.
2. `POST /bookings`: server validates dates (check-out not before check-in, not in the past, not in a blocked range), **recomputes** `days` and `totalAmount` from the current property price, saves `PENDING` with snapshots of price and timings.
3. Payment page shows daily price, days, check-in/out time, total, QR and UPI link.
4. Customer submits a 12-digit UTR -> `RoomPayment` `PENDING`, admin notified.
5. Admin approves (see section 7) or rejects an incorrect UTR.
6. On `BOOKED`: PDF and TXT confirmation become available. Never generated for pending or rejected bookings.
7. Unpaid `PENDING` bookings can be marked `EXPIRED` by a cleanup job after a configurable window.

**Date semantics (decision needed):** days are counted **inclusively** (check-in 10 Dec, check-out 10 Dec = 1 day; 10 to 12 Dec = 3 days) because timings such as 6 AM to 6 PM suggest day-use. Alternative is night-based counting (checkOut minus checkIn). Please confirm.

---

## 7. UPI Payment Verification Flow and Booking Conflict / Refund Flow

### UPI
- Public payment API returns only `upiId`, `upiName`, amount. The UPI link is `upi://pay?pa=<id>&pn=<name>&am=<amount>&cu=INR&tn=<booking code>`; the QR encodes the same link.
- No gateway, no webhook, no auto-approval. Admin checks UTR, amount, receiver and transaction details in the bank/UPI app, then acts.
- UTR rules: exactly 12 digits (Zod, both sides), unique among active payments (`UtrRegistry`), released on rejection, kept in audit history. Admin can resolve a duplicate manually; the override is audit-logged with a reason.

### Atomic approval (no multi-document transaction required)
Single-document atomic guard on the Property:

```js
const guarded = await Property.findOneAndUpdate(
  {
    _id: propertyId,
    confirmedRanges: { $not: { $elemMatch: { from: { $lte: checkOut }, to: { $gte: checkIn } } } }
  },
  { $push: { confirmedRanges: { from: checkIn, to: checkOut, bookingId } } },
  { new: true }
);
```
- If `guarded` exists: no overlap. Then set Booking `BOOKED`, Payment `SUCCESS`, notify customer, audit log. If a later step fails, compensate by `$pull`-ing the range.
- If `null`: conflict. Payment becomes `REFUND_REQUIRED` (`conflict.detected=true`), a Refund record is created with `reason=PROPERTY_ALREADY_BOOKED`, booking cannot be `BOOKED`.
- Two simultaneous approvals: MongoDB serializes writes to the one Property document, so only one succeeds.
- Transactions are optional. Production is Atlas (replica set), but the design does not depend on them, so it also works on standalone local MongoDB.

### Refund handling
`REFUND_REQUIRED -> REFUND_PENDING` (admin marks initiated, records reference) `-> REFUNDED` (admin confirms after real verification). The system never claims a refund happened by itself. The original payment stays recorded.

### Cancellation
Customer requests -> booking `CANCEL_REQUESTED`, admin notified. Admin checks policy and decides. If approved: booking `CANCELLED`, the range is `$pull`-ed from `confirmedRanges`, refund flow starts if eligible. History is preserved.

---

## 8. Socket.IO Event Design

- Auth: JWT sent on handshake, verified server-side. Rooms: `user:<id>` and `admins`.
- Every important event is **saved to Notifications first**, then emitted. On login or reconnect the client fetches unread notifications, so nothing depends on a live socket.
- Admin pending popups persist until the related item has an action.

| Direction | Events |
|---|---|
| To `admins` | `user:registered`, `visit:requested`, `booking:requested`, `utr:submitted`, `cancellation:requested`, `refund:requested`, `review:submitted` |
| To `user:<id>` | `visit:approved`, `visit:rejected`, `payment:approved`, `payment:rejected`, `booking:confirmed`, `booking:rejected`, `refund:required`, `refund:processed`, `cancellation:updated` |

---

## 9. Backup and Reporting Design

- Admin "Backup & Reports" page: choose category, date preset (today, yesterday, 7d, 30d, current month, custom, all) and format.
- Categories: customers, properties, visits, bookings, visit payments, room payments, refunds, reviews, notifications, complete backup.
- Formats: CSV (UTF-8 with BOM so Excel opens it correctly), XLSX (`exceljs`), JSON (complete backup with relationships).
- Filenames: `visits_2026-11-27.csv`, `bookings_2026-11-01_to_2026-11-30.xlsx`, `complete_backup_2026-11-27.json`.
- Large exports are streamed in batches (cursor), admin-only, audit-logged, rate limited.
- Excluded from exports: password hashes, OTP hashes.
- Automatic backups: use Atlas scheduled snapshots where the cluster tier allows; manual exports are an additional safeguard.

---

## 10. Six-Phase Implementation Plan

| Phase | Scope | Exit criteria |
|---|---|---|
| 1 | Setup, structure, models, error handling, Zod, DB connection, admin seed, README | Server boots, models and indexes created, seed works |
| 2 | Register, login, logout, JWT, roles, Brevo OTP, forgot/reset password, profile | Test cases 1-4 pass |
| 3 | Homepage, localities, property cards, filters, details, Cloudinary, admin property CRUD, master data | Public APIs hide owner data, admin CRUD works |
| 4 | Visit booking, slots, 15-minute hold, packages, UPI QR, UTR, admin visit and payment verification, repeat policy | Test cases 5, 6, 8-10 pass |
| 5 | Room pricing, availability, overlap protection, booking, UTR, approval/refund, PDF/TXT | Test cases 7, 11, 12, 18 pass |
| 6 | Full admin dashboard, customer mgmt, status mgmt, reviews, notifications, user dashboard, cancellations, reports, testing, deployment | All 20 tests pass, deployed |

Each phase is built, tested and approved before the next begins.

---

## 11. Open Decisions to Confirm

1. Day counting: inclusive days or night-based (section 6).
2. Visit price shape: single discount percentage per package or a flat online discount amount.
3. Repeat-visit-within-7-days policy: what should it do (extra charge, block, or free)? It is stored as an admin-configurable rule.
4. Unpaid room booking expiry window (suggested: 30 minutes after creation).
5. Token delivery: httpOnly cookie (recommended) versus localStorage Bearer token.

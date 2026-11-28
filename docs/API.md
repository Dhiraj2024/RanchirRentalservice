# Ranchi Rental Service - API Reference (Proposed)

Base URL: `/api`
Auth: JWT (httpOnly cookie, or `Authorization: Bearer <token>`).
Access levels: **Public**, **User** (logged in), **Admin**.

All list endpoints support `?page=1&limit=20` and return:

```json
{ "success": true, "data": [], "meta": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 } }
```

Errors:

```json
{ "success": false, "message": "Human readable message", "code": "ERROR_CODE", "errors": [{ "field": "utr", "message": "UTR must be 12 digits" }] }
```

Common status codes: `400` validation, `401` not logged in, `403` forbidden/blocked, `404` not found, `409` conflict (slot taken, UTR in use, property already booked), `429` rate limited.

---

## 1. Auth

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | Public | name, email, mobile, password, confirmPassword. Role always `user` |
| POST | `/auth/login` | Public | email, password. Same endpoint for user and admin |
| POST | `/auth/logout` | User | Clears cookie |
| GET | `/auth/me` | User | Current user and role |
| POST | `/auth/forgot-password` | Public | Sends OTP (generic response) |
| POST | `/auth/resend-otp` | Public | Respects cooldown |
| POST | `/auth/verify-otp` | Public | Returns short-lived reset token |
| POST | `/auth/reset-password` | Public | resetToken, newPassword |

## 2. Profile

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/users/me` | User | Profile |
| PUT | `/users/me` | User | Update name, mobile |
| PUT | `/users/me/password` | User | Current + new password |
| POST | `/admin/email-change/request` | Admin | OTP to new email |
| POST | `/admin/email-change/confirm` | Admin | Confirm with OTP |

## 3. Public Catalogue

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/localities` | Public | Active localities |
| GET | `/master/property-types` | Public | Active types |
| GET | `/master/suitable-for` | Public | Active options |
| GET | `/master/amenities` | Public | Active amenities |
| GET | `/properties` | Public | Filters: `locality, type, suitableFor, amenities, minPrice, maxPrice, q, sort, featured, page, limit`. No owner data |
| GET | `/properties/:id` | Public | Details (public fields only) |
| GET | `/properties/:id/availability` | Public | Blocked and confirmed ranges for the calendar |
| GET | `/properties/:id/reviews` | Public | Approved reviews |
| GET | `/reviews/featured` | Public | Featured reviews for homepage |
| GET | `/settings/public` | Public | Contact, social links, about |
| GET | `/payments/upi-details` | Public | upiId, upiName only |

## 4. Visits (Customer)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| GET | `/visit-packages` | Public | Active packages with discounts and policy text |
| GET | `/visits/slots?propertyId=&date=` | User | 9 slots with `available / held / booked` |
| POST | `/visits/hold` | User | propertyId, date, slot, packageId, customer details. Creates 15-minute hold. `409` if slot taken |
| POST | `/visits/:id/payment` | User | utr (12 digits). Moves HELD to PENDING. `409` if UTR in use, `410` if hold expired |
| GET | `/visits/my` | User | Own visits only |
| GET | `/visits/:id` | User | Own visit detail |
| POST | `/visits/:id/cancel` | User | Cancel request (history kept) |

## 5. Room Bookings (Customer)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/bookings/quote` | User | propertyId, checkIn, checkOut. Returns server-calculated days and total |
| POST | `/bookings` | User | Creates PENDING booking (price recalculated on server) |
| POST | `/bookings/:id/payment` | User | utr (12 digits) |
| GET | `/bookings/my` | User | Own bookings only |
| GET | `/bookings/:id` | User | Own booking detail |
| POST | `/bookings/:id/cancel` | User | Cancellation request with reason |
| POST | `/bookings/:id/refund-request` | User | Refund request |
| GET | `/bookings/:id/confirmation.pdf` | User | Only when status is BOOKED |
| GET | `/bookings/:id/confirmation.txt` | User | Only when status is BOOKED |

## 6. Reviews and Notifications (Customer)

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| POST | `/reviews` | User | bookingId or visitId, rating, comment. One per record, must be eligible |
| GET | `/reviews/my` | User | Own reviews and approval status |
| GET | `/notifications` | User | Own notifications, `?unread=true` |
| PATCH | `/notifications/:id/read` | User | Mark read |
| PATCH | `/notifications/read-all` | User | Mark all read |

---

## 7. Admin - Dashboard

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/dashboard/stats` | Customers, properties, visits, bookings, pending/successful payments, refunds, available/booked properties, today's visits |

## 8. Admin - Properties

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/properties` | Paginated, filters (locality, status, featured), includes owner details |
| GET | `/admin/properties/:id` | Full detail with owner |
| POST | `/admin/properties` | Create (multipart or image URLs from upload endpoint) |
| PUT | `/admin/properties/:id` | Update fields, price, timings |
| DELETE | `/admin/properties/:id` | Blocked if active bookings exist (or soft-delete) |
| PATCH | `/admin/properties/:id/status` | VISIT / AVAILABLE / BOOKED / UPCOMING / UNAVAILABLE |
| PATCH | `/admin/properties/:id/featured` | Toggle featured |
| PUT | `/admin/properties/:id/blocked-dates` | Set blocked / unavailable periods |
| POST | `/admin/uploads/images` | Cloudinary upload (type and size validated) |
| DELETE | `/admin/uploads/images/:publicId` | Remove image |
| PUT | `/admin/properties/:id/images/order` | Reorder images |
| POST | `/admin/properties/share-links` | Public-only data for selected properties |

## 9. Admin - Master Data

For each of `localities`, `property-types`, `suitable-for`, `amenities`, `owner-professions`:

| Method | Endpoint |
|---|---|
| GET | `/admin/master/:type` |
| POST | `/admin/master/:type` |
| PUT | `/admin/master/:type/:id` |
| DELETE | `/admin/master/:type/:id` (blocked if in use, or deactivate) |

## 10. Admin - Visit Packages and Settings

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/visit-packages` | All packages |
| POST | `/admin/visit-packages` | Add count, price, discount |
| PUT | `/admin/visit-packages/:id` | Edit |
| PATCH | `/admin/visit-packages/:id/active` | Activate / deactivate |
| DELETE | `/admin/visit-packages/:id` | Delete (history keeps snapshots) |
| GET / PUT | `/admin/settings` | Contact, social links, repeat-visit policy, cancellation policy, hold minutes |

## 11. Admin - Visits

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/visits` | Filters: status, date, property, payment status |
| GET | `/admin/visits/:id` | Details with customer info |
| PATCH | `/admin/visits/:id/approve` | Approve |
| PATCH | `/admin/visits/:id/reject` | Reject with reason, releases slot |
| PATCH | `/admin/visits/:id/complete` | Mark completed |
| POST | `/admin/visits/cash` | Record manual cash visit payment (no online discount) |

## 12. Admin - Room Bookings

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/bookings` | Filters: status, property, locality, dates |
| GET | `/admin/bookings/:id` | Details |
| PATCH | `/admin/bookings/:id/cancellation` | Decide cancellation request (approve / deny) |

## 13. Admin - Payment Verification

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/payments/visit` | Visit payments tab |
| GET | `/admin/payments/room` | Room payments tab |
| PATCH | `/admin/payments/visit/:id/approve` | Verify and approve |
| PATCH | `/admin/payments/room/:id/approve` | Atomic availability check. Returns `409 PROPERTY_ALREADY_BOOKED` and sets `REFUND_REQUIRED` on conflict |
| PATCH | `/admin/payments/:type/:id/reject` | Incorrect UTR. Releases UTR, keeps history |
| PATCH | `/admin/payments/:type/:id/resolve-duplicate-utr` | Manual override with mandatory reason (audit logged) |

## 14. Admin - Refunds

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/refunds` | List with status filter |
| PATCH | `/admin/refunds/:id/initiate` | REQUIRED to PENDING, record reference |
| PATCH | `/admin/refunds/:id/complete` | PENDING to REFUNDED after real verification |

## 15. Admin - Customers

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/customers` | List with visit and booking counts |
| GET | `/admin/customers/:id/history` | Full history |
| PATCH | `/admin/customers/:id/block` | Block |
| PATCH | `/admin/customers/:id/unblock` | Unblock |
| DELETE | `/admin/customers/:id` | Delete account (history retained or anonymised) |

## 16. Admin - Reviews

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/reviews` | Filters: rating, status |
| PATCH | `/admin/reviews/:id/approve` | Approve |
| PATCH | `/admin/reviews/:id/reject` | Reject |
| PATCH | `/admin/reviews/:id/feature` | Toggle homepage feature |
| DELETE | `/admin/reviews/:id` | Delete inappropriate review |

## 17. Admin - Notifications and Audit

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/notifications` | Admin notifications, pending first |
| PATCH | `/admin/notifications/:id/handled` | Dismiss persistent popup |
| GET | `/admin/audit-logs` | Filters: actor, action, entity, date |

## 18. Admin - Reports and Backup

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/admin/reports/export` | Query: `type=customers\|properties\|visits\|bookings\|visit-payments\|room-payments\|refunds\|reviews\|notifications\|complete`, `format=csv\|xlsx\|json`, `range=today\|yesterday\|last7\|last30\|month\|custom\|all`, `from`, `to` |

Response is a file download with a meaningful filename. Admin only, audit-logged.

---

## 19. Socket.IO

Connect with the JWT. See `ARCHITECTURE.md`, section 8, for the event list. REST endpoints `GET /notifications` and `GET /admin/notifications` are the source of truth after reconnect.

---

## 20. Request Validation Rules (Zod, shared rules)

| Field | Rule |
|---|---|
| email | valid, lowercase |
| mobile | 10 digits (India), optional +91 |
| password | min 8 chars, upper, lower, number |
| utr | `/^\d{12}$/` |
| date | `YYYY-MM-DD`, visit date >= today |
| slot | integer 1 to 9 |
| rating | integer 1 to 5 |
| peopleCount | integer >= 1 |

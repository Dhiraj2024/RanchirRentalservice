Ranchi Rental Service

A property rental and room booking platform for Ranchi, built with the MERN stack. Customers can browse properties, book paid property visits and book rooms by the day. Admins manage everything from a single dashboard, including manual UPI/UTR payment verification, refunds, reviews, reports and backups.

Status: Under development, built phase by phase (see Roadmap).

Table of Contents
Features
Tech Stack
Project Structure
Prerequisites
Getting Started
Environment Variables
Admin Bootstrap
Core Business Rules
API Overview
Real-Time Events
Security
Testing Checklist
Deployment
Roadmap
Features

Customer

Register, login, forgot password (Brevo email OTP), profile
Browse properties by locality with search, filters and sorting
Book property visits (1-hour slots, 15-minute hold)
Book rooms by date range (daily pricing, per-property check-in/out times)
Direct UPI payment (QR + deep link) with mandatory 12-digit UTR
My Visits, My Bookings, My Reviews, cancellation and refund requests
Downloadable booking confirmation (PDF and TXT)
Real-time and persistent notifications

Admin

Property CRUD with Cloudinary multi-image upload
Dynamic management of localities, property types, suitable-for, amenities and owner professions
Visit package pricing, online discount and repeat-visit policy
Manual payment verification (visit and room payments kept separate)
Booking conflict detection with a Refund Required workflow
Customer management, review moderation, owner contact and share tools
Backup & Reports: CSV, XLSX and JSON exports with date filters
Audit log for all sensitive actions
Tech Stack
Layer	Technology
Frontend	React + Vite, Tailwind CSS, React Router DOM, TanStack Query, Zod, Socket.IO Client, Lucide React
Backend	Node.js, Express.js, Mongoose, JWT, bcryptjs, Zod, Socket.IO
Database	MongoDB Atlas
Media	Cloudinary
Email	Brevo Transactional Email API
Hosting	Vercel (client), Render (server)
Project Structure
ranchi-rental-service/
├── client/
│   ├── public/
│   └── src/
│       ├── assets/
│       ├── components/        # common, layout, ui
│       ├── pages/
│       ├── layouts/
│       ├── routes/
│       ├── hooks/
│       ├── services/          # api.js, socket.js
│       ├── queries/           # TanStack Query hooks
│       ├── context/
│       ├── validations/       # Zod schemas
│       ├── utils/
│       └── features/
│           ├── auth/
│           ├── properties/
│           ├── visits/
│           ├── bookings/
│           ├── payments/
│           ├── reviews/
│           ├── dashboard/     # admin + user
│           └── reports/
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── models/
│   │   ├── routes/
│   │   ├── middleware/
│   │   ├── services/
│   │   ├── validations/
│   │   ├── utils/
│   │   ├── sockets/
│   │   ├── scripts/           # seedAdmin.js, seedMasterData.js
│   │   ├── jobs/              # visit-hold and booking expiry
│   │   ├── templates/
│   │   ├── app.js
│   │   └── server.js
│   └── tests/
├── docs/
├── .gitignore
└── README.md

On Windows, run create-structure.ps1 to generate this tree automatically.

Prerequisites
Node.js 18+ and npm
A MongoDB Atlas cluster (or local MongoDB for development)
Cloudinary account
Brevo account with a verified sender email
A UPI ID for receiving payments
Getting Started
bash
# 1. Clone and enter the project
git clone <your-repo-url> ranchi-rental-service
cd ranchi-rental-service

# 2. Server
cd server
npm install
cp .env.example .env        # Windows: copy .env.example .env
# fill in the values in .env
npm run seed:master         # default localities, types, amenities, packages
npm run seed:admin          # one-time admin bootstrap
npm run dev                 # http://localhost:5000

# 3. Client (new terminal)
cd client
npm install
cp .env.example .env
npm run dev                 # http://localhost:5173
Suggested npm scripts

server/package.json

json
{
  "scripts": {
    "dev": "nodemon src/server.js",
    "start": "node src/server.js",
    "seed:master": "node src/scripts/seedMasterData.js",
    "seed:admin": "node src/scripts/seedAdmin.js",
    "test": "jest"
  }
}

client/package.json

json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  }
}
Environment Variables
server/.env.example
env
PORT=5000
NODE_ENV=development

MONGO_URI=mongodb://localhost:27017/room
DB_NAME=ranchi_rental_service

JWT_SECRET=replace_with_secure_random_secret
JWT_EXPIRES_IN=60d

ADMIN_UPI_ID=yourname@upi
ADMIN_UPI_NAME=Ranchi Rental Service

WHATSAPP_NUMBER=919876543210
CONTACT_PHONE=+919876543210
CONTACT_EMAIL=contact@example.com

CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

BREVO_API_KEY=
EMAIL_FROM=no-reply@yourdomain.com
APP_NAME=Ranchi Rental Service

CLIENT_URL=http://localhost:5173
client/.env.example
env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000

Never commit .env files. Never put private keys (Cloudinary secret, Brevo key, JWT secret) in client code.

Admin Bootstrap

The admin account is never created through public registration and no credentials are hardcoded.

Make sure MONGO_URI and JWT_SECRET are set.
Run npm run seed:admin inside server/.
The script prompts for the admin name, email, mobile and password, hashes the password with bcryptjs and stores the admin in MongoDB with the admin role.
The script refuses to run if an admin already exists.
The admin email must be real and able to receive Brevo OTP emails.
The admin can change email later via a secure OTP-verified flow.
The registration API rejects reserved admin emails.
Core Business Rules
Visits
Login required. Today and future dates only (validated on the backend).
9 one-hour slots from 9 AM to 6 PM.
Same property + date + slot can be held by only one customer (unique index + atomic update).
15-minute hold: unpaid holds are released by a scheduled job. History is never deleted.
Visit packages, prices, online discount and the 7-day repeat-visit policy are all admin-configurable.
A customer cannot use more visits than the purchased package allows.
Cash payments are recorded manually by admin and get no online discount.
Room Bookings
Total = number of days x daily price (always recalculated on the backend).
Each property has its own check-in and check-out time.
Admin can set available and blocked dates.
Overlapping confirmed bookings are never allowed. The check runs atomically at approval time.
Payments (direct UPI, manual verification)
No payment gateway, no fake webhooks, no auto-approval.
Visit payments and room payments are stored in separate collections.
UTR: exactly 12 digits, required, validated on frontend and backend.
A pending UTR cannot be reused by another active payment.
Rejected UTRs are released for reuse but preserved in audit history.
Every manual override is written to the audit log.
Conflict and Refund Flow

If Customer A is already confirmed for a property and dates, and Customer B's payment arrives later:

The admin sees REFUND REQUIRED - PROPERTY ALREADY BOOKED instead of a plain reject.
The original payment stays recorded.
Admin contacts the customer, records the refund reference, and marks it completed only after real verification.
Both bookings can never be confirmed.

Statuses

Payment: PENDING, SUCCESS, REJECTED, REFUND_REQUIRED, REFUND_PENDING, REFUNDED
Booking: PENDING, BOOKED, REJECTED, CANCEL_REQUESTED, CANCELLED, EXPIRED
Privacy
Owner name, mobile and profession are visible to admin only, never on public APIs.
Users can only access records tied to their own JWT identity.
API Overview

Base URL: /api

Area	Examples
Auth	POST /auth/register, /auth/login, /auth/logout, /auth/forgot-password, /auth/verify-otp, /auth/reset-password
Users	GET /users/me, PUT /users/me, PUT /users/me/password
Public	GET /properties, GET /properties/:id, GET /localities, GET /master/*, GET /settings/public
Visits	GET /visits/slots, POST /visits/hold, POST /visits/:id/payment, GET /visits/my
Bookings	GET /properties/:id/availability, POST /bookings, POST /bookings/:id/payment, GET /bookings/my, POST /bookings/:id/cancel
Reviews	POST /reviews, GET /reviews/my
Notifications	GET /notifications, PATCH /notifications/:id/read
Admin	/admin/properties, /admin/visits, /admin/bookings, /admin/payments, /admin/refunds, /admin/customers, /admin/reviews, /admin/master/*, /admin/visit-packages, /admin/settings, /admin/audit-logs
Reports	GET /admin/reports/export?type=&format=&from=&to=

Full endpoint documentation will live in docs/API.md.

Real-Time Events

Authenticated Socket.IO connections. Important notifications are also saved to MongoDB so they survive reconnects.

To admin: user:registered, visit:requested, booking:requested, utr:submitted, cancellation:requested, refund:requested, review:submitted

To customer: visit:approved, visit:rejected, payment:approved, payment:rejected, booking:confirmed, booking:rejected, refund:required, refund:processed, cancellation:updated

Security
JWT authentication with role-based access control
bcryptjs password hashing; OTPs stored hashed (6 digits, 5-minute expiry, resend cooldown, max attempts)
Zod validation on both client and server
Rate limiting and login attempt limits
Input sanitization, CORS allow-list, secure token handling
File type and size validation for uploads
Audit logging for approvals, rejections, refunds and overrides
The backend never trusts frontend values for price, payment status, role, user ID or approval
Testing Checklist
[ ] User cannot access admin APIs
[ ] Public registration cannot create an admin
[ ] Admin forgot password works
[ ] OTP expires correctly
[ ] Two users cannot book the same confirmed visit slot
[ ] Unpaid visit slot expires after 15 minutes
[ ] Overlapping confirmed bookings are blocked
[ ] Incorrect UTR can be corrected after rejection
[ ] Rejected UTR is released
[ ] Duplicate active UTR is prevented
[ ] Customer cannot approve their own payment
[ ] Refund-required booking cannot become confirmed
[ ] Cancelled booking history is preserved
[ ] Users cannot view other users' history
[ ] Admin and customer notifications work
[ ] CSV/XLSX exports open correctly in Excel
[ ] PDF and TXT confirmations download correctly
[ ] UI works on mobile, tablet and desktop
[ ] MongoDB Atlas connection works
Deployment
Part	Platform
Client	Vercel
Server	Render
Database	MongoDB Atlas
Images	Cloudinary
Email	Brevo

Steps (summary)

MongoDB Atlas: create a cluster, a database user, and allow Render's IPs in Network Access. Copy the connection string into MONGO_URI.
Render (server): create a Web Service from server/. Build: npm install. Start: npm start. Add all server environment variables, and set CLIENT_URL to your Vercel domain.
Admin bootstrap: run npm run seed:admin once from the Render shell (or locally against the production URI).
Vercel (client): import the repo with root directory client/. Add VITE_API_URL and VITE_SOCKET_URL pointing at the Render URL. Deploy.
Domain: attach the custom domain in Vercel, then update CLIENT_URL and CORS on Render.
Brevo: verify the sender domain or email used in EMAIL_FROM.
Backups: enable Atlas scheduled backups where your cluster tier permits, and use the in-app Backup & Reports exports as an additional safeguard.

Detailed steps will be in docs/DEPLOYMENT.md.

Roadmap
[x] Phase 1 - Architecture and foundation (setup, models, error handling, admin bootstrap)
[x] Phase 2 - Authentication and security (JWT, roles, Brevo OTP, profile)
[x] Phase 3 - Homepage and property management (Cloudinary, master data, filters)
[x] Phase 4 - Visits and visit payments (slots, 15-minute hold, packages, UPI/UTR)
[x] Phase 5 - Room booking and payments (availability, overlap protection, refunds, PDF/TXT)
[x] Phase 6 - Admin dashboard, user dashboard and reports (notifications, reviews, exports, deployment)
License

Private project. All rights reserved.
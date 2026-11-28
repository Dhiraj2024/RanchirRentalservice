# Ranchi Rental Service — Production Deployment Guide

## Architecture Overview
- **Frontend:** Vercel (`client/`, Vite + React)
- **Backend API & Socket.IO:** Render (`server/`, Node.js + Express + Socket.IO + node-cron)
- **Database:** MongoDB Atlas (M10+ for scheduled backups; M0+ supported)
- **Images:** Cloudinary (images only; auto WebP/quality)
- **Transactional Emails (OTP):** Brevo Transactional Email API

---

## Step 1: MongoDB Atlas Setup
1. Create a MongoDB Atlas cluster in a region close to your Render service (e.g., `ap-south-1` Mumbai).
2. Create a database user with `readWrite` privileges on `ranchi_rental_service`.
3. Under **Network Access**, allow Render's outbound IPs (or `0.0.0.0/0` with strong credentials and TLS).
4. Copy the `mongodb+srv://...` connection string for `MONGO_URI`.
5. **Backups:** Enable **Continuous Cloud Backup / Scheduled Snapshots** in Atlas (if your cluster tier supports it) in addition to the in-app **Admin -> Backup & Reports** JSON/XLSX exports.

---

## Step 2: Cloudinary & Brevo Setup
1. **Cloudinary:** Copy `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` from your Cloudinary Dashboard.
2. **Brevo:**
   - Verify your sender email/domain (used as `EMAIL_FROM`).
   - Generate a v3 API key (`BREVO_API_KEY`).

---

## Step 3: Deploy Backend on Render (`server/`)
1. Create a new **Web Service** on Render pointing to your repository with **Root Directory** = `server`.
2. **Build Command:** `npm install`
3. **Start Command:** `npm start`
4. Configure Environment Variables on Render:
   ```env
   PORT=5000
   NODE_ENV=production
   MONGO_URI=mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/?retryWrites=true&w=majority
   DB_NAME=ranchi_rental_service
   JWT_SECRET=<generate-64-char-random-hex>
   JWT_EXPIRES_IN=60d
   ADMIN_UPI_ID=yourname@upi
   ADMIN_UPI_NAME=Ranchi Rental Service
   WHATSAPP_NUMBER=919876543210
   CONTACT_PHONE=+919876543210
   CONTACT_EMAIL=contact@yourdomain.com
   CLOUDINARY_CLOUD_NAME=...
   CLOUDINARY_API_KEY=...
   CLOUDINARY_API_SECRET=...
   BREVO_API_KEY=...
   EMAIL_FROM=no-reply@yourdomain.com
   APP_NAME=Ranchi Rental Service
   CLIENT_URL=https://www.yourdomain.com,https://yourdomain.com
   ```
5. After the first deploy succeeds, open the **Render Shell** (or run locally pointing `MONGO_URI` at Atlas) and run once:
   ```bash
   npm run seed:master
   npm run seed:admin
   ```
   - `seed:master` seeds the initial Ranchi localities, property types, suitable-for options, amenities, owner professions, and starter visit packages.
   - `seed:admin` interactively prompts for your admin name, email (capable of receiving Brevo OTPs), mobile, and strong password, and refuses to run if an admin already exists.

---

## Step 4: Deploy Frontend on Vercel (`client/`)
1. Import the repository into Vercel with **Root Directory** = `client`.
2. **Framework Preset:** Vite (`npm run build`, output directory `dist`).
3. Configure Environment Variables in Vercel:
   ```env
   VITE_API_URL=https://api.yourdomain.com/api
   VITE_SOCKET_URL=https://api.yourdomain.com
   ```
   *(Use your Render URL such as `https://ranchi-rental-api.onrender.com/api` before attaching a custom API subdomain.)*
4. Add `client/vercel.json` if needed for SPA fallback rewrites:
   ```json
   {
     "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
   }
   ```

---

## Step 5: Custom Domain & CORS Verification
1. Attach your custom domain (e.g., `ranchirentalservice.com`) in Vercel and optional `api.ranchirentalservice.com` in Render.
2. Ensure `CLIENT_URL` on Render matches the exact frontend origin(s) with `https://` and no trailing slash so CORS and `httpOnly; Secure; SameSite=None` cookies + Socket.IO handshakes work across subdomains.
3. Verify `/api/health` returns `dbState: "connected"` and test login, OTP email delivery, Cloudinary upload, and XLSX export in production.

# CareSync Server (Backend API)

Backend REST API server for **CareSync**, a full-stack telehealth consultation and doctor appointment booking platform. Built with **Node.js**, **Express.js**, and **MongoDB**, featuring JWT-based role authorization, atomic slot locking to prevent double-booking, and live **SSLCommerz Sandbox** payment gateway integration.

## Live Links

- **Backend API (Render):** https://caresync-server-e06x.onrender.com
- **Frontend App (Vercel):** https://caresync-client-gilt.vercel.app

## Test Credentials (Demo Accounts)

> Replace the placeholder values below with your actual seeded demo accounts before final submission.

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@caresync.com` | `your-demo-admin-password` |
| **Doctor / Operator** | `doctor@caresync.com` | `your-demo-doctor-password` |
| **Patient** | `patient@caresync.com` | `your-demo-patient-password` |

## Key Features

- **Role-Based Access Control (RBAC):** JWT authentication middleware (`verifyToken`, `verifyRole`) supporting `patient`, `operator` (doctor), and `admin` roles.
- **Atomic Double-Booking Prevention:** Uses MongoDB `findOneAndUpdate` on `{ _id, isBooked: false }` so two patients cannot reserve the same time slot simultaneously.
- **SSLCommerz Sandbox Payment Gateway (v4 API):**
  - Initiates payment sessions directly via Node's built-in `fetch` (`POST /api/payments/init`) and returns the `GatewayPageURL`.
  - Validates completed transactions server-side using SSLCommerz's `validationserverAPI.php` (checking `status`, `tran_id`, amount, and `BDT` currency).
  - Supports form-encoded POST callbacks (`express.urlencoded`) for `success`, `fail`, `cancel`, and server-to-server `ipn`.
  - Idempotent IPN handling prevents duplicate updates if payment is already marked `paid`.
  - Automatically unlocks the reserved slot and marks the appointment cancelled if payment fails, is cancelled, or fails validation.
  - Persists patient contact phone, symptoms, and medical history, and passes formatted schedule data (`date • startTime - endTime`) to `/payment/success`.
- **Appointment & Consultation Management:** Retrieve patient/doctor appointments, update statuses (`confirmed`, `completed`, `cancelled`), record consultation attendance and prescriptions, and reopen slots when cancelled.
- **CORS & Health Monitoring:** Configured CORS for the live Vercel frontend and `http://localhost:3000`, plus a `/health` endpoint for Render monitoring.
- **Modular Routing:** Dedicated routes for authentication, doctors, slots, appointments, payments, analytics, and the AI Health Assistant.

## Tech Stack

- **Runtime:** Node.js (CommonJS, native `fetch`)
- **Framework:** Express.js
- **Database:** MongoDB (Native Node.js Driver)
- **Payment Gateway:** SSLCommerz v4 API (Sandbox)
- **Middleware & Utilities:** `cors`, `dotenv`, JWT authentication
- **Deployment:** Render (`render.yaml`)

## Project Structure

```text
caresync-server/
├── src/
│   ├── config/
│   │   └── db.js
│   ├── middleware/
│   │   └── auth.js
│   └── routes/
│       ├── ai.js
│       ├── analytics.js
│       ├── appointments.js
│       ├── auth.js
│       ├── doctors.js
│       ├── payments.js
│       └── slots.js
├── .env.example
├── .gitignore
├── index.js
├── package.json
├── package-lock.json
├── render.yaml
└── README.md

git clone [https://github.com/mminhaz72/caresync-server.git](https://github.com/mminhaz72/caresync-server.git)
cd caresync-server

npm install

node --check src/routes/payments.js

node index.js

Payment Testing (SSLCommerz Sandbox)
Trigger booking from the frontend to invoke POST /api/payments/init.

On the sandbox.sslcommerz.com checkout page, choose Mobile Banking, Net Banking, or Cards.

On the Sandbox OTP/verification screen, click Success to test server-side validation and confirmation, or Failed / cancel to verify automatic slot unlocking.

API Troubleshooting
401 Unauthorized: Missing, expired, or invalid JWT token in the Authorization: Bearer <token> header.

403 Forbidden: Logged-in user role does not have permission for the requested endpoint.

409 Conflict: Attempted to book a time slot that is already reserved by another patient.

Deployment (Render)
Connected to the main branch of mminhaz72/caresync-server with Auto-Deploy enabled.

Build Command: npm install

Start Command: node index.js

Note: On Render's Free tier, the instance may spin down after inactivity, which can delay the first incoming request by roughly 50 seconds or more.

Security Note
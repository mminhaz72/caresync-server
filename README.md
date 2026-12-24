# CareSync Server (Backend API)

Backend REST API server for **CareSync**, a full-stack telehealth consultation and doctor appointment booking platform. Built with **Node.js**, **Express.js**, and **MongoDB**, featuring JWT-based role authorization, atomic slot locking to prevent double-booking, and live **SSLCommerz Sandbox** payment gateway integration.

## Live Links

- **Backend API (Render):** https://caresync-server-e06x.onrender.com
- **Frontend App (Vercel):** https://caresync-client-gilt.vercel.app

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
```

## API Endpoints

| Base / Route | Method | Access | Description |
| :--- | :--- | :--- | :--- |
| `/` | `GET` | Public | Server running status |
| `/health` | `GET` | Public | Health check for monitoring |
| `/api/auth` | `*` | Public / Auth | Authentication, profile & image update routes |
| `/api/doctors` | `*` | Public / Auth | Specialist directory, details, department/specialty/fee filters |
| `/api/slots` | `*` | Auth / Public | Consultation slot creation and availability management |
| `/api/appointments` | `POST` | `patient` | Create appointment with atomic slot locking (`unpaid`/`pending` for `sslcommerz`) |
| `/api/appointments/my` | `GET` | `patient` | Get logged-in patient's appointments |
| `/api/appointments/doctor` | `GET` | `operator` | Get logged-in doctor's appointments |
| `/api/appointments/:id/status` | `PATCH` | `operator`, `patient`, `admin` | Update status, attendance, or prescription; unlocks slot on cancel |
| `/api/payments/init` | `POST` | `patient` | Lock slot, create pending appointment, initialize SSLCommerz session |
| `/api/payments/success` | `POST` | SSLCommerz Callback | Validate payment, mark `paid`/`confirmed`, redirect to `/payment/success` |
| `/api/payments/ipn` | `POST` | SSLCommerz IPN | Server-to-server payment validation and confirmation |
| `/api/payments/fail` | `POST` | SSLCommerz Callback | Mark failed/cancelled, unlock slot, redirect to `/doctors?payment=failed` |
| `/api/payments/cancel` | `POST` | SSLCommerz Callback | Mark cancelled, unlock slot, redirect to `/doctors?payment=cancelled` |
| `/api/analytics` | `*` | Auth | Earnings and consultation analytics endpoints |
| `/api/ai` | `*` | Public / Auth | AI Health Assistant endpoints |

## Environment Variables

Create a `.env` file in the root directory (and configure the same keys in Render → **Environment**):

```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret_key
CLIENT_URL=[https://caresync-client-gilt.vercel.app](https://caresync-client-gilt.vercel.app)
SERVER_URL=[https://caresync-server-e06x.onrender.com](https://caresync-server-e06x.onrender.com)

# SSLCommerz Sandbox Configuration
SSLC_STORE_ID=your_sslcommerz_store_id
SSLC_STORE_PASSWD=your_sslcommerz_store_password
SSLC_IS_LIVE=false

# Additional Services
GEMINI_API_KEY=your_gemini_api_key
STRIPE_SECRET_KEY=your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret
```

> Avoid adding trailing slashes (`/`) to `CLIENT_URL` or `SERVER_URL`, and keep only one `CLIENT_URL` entry in your `.env` file. Never commit `.env` to Git.

## Local Setup

1. Clone the repository:
   ```bash
   git clone [https://github.com/mminhaz72/caresync-server.git](https://github.com/mminhaz72/caresync-server.git)
   cd caresync-server
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure your `.env` file using the variables listed above (set `CLIENT_URL=http://localhost:3000` for local client testing).
4. Optional syntax check:
   ```bash
   node --check src/routes/payments.js
   ```
5. Start the server:
   ```bash
   node index.js
   ```
   Server runs at `http://localhost:5000` by default.

## Payment Testing (SSLCommerz Sandbox)

1. Trigger booking from the frontend to invoke `POST /api/payments/init`.
2. On the `sandbox.sslcommerz.com` checkout page, choose **Mobile Banking**, **Net Banking**, or **Cards**.
3. On the Sandbox OTP/verification screen, click **Success** to test server-side validation and confirmation, or **Failed** / cancel to verify automatic slot unlocking.

## Deployment (Render)

- Connected to the `main` branch of `mminhaz72/caresync-server` with Auto-Deploy enabled.
- **Build Command:** `npm install`
- **Start Command:** `node index.js`
- Note: On Render's Free tier, the instance may spin down after inactivity, which can delay the first incoming request by roughly 50 seconds or more.

## Security Note

Do not hardcode store passwords, database URIs, JWT secrets, or API keys in source files. Rotate credentials promptly if any secret is ever exposed publicly or in screenshots.

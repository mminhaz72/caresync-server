# CareSync — Telehealth & Specialist Care Booking Platform

A full-stack MERN/Next.js telehealth platform with role-based workflows (Patient, Operator/Doctor, Admin), atomic slot booking to prevent double-bookings, MongoDB aggregation analytics, and Gemini AI (`gemini-3.5-flash-lite`) health triage.

## Live Links & Repositories
- **Live Site:** https://caresync-health.vercel.app
- **Client Repo:** https://github.com/<your-username>/caresync-client
- **Server Repo:** https://github.com/<your-username>/caresync-server

## Test Credentials
| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@caresync.com` | `Admin@1234` |
| **Operator / Doctor** | `doctor@gmail.com` | `Doctor@1234` |
| **Patient** | `pasent@gmail.com` | `Patient@1234` |

## Tech Stack
- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Backend:** Node.js, Express.js, MongoDB Atlas (`getDB` native/driver queries & aggregation pipelines)
- **Auth & Security:** BetterAuth session management + JWT syncing
- **AI Triage:** Google Gen AI SDK (`@google/genai`) with `gemini-3.5-flash-lite` and `ai_logs` persistence

## Core Features
- **Role-Based Dashboards:**
  - **Patient:** Browse/filter specialists, book available consultation slots, view/cancel appointments.
  - **Operator / Doctor:** Create/manage consultation slots, track revenue/appointments/open slots, mark appointments as `Completed`.
  - **Admin:** Platform-wide analytics, doctor verification, and transaction audit.
- **Double-Booking Prevention:** Atomic `findOneAndUpdate` slot reservation flow.
- **AI Health Assistant (`/ai-assistant`):** Bilingual (English & Bengali) symptom guidance, specialty recommendations, and home-care tips.
- **Light Theme Consistency:** Enforced light `color-scheme` and `#f8fafc` surface in `src/app/globals.css`.

## Environment Variables
- **Server (`.env`):** `PORT`, `CLIENT_URL`, `MONGODB_URI`, `JWT_SECRET`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`
- **Client (`.env.local`):** `NEXT_PUBLIC_API_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `MONGODB_URI`

## Local Setup
```bash
# Server
cd caresync-server && npm install && npm run dev

# Client
cd caresync-client && npm install && npm run dev

## Health Check & Deployment
- Health endpoint: `GET /health`
- Platform: Render (Web Service via `render.yaml`)

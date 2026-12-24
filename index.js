require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { connectDB } = require("./src/config/db");

// Routes
const authRoutes = require("./src/routes/auth");
const doctorsRoutes = require("./src/routes/doctors");
const slotsRoutes = require("./src/routes/slots");
const appointmentsRoutes = require("./src/routes/appointments");
const paymentsRoutes = require("./src/routes/payments");
const analyticsRoutes = require("./src/routes/analytics");
const aiRoutes = require("./src/routes/ai");

const app = express();
const PORT = process.env.PORT || 5000;

const allowedOrigins = Array.from(
  new Set(
    [
      process.env.CLIENT_URL?.trim().replace(/\/+$/, ""),
      "https://caresync-client-gilt.vercel.app",
      "http://localhost:3000",
    ].filter(Boolean)
  )
);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Base Route
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "CareSync API Server is running 🚀",
  });
});

// Health Check (Render / Monitoring)
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "ok",
    service: "caresync-server",
  });
});

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/doctors", doctorsRoutes);
app.use("/api/slots", slotsRoutes);
app.use("/api/appointments", appointmentsRoutes);
app.use("/api/payments", paymentsRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/ai", aiRoutes);

// 404 Fallback
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

async function startServer() {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("❌ Failed to start server:", error);
  }
}

startServer();
const express = require("express");
const { getDB } = require("../config/db");
const { verifyToken, verifyRole } = require("../middleware/auth");

const router = express.Router();

// GET /api/analytics/operator — ডাক্তারের নিজের ড্যাশবোর্ড অ্যানালিটিক্স (MongoDB Aggregation)
router.get("/operator", verifyToken, verifyRole("operator"), async (req, res) => {
  try {
    const db = getDB();
    const doctorId = req.dbUser._id.toString();

    const [summary] = await db
      .collection("appointments")
      .aggregate([
        { $match: { doctorId } },
        {
          $group: {
            _id: null,
            totalAppointments: { $sum: 1 },
            totalRevenue: {
              $sum: {
                $cond: [{ $ne: ["$status", "cancelled"] }, "$fee", 0],
              },
            },
            completedCount: {
              $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
            },
            confirmedCount: {
              $sum: { $cond: [{ $eq: ["$status", "confirmed"] }, 1, 0] },
            },
            cancelledCount: {
              $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] },
            },
          },
        },
      ])
      .toArray();

    // তারিখ অনুযায়ী বুকিং ও আয়ের ট্রেন্ড
    const dailyRevenue = await db
      .collection("appointments")
      .aggregate([
        { $match: { doctorId, status: { $ne: "cancelled" } } },
        {
          $group: {
            _id: "$date",
            bookings: { $sum: 1 },
            revenue: { $sum: "$fee" },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 14 },
      ])
      .toArray();

    const totalSlots = await db.collection("slots").countDocuments({ doctorId });
    const availableSlots = await db
      .collection("slots")
      .countDocuments({ doctorId, isBooked: false });

    res.status(200).json({
      success: true,
      data: {
        summary: summary || {
          totalAppointments: 0,
          totalRevenue: 0,
          completedCount: 0,
          confirmedCount: 0,
          cancelledCount: 0,
        },
        slots: { totalSlots, availableSlots },
        dailyRevenue,
      },
    });
  } catch (error) {
    console.error("Operator Analytics Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch operator analytics",
    });
  }
});

// GET /api/analytics/admin — পুরো প্ল্যাটফর্মের অ্যানালিটিক্স (MongoDB Aggregation)
router.get("/admin", verifyToken, verifyRole("admin"), async (req, res) => {
  try {
    const db = getDB();

    const [roleCounts, bookingStats] = await Promise.all([
      db
        .collection("users")
        .aggregate([
          { $group: { _id: "$role", count: { $sum: 1 } } },
        ])
        .toArray(),
      db
        .collection("appointments")
        .aggregate([
          {
            $group: {
              _id: null,
              totalAppointments: { $sum: 1 },
              totalRevenue: {
                $sum: {
                  $cond: [{ $ne: ["$status", "cancelled"] }, "$fee", 0],
                },
              },
              completedCount: {
                $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] },
              },
            },
          },
        ])
        .toArray(),
    ]);

    const revenueBySpecialty = await db
      .collection("appointments")
      .aggregate([
        { $match: { status: { $ne: "cancelled" } } },
        {
          $group: {
            _id: "$specialty",
            bookings: { $sum: 1 },
            revenue: { $sum: "$fee" },
          },
        },
        { $sort: { revenue: -1 } },
      ])
      .toArray();

    res.status(200).json({
      success: true,
      data: {
        roleCounts,
        bookingStats: bookingStats[0] || {
          totalAppointments: 0,
          totalRevenue: 0,
          completedCount: 0,
        },
        revenueBySpecialty,
      },
    });
  } catch (error) {
    console.error("Admin Analytics Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch admin analytics",
    });
  }
});

module.exports = router;
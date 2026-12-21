const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { verifyToken, verifyRole } = require("../middleware/auth");

const router = express.Router();

// POST /api/appointments — নতুন অ্যাপয়েন্টমেন্ট বুকিং (Atomic Double-Booking Prevention)
router.post("/", verifyToken, verifyRole("patient"), async (req, res) => {
  try {
    const { slotId, symptoms = "", paymentMethod = "stripe" } = req.body;

    if (!slotId || !ObjectId.isValid(slotId)) {
      return res.status(400).json({
        success: false,
        message: "Valid slotId is required",
      });
    }

    const db = getDB();
    const slotsCollection = db.collection("slots");
    const appointmentsCollection = db.collection("appointments");

    // Atomic update: শুধুমাত্র isBooked: false থাকলে true করবে (Double-booking আটকায়)
    const lockedSlot = await slotsCollection.findOneAndUpdate(
      { _id: new ObjectId(slotId), isBooked: false },
      { $set: { isBooked: true, bookedAt: new Date() } },
      { returnDocument: "after" }
    );

    if (!lockedSlot) {
      return res.status(409).json({
        success: false,
        message: "This slot is already booked or no longer available.",
      });
    }

    const newAppointment = {
      slotId: lockedSlot._id.toString(),
      doctorId: lockedSlot.doctorId,
      doctorName: lockedSlot.doctorName,
      clinic: lockedSlot.clinic,
      specialty: lockedSlot.specialty,
      patientId: req.dbUser._id.toString(),
      patientName: req.dbUser.name,
      patientEmail: req.dbUser.email,
      date: lockedSlot.date,
      startTime: lockedSlot.startTime,
      endTime: lockedSlot.endTime,
      fee: Number(lockedSlot.fee),
      mode: lockedSlot.mode,
      symptoms,
      paymentMethod,
      paymentStatus: "paid", // Stripe/SSLCommerz ভেরিফিকেশনের পর আপডেট করা যাবে
      status: "confirmed", // confirmed | completed | cancelled
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await appointmentsCollection.insertOne(newAppointment);

    res.status(201).json({
      success: true,
      message: "Appointment booked successfully!",
      data: { ...newAppointment, _id: result.insertedId },
    });
  } catch (error) {
    console.error("Create Appointment Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to book appointment",
    });
  }
});

// GET /api/appointments/my — রোগীর নিজের সব অ্যাপয়েন্টমেন্ট
router.get("/my", verifyToken, verifyRole("patient"), async (req, res) => {
  try {
    const db = getDB();
    const appointments = await db
      .collection("appointments")
      .find({ patientId: req.dbUser._id.toString() })
      .sort({ createdAt: -1 })
      .toArray();

    res.status(200).json({
      success: true,
      data: appointments,
    });
  } catch (error) {
    console.error("Get Patient Appointments Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch appointments",
    });
  }
});

// GET /api/appointments/doctor — ডাক্তারের (operator) সব অ্যাপয়েন্টমেন্ট
router.get("/doctor", verifyToken, verifyRole("operator"), async (req, res) => {
  try {
    const db = getDB();
    const appointments = await db
      .collection("appointments")
      .find({ doctorId: req.dbUser._id.toString() })
      .sort({ date: 1, startTime: 1 })
      .toArray();

    res.status(200).json({
      success: true,
      data: appointments,
    });
  } catch (error) {
    console.error("Get Doctor Appointments Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch doctor appointments",
    });
  }
});

// PATCH /api/appointments/:id/status — অ্যাপয়েন্টমেন্ট স্ট্যাটাস আপডেট (completed / cancelled)
router.patch(
  "/:id/status",
  verifyToken,
  verifyRole("operator", "patient", "admin"),
  async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      const allowedStatuses = ["confirmed", "completed", "cancelled"];

      if (!ObjectId.isValid(id) || !allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid appointment ID or status",
        });
      }

      const db = getDB();
      const appointment = await db
        .collection("appointments")
        .findOne({ _id: new ObjectId(id) });

      if (!appointment) {
        return res.status(404).json({
          success: false,
          message: "Appointment not found",
        });
      }

      // সিকিউরিটি চেক: শুধুমাত্র সংশ্লিষ্ট ডাক্তার, রোগী অথবা অ্যাডমিন স্ট্যাটাস বদলাতে পারবে
      const userId = req.dbUser._id.toString();
      if (
        req.dbUser.role !== "admin" &&
        appointment.doctorId !== userId &&
        appointment.patientId !== userId
      ) {
        return res.status(403).json({
          success: false,
          message: "Forbidden: You cannot modify this appointment",
        });
      }

      await db.collection("appointments").updateOne(
        { _id: new ObjectId(id) },
        { $set: { status, updatedAt: new Date() } }
      );

      // ক্যান্সেল হলে স্লটটি আবার বুকিংয়ের জন্য খুলে দেওয়া
      if (status === "cancelled" && ObjectId.isValid(appointment.slotId)) {
        await db.collection("slots").updateOne(
          { _id: new ObjectId(appointment.slotId) },
          { $set: { isBooked: false }, $unset: { bookedAt: "" } }
        );
      }

      res.status(200).json({
        success: true,
        message: `Appointment marked as ${status}`,
      });
    } catch (error) {
      console.error("Update Appointment Status Error:", error);
      res.status(500).json({
        success: false,
        message: "Failed to update appointment status",
      });
    }
  }
);

module.exports = router;
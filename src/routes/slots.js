const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { verifyToken, verifyRole } = require("../middleware/auth");

const router = express.Router();

// GET /api/slots/my-slots — লগইন করা ডাক্তারের নিজের তৈরি করা সব স্লট
router.get("/my-slots", verifyToken, verifyRole("operator"), async (req, res) => {
  try {
    const db = getDB();
    const doctorId = req.dbUser._id.toString();

    const slots = await db
      .collection("slots")
      .find({ doctorId })
      .sort({ date: 1, startTime: 1 })
      .toArray();

    res.status(200).json({
      success: true,
      data: slots,
    });
  } catch (error) {
    console.error("Get My Slots Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch your slots",
    });
  }
});

// GET /api/slots/doctor/:doctorId — যেকোনো নির্দিষ্ট ডাক্তারের অ্যাভেইলেবল স্লট (পাবলিক)
router.get("/doctor/:doctorId", async (req, res) => {
  try {
    const { doctorId } = req.params;
    const { date } = req.query;

    const query = { doctorId, isBooked: false };
    if (date) {
      query.date = date;
    }

    const db = getDB();
    const slots = await db
      .collection("slots")
      .find(query)
      .sort({ date: 1, startTime: 1 })
      .toArray();

    res.status(200).json({
      success: true,
      data: slots,
    });
  } catch (error) {
    console.error("Get Doctor Slots Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch available slots",
    });
  }
});

// POST /api/slots — নতুন স্লট তৈরি (ডাবল স্লট তৈরি আটকানো + সেশন থেকে ডাক্তার ইনজেক্ট)
router.post("/", verifyToken, verifyRole("operator"), async (req, res) => {
  try {
    const { date, startTime, endTime, fee, mode } = req.body;

    if (!date || !startTime || !endTime || !fee || !mode) {
      return res.status(400).json({
        success: false,
        message: "Date, startTime, endTime, fee, and mode are required",
      });
    }

    const db = getDB();
    const slotsCollection = db.collection("slots");
    const doctorId = req.dbUser._id.toString();

    // Challenge 2: একই ডাক্তারের একই তারিখ ও সময়ে একাধিক স্লট তৈরি আটকানো
    const existingSlot = await slotsCollection.findOne({
      doctorId,
      date,
      $or: [
        { startTime: { $lt: endTime }, endTime: { $gt: startTime } },
        { startTime, endTime },
      ],
    });

    if (existingSlot) {
      return res.status(409).json({
        success: false,
        message:
          "Slot collision detected! You already have a consultation slot during this time.",
      });
    }

    const newSlot = {
      doctorId,
      doctorName: req.dbUser.name,
      clinic: req.dbUser.clinic || "CareSync Partner Clinic",
      specialty: req.dbUser.specialty || "General Medicine",
      date,
      startTime,
      endTime,
      fee: Number(fee),
      mode, // "In-Person" | "Online"
      isBooked: false,
      createdAt: new Date(),
    };

    const result = await slotsCollection.insertOne(newSlot);

    res.status(201).json({
      success: true,
      message: "Consultation slot created successfully",
      data: { ...newSlot, _id: result.insertedId },
    });
  } catch (error) {
    console.error("Create Slot Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to create slot",
    });
  }
});

// DELETE /api/slots/:id — স্লট ডিলিট করা (শুধুমাত্র আনবুকড স্লট)
router.delete("/:id", verifyToken, verifyRole("operator"), async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid slot ID" });
    }

    const db = getDB();
    const doctorId = req.dbUser._id.toString();

    const slot = await db.collection("slots").findOne({
      _id: new ObjectId(id),
      doctorId,
    });

    if (!slot) {
      return res.status(404).json({ success: false, message: "Slot not found" });
    }

    if (slot.isBooked) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete a slot that has already been booked",
      });
    }

    await db.collection("slots").deleteOne({ _id: new ObjectId(id) });

    res.status(200).json({
      success: true,
      message: "Slot deleted successfully",
    });
  } catch (error) {
    console.error("Delete Slot Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete slot",
    });
  }
});

module.exports = router;
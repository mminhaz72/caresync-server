const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

const router = express.Router();

// GET /api/doctors — Compound Query, Filtering, Sorting & Pagination (Challenge 4)
router.get("/", async (req, res) => {
  try {
    const {
      search = "",
      department = "",
      location = "",
      minFee,
      maxFee,
      sortBy = "rating", // rating | fee_asc | fee_desc | newest
      page = 1,
      limit = 8,
      featured,
    } = req.query;

    const db = getDB();
    const usersCollection = db.collection("users");

    // মূল ফিল্টার: শুধুমাত্র doctor/operator রোল
    const query = { role: "operator" };

    // হোম পেজের Featured Doctors-এর জন্য ভেরিফায়েড ডক্টর দেখানো
    if (featured === "true") {
      query.isVerified = true;
    }

    // নাম, স্পেশালটি বা ক্লিনিক দিয়ে সার্চ
    if (search.trim()) {
      query.$or = [
        { name: { $regex: search.trim(), $options: "i" } },
        { specialty: { $regex: search.trim(), $options: "i" } },
        { clinic: { $regex: search.trim(), $options: "i" } },
      ];
    }

    // ডিপার্টমেন্ট / স্পেশালটি ফিল্টার
    if (department.trim() && department !== "All") {
      query.specialty = { $regex: department.trim(), $options: "i" };
    }

    // লোকেশন ফিল্টার
    if (location.trim() && location !== "All") {
      query.location = { $regex: location.trim(), $options: "i" };
    }

    // কনসালটেশন ফি রেঞ্জ ফিল্টার (minFee / maxFee)
    if (minFee !== undefined || maxFee !== undefined) {
      query.fee = {};
      if (minFee !== undefined && minFee !== "") {
        query.fee.$gte = Number(minFee);
      }
      if (maxFee !== undefined && maxFee !== "") {
        query.fee.$lte = Number(maxFee);
      }
      if (Object.keys(query.fee).length === 0) {
        delete query.fee;
      }
    }

    // সর্টিং লজিক
    let sortOption = { rating: -1 };
    if (sortBy === "fee_asc") sortOption = { fee: 1 };
    else if (sortBy === "fee_desc") sortOption = { fee: -1 };
    else if (sortBy === "newest") sortOption = { createdAt: -1 };

    // পেজিনেশন (.skip() & .limit())
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit, 10) || 8);
    const skip = (pageNum - 1) * limitNum;

    const totalDoctors = await usersCollection.countDocuments(query);
    const doctors = await usersCollection
      .find(query)
      .sort(sortOption)
      .skip(skip)
      .limit(limitNum)
      .toArray();

    res.status(200).json({
      success: true,
      data: doctors,
      pagination: {
        total: totalDoctors,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalDoctors / limitNum),
      },
    });
  } catch (error) {
    console.error("Get Doctors Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch specialists",
    });
  }
});

// GET /api/doctors/:id — একজন নির্দিষ্ট ডাক্তারের বিস্তারিত তথ্য ও তার অ্যাভেইলেবল স্লট
router.get("/:id", async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid doctor ID format",
      });
    }

    const db = getDB();
    const doctor = await db.collection("users").findOne({
      _id: new ObjectId(id),
      role: "operator",
    });

    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Specialist not found",
      });
    }

    const slots = await db
      .collection("slots")
      .find({ doctorId: id, isBooked: false })
      .sort({ date: 1, startTime: 1 })
      .toArray();

    res.status(200).json({
      success: true,
      data: {
        ...doctor,
        availableSlots: slots,
      },
    });
  } catch (error) {
    console.error("Get Doctor Details Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch specialist details",
    });
  }
});

module.exports = router;
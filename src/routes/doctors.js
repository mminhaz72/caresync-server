const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");

const router = express.Router();

function escapeRegex(str = "") {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// GET /api/doctors — Compound Query, Filtering, Sorting & Pagination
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

    const andConditions = [{ role: "operator" }];

    // হোম পেজের Featured Doctors-এর জন্য ভেরিফায়েড/অ্যাক্টিভ ডক্টর
    if (featured === "true") {
      andConditions.push({
        $or: [{ isVerified: true }, { status: "ACTIVE" }],
      });
    }

    // নাম, ডিপার্টমেন্ট, স্পেশালটি বা ক্লিনিক দিয়ে সার্চ
    const trimmedSearch = String(search).trim();
    if (trimmedSearch) {
      const searchRegex = new RegExp(escapeRegex(trimmedSearch), "i");
      andConditions.push({
        $or: [
          { name: searchRegex },
          { department: searchRegex },
          { specialty: searchRegex },
          { title: searchRegex },
          { clinic: searchRegex },
        ],
      });
    }

    // ডিপার্টমেন্ট / স্পেশালটি ফিল্টার (department ও specialty উভয় ফিল্ডে ম্যাচ)
    const trimmedDept = String(department).trim();
    if (trimmedDept && trimmedDept !== "All") {
      const deptRegex = new RegExp(escapeRegex(trimmedDept), "i");
      andConditions.push({
        $or: [{ department: deptRegex }, { specialty: deptRegex }],
      });
    }

    // লোকেশন ফিল্টার
    const trimmedLocation = String(location).trim();
    if (trimmedLocation && trimmedLocation !== "All") {
      andConditions.push({
        location: new RegExp(escapeRegex(trimmedLocation), "i"),
      });
    }

    // কনসালটেশন ফি রেঞ্জ ফিল্টার (fee এবং consultationFee উভয় সাপোর্ট)
    const hasMin = minFee !== undefined && String(minFee).trim() !== "";
    const hasMax = maxFee !== undefined && String(maxFee).trim() !== "";
    if (hasMin || hasMax) {
      const feeCond = {};
      if (hasMin) feeCond.$gte = Number(minFee);
      if (hasMax) feeCond.$lte = Number(maxFee);

      andConditions.push({
        $or: [{ fee: feeCond }, { consultationFee: feeCond }],
      });
    }

    const query =
      andConditions.length === 1 ? andConditions[0] : { $and: andConditions };

    // সর্টিং লজিক
    let sortOption = { rating: -1, _id: -1 };
    if (sortBy === "fee_asc") sortOption = { fee: 1, consultationFee: 1 };
    else if (sortBy === "fee_desc") sortOption = { fee: -1, consultationFee: -1 };
    else if (sortBy === "newest") sortOption = { createdAt: -1, _id: -1 };

    // পেজিনেশন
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
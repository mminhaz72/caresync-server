const express = require("express");
const jwt = require("jsonwebtoken");
const { getDB } = require("../config/db");
const { verifyToken } = require("../middleware/auth");

const router = express.Router();

// নিরাপদ Image URL যাচাই করার হেল্পার
function sanitizeImageUrl(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return trimmed;
    }
    return "";
  } catch {
    return "";
  }
}

// POST /api/auth/jwt — ইউজার সিঙ্ক করা এবং JWT টোকেন দেওয়া
router.post("/jwt", async (req, res) => {
  try {
    const { name, email, image, role } = req.body;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email is required to generate token",
      });
    }

    const db = getDB();
    const usersCollection = db.collection("users");
    const safeImage = sanitizeImageUrl(image);

    let user = await usersCollection.findOne({ email });

    if (!user) {
      // নতুন ইউজার তৈরি (ডিফল্ট রোল 'patient')
      const allowedSignupRoles = ["patient", "operator"];
      const assignedRole = allowedSignupRoles.includes(role) ? role : "patient";

      const newUser = {
        name: name || email.split("@")[0],
        email,
        image: safeImage,
        role: assignedRole,
        phone: "",
        bio: "",
        // Operator (Doctor) হলে অতিরিক্ত ফিল্ড
        ...(assignedRole === "operator" && {
          specialty: "General Medicine",
          clinic: "CareSync Partner Clinic",
          fee: 500,
          location: "Dhaka",
          licenseUrl: "",
          isVerified: false,
          rating: 0,
        }),
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const result = await usersCollection.insertOne(newUser);
      user = { ...newUser, _id: result.insertedId };
    } else if (!user.image && safeImage) {
      // আগে ছবি না থাকলে এবং সাইন-ইন/সিঙ্কের সময় ছবি এলে সেভ করে নেবে
      await usersCollection.updateOne(
        { _id: user._id },
        { $set: { image: safeImage, updatedAt: new Date() } }
      );
      user.image = safeImage;
    }

    const token = jwt.sign(
      {
        userId: user._id.toString(),
        email: user.email,
        role: user.role,
        name: user.name,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.status(200).json({
      success: true,
      token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        image: user.image || "",
        role: user.role,
        phone: user.phone || "",
        bio: user.bio || "",
        isVerified: user.isVerified,
      },
    });
  } catch (error) {
    console.error("JWT Route Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to generate token",
    });
  }
});

// GET /api/auth/me — বর্তমান লগইন করা ইউজারের তথ্য
router.get("/me", verifyToken, async (req, res) => {
  try {
    const db = getDB();
    const user = await db.collection("users").findOne({ email: req.user.email });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch user profile",
    });
  }
});

// PATCH / PUT /api/auth/me এবং /api/auth/profile — প্রোফাইল ও ছবি আপডেট
async function handleProfileUpdate(req, res) {
  try {
    const db = getDB();
    const usersCollection = db.collection("users");

    const updates = {};

    if (typeof req.body.name === "string" && req.body.name.trim()) {
      updates.name = req.body.name.trim();
    }
    if (typeof req.body.phone === "string") {
      updates.phone = req.body.phone.trim();
    }
    if (typeof req.body.bio === "string") {
      updates.bio = req.body.bio.trim();
    }
    if ("image" in req.body) {
      updates.image = sanitizeImageUrl(req.body.image);
    }

    updates.updatedAt = new Date();

    const updatedUser = await usersCollection.findOneAndUpdate(
      { email: req.user.email },
      { $set: updates },
      { returnDocument: "after" }
    );

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      user: updatedUser,
    });
  } catch (error) {
    console.error("Profile Update Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update profile",
    });
  }
}

router.patch(["/me", "/profile"], verifyToken, handleProfileUpdate);
router.put(["/me", "/profile"], verifyToken, handleProfileUpdate);

module.exports = router;
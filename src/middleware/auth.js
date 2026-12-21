const jwt = require("jsonwebtoken");
const { getDB } = require("../config/db");

// ১. JWT টোকেন ভেরিফাই মিডলওয়্যার
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized: No token provided",
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // { email, role, userId }
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized: Invalid or expired token",
    });
  }
};

// ২. রোল-বেজড অ্যাক্সেস কন্ট্রোল মিডলওয়্যার (admin / operator / patient)
const verifyRole = (...allowedRoles) => {
  return async (req, res, next) => {
    try {
      const db = getDB();
      const user = await db.collection("users").findOne({ email: req.user.email });

      if (!user) {
        return res.status(404).json({
          success: false,
          message: "User not found in database",
        });
      }

      if (!allowedRoles.includes(user.role)) {
        return res.status(403).json({
          success: false,
          message: `Forbidden: Access restricted to ${allowedRoles.join(", ")}`,
        });
      }

      req.dbUser = user;
      next();
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: "Internal server error during role verification",
      });
    }
  };
};

module.exports = { verifyToken, verifyRole };
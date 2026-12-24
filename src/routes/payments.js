const express = require("express");
const { ObjectId } = require("mongodb");
const { getDB } = require("../config/db");
const { verifyToken, verifyRole } = require("../middleware/auth");

const router = express.Router();

// SSLCommerz POST কলব্যাক সাধারণত application/x-www-form-urlencoded ফরম্যাটে পাঠায়
router.use(express.urlencoded({ extended: true }));

function getSSLConfig() {
  const storeId = (process.env.SSLC_STORE_ID || "").trim();
  const storePasswd = (process.env.SSLC_STORE_PASSWD || "").trim();
  const isLive = process.env.SSLC_IS_LIVE === "true";
  const apiBase = isLive
    ? "https://securepay.sslcommerz.com"
    : "https://sandbox.sslcommerz.com";
  const clientUrl = (
    process.env.CLIENT_URL || "https://caresync-client-gilt.vercel.app"
  )
    .trim()
    .replace(/\/+$/, "");
  const serverUrl = (
    process.env.SERVER_URL || "https://caresync-server-e06x.onrender.com"
  )
    .trim()
    .replace(/\/+$/, "");

  return { storeId, storePasswd, apiBase, clientUrl, serverUrl };
}

async function unlockSlot(db, slotId) {
  if (slotId && ObjectId.isValid(slotId)) {
    await db
      .collection("slots")
      .updateOne(
        { _id: new ObjectId(slotId) },
        { $set: { isBooked: false }, $unset: { bookedAt: "" } }
      );
  }
}

async function validateWithSSLCommerz(valId, config) {
  const query = new URLSearchParams({
    val_id: valId,
    store_id: config.storeId,
    store_passwd: config.storePasswd,
    v: "1",
    format: "json",
  });

  const response = await fetch(
    `${config.apiBase}/validator/api/validationserverAPI.php?${query.toString()}`
  );
  if (!response.ok) {
    throw new Error(`Validation API returned status ${response.status}`);
  }
  return response.json();
}

function isValidatedMatch(validationData, appointment) {
  const status = String(validationData?.status || "").toUpperCase();
  const validStatus = status === "VALID" || status === "VALIDATED";
  const tranMatches =
    String(validationData?.tran_id || "") === String(appointment.transactionId);
  const paidAmount = Number(
    validationData?.currency_amount || validationData?.amount || 0
  );
  const expectedAmount = Number(appointment.fee || 0);
  const amountMatches = Math.abs(paidAmount - expectedAmount) < 0.01;
  const currency = String(
    validationData?.currency_type || validationData?.currency || "BDT"
  ).toUpperCase();

  return validStatus && tranMatches && amountMatches && currency === "BDT";
}

function buildSuccessRedirect(clientUrl, appointment) {
  const timeRange = [appointment.startTime, appointment.endTime]
    .filter(Boolean)
    .join(" - ");
  const schedule = [appointment.date, timeRange].filter(Boolean).join(" • ");

  const params = new URLSearchParams({
    tranId: appointment.transactionId || "",
    amount: String(appointment.fee || 0),
    doctor: appointment.doctorName || "Specialist",
    appointmentId: appointment._id.toString(),
    schedule,
    date: appointment.date || "",
    startTime: appointment.startTime || "",
    endTime: appointment.endTime || "",
  });
  return `${clientUrl}/payment/success?${params.toString()}`;
}

// POST /api/payments/init — স্লট লক করে SSLCommerz Sandbox GatewayPageURL তৈরি করে
router.post("/init", verifyToken, verifyRole("patient"), async (req, res) => {
  const db = getDB();
  const config = getSSLConfig();

  if (!config.storeId || !config.storePasswd) {
    return res.status(500).json({
      success: false,
      message: "SSLCommerz credentials are not configured on the server.",
    });
  }

  let lockedSlot = null;
  let insertedAppointmentId = null;

  try {
    const {
      slotId,
      phone = "",
      symptoms = "",
      medicalHistory = "",
    } = req.body;

    if (!slotId || !ObjectId.isValid(slotId)) {
      return res.status(400).json({
        success: false,
        message: "Valid slotId is required",
      });
    }

    // Atomic update: Double-booking আটকানো
    lockedSlot = await db.collection("slots").findOneAndUpdate(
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

    const amount = Number(lockedSlot.fee || 0);
    if (amount <= 0) {
      await unlockSlot(db, lockedSlot._id.toString());
      return res.status(400).json({
        success: false,
        message: "Invalid consultation fee for online payment.",
      });
    }

    const customerPhone =
      String(phone || "").trim() || String(req.dbUser.phone || "").trim();

    const tranId = `CS-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)
      .toUpperCase()}`;

    const newAppointment = {
      slotId: lockedSlot._id.toString(),
      doctorId: lockedSlot.doctorId,
      doctorName: lockedSlot.doctorName,
      clinic: lockedSlot.clinic,
      specialty: lockedSlot.specialty,
      patientId: req.dbUser._id.toString(),
      patientName: req.dbUser.name,
      patientEmail: req.dbUser.email,
      patientPhone: customerPhone,
      date: lockedSlot.date,
      startTime: lockedSlot.startTime,
      endTime: lockedSlot.endTime,
      fee: amount,
      mode: lockedSlot.mode,
      symptoms,
      medicalHistory: String(medicalHistory || "").trim(),
      paymentMethod: "sslcommerz",
      paymentStatus: "unpaid", // SSLCommerz ভেরিফিকেশনের পর paid হবে
      status: "pending", // confirmed হবে ভেরিফিকেশনের পর
      transactionId: tranId,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const insertResult = await db
      .collection("appointments")
      .insertOne(newAppointment);
    insertedAppointmentId = insertResult.insertedId;

    const payload = new URLSearchParams({
      store_id: config.storeId,
      store_passwd: config.storePasswd,
      total_amount: amount.toFixed(2),
      currency: "BDT",
      tran_id: tranId,
      success_url: `${config.serverUrl}/api/payments/success`,
      fail_url: `${config.serverUrl}/api/payments/fail`,
      cancel_url: `${config.serverUrl}/api/payments/cancel`,
      ipn_url: `${config.serverUrl}/api/payments/ipn`,
      shipping_method: "NO",
      product_name: `Consultation - ${lockedSlot.doctorName || "Specialist"}`.slice(
        0,
        250
      ),
      product_category: "Healthcare",
      product_profile: "general",
      num_of_item: "1",
      cus_name: req.dbUser.name || "CareSync Patient",
      cus_email: req.dbUser.email || "patient@caresync.com",
      cus_add1: req.dbUser.location || "Dhaka",
      cus_city: "Dhaka",
      cus_postcode: "1207",
      cus_country: "Bangladesh",
      cus_phone: customerPhone || "01700000000",
      value_a: insertedAppointmentId.toString(),
      value_b: lockedSlot._id.toString(),
    });

    const sslRes = await fetch(`${config.apiBase}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: payload.toString(),
    });

    const sslData = await sslRes.json();

    if (
      !sslRes.ok ||
      sslData?.status !== "SUCCESS" ||
      !sslData?.GatewayPageURL
    ) {
      // পেমেন্ট সেশন তৈরি না হলে বুকিং মুছে স্লট আবার খুলে দাও
      await db
        .collection("appointments")
        .deleteOne({ _id: insertedAppointmentId });
      await unlockSlot(db, lockedSlot._id.toString());

      return res.status(502).json({
        success: false,
        message:
          sslData?.failedreason ||
          "Failed to initialize SSLCommerz payment session.",
      });
    }

    return res.status(200).json({
      success: true,
      GatewayPageURL: sslData.GatewayPageURL,
      transactionId: tranId,
      appointmentId: insertedAppointmentId.toString(),
    });
  } catch (error) {
    console.error("SSLCommerz Init Error:", error);
    if (insertedAppointmentId) {
      await db
        .collection("appointments")
        .deleteOne({ _id: insertedAppointmentId })
        .catch(() => {});
    }
    if (lockedSlot?._id) {
      await unlockSlot(db, lockedSlot._id.toString()).catch(() => {});
    }
    return res.status(500).json({
      success: false,
      message: "Failed to start payment session",
    });
  }
});

// POST /api/payments/success — SSLCommerz থেকে সফল পেমেন্টের কলব্যাক
router.post("/success", async (req, res) => {
  const config = getSSLConfig();
  const payload = Object.keys(req.body || {}).length ? req.body : req.query;
  const tranId = String(payload?.tran_id || "").trim();
  const valId = String(payload?.val_id || "").trim();

  if (!tranId) {
    return res.redirect(303, `${config.clientUrl}/doctors?payment=failed`);
  }

  try {
    const db = getDB();
    const appointment = await db
      .collection("appointments")
      .findOne({ transactionId: tranId });

    if (!appointment) {
      return res.redirect(
        303,
        `${config.clientUrl}/doctors?payment=failed&tranId=${encodeURIComponent(tranId)}`
      );
    }

    // আগে থেকেই IPN দিয়ে paid হয়ে থাকলে সরাসরি সাকসেস পেজে পাঠিয়ে দাও
    if (appointment.paymentStatus === "paid") {
      return res.redirect(303, buildSuccessRedirect(config.clientUrl, appointment));
    }

    if (!valId) {
      await db.collection("appointments").updateOne(
        { _id: appointment._id },
        {
          $set: {
            paymentStatus: "failed",
            status: "cancelled",
            updatedAt: new Date(),
          },
        }
      );
      await unlockSlot(db, appointment.slotId);
      return res.redirect(
        303,
        `${config.clientUrl}/doctors?payment=failed&tranId=${encodeURIComponent(tranId)}`
      );
    }

    const validationData = await validateWithSSLCommerz(valId, config);
    if (!isValidatedMatch(validationData, appointment)) {
      console.error("SSLCommerz Validation Mismatch:", { tranId, validationData });
      await db.collection("appointments").updateOne(
        { _id: appointment._id },
        {
          $set: {
            paymentStatus: "failed",
            status: "cancelled",
            updatedAt: new Date(),
          },
        }
      );
      await unlockSlot(db, appointment.slotId);
      return res.redirect(
        303,
        `${config.clientUrl}/doctors?payment=failed&tranId=${encodeURIComponent(tranId)}`
      );
    }

    await db.collection("appointments").updateOne(
      { _id: appointment._id },
      {
        $set: {
          paymentStatus: "paid",
          status: "confirmed",
          valId,
          bankTranId: validationData.bank_tran_id || payload?.bank_tran_id || "",
          cardType: validationData.card_type || payload?.card_type || "",
          riskLevel: validationData.risk_level || "0",
          paidAt: new Date(),
          updatedAt: new Date(),
        },
      }
    );

    return res.redirect(303, buildSuccessRedirect(config.clientUrl, appointment));
  } catch (error) {
    console.error("SSLCommerz Success Callback Error:", error);
    return res.redirect(
      303,
      `${config.clientUrl}/doctors?payment=failed&tranId=${encodeURIComponent(tranId)}`
    );
  }
});

// POST /api/payments/ipn — Server-to-Server Instant Payment Notification
router.post("/ipn", async (req, res) => {
  const config = getSSLConfig();
  const tranId = String(req.body?.tran_id || "").trim();
  const valId = String(req.body?.val_id || "").trim();

  if (!tranId || !valId) {
    return res
      .status(400)
      .json({ success: false, message: "Missing tran_id or val_id" });
  }

  try {
    const db = getDB();
    const appointment = await db
      .collection("appointments")
      .findOne({ transactionId: tranId });

    if (!appointment) {
      return res
        .status(404)
        .json({ success: false, message: "Appointment not found" });
    }

    if (appointment.paymentStatus === "paid") {
      return res
        .status(200)
        .json({ success: true, message: "Already validated" });
    }

    const validationData = await validateWithSSLCommerz(valId, config);
    if (!isValidatedMatch(validationData, appointment)) {
      return res
        .status(400)
        .json({ success: false, message: "Validation failed" });
    }

    await db.collection("appointments").updateOne(
      { _id: appointment._id },
      {
        $set: {
          paymentStatus: "paid",
          status: "confirmed",
          valId,
          bankTranId: validationData.bank_tran_id || req.body?.bank_tran_id || "",
          cardType: validationData.card_type || req.body?.card_type || "",
          riskLevel: validationData.risk_level || "0",
          paidAt: new Date(),
          updatedAt: new Date(),
        },
      }
    );

    return res.status(200).json({ success: true, message: "IPN validated" });
  } catch (error) {
    console.error("SSLCommerz IPN Error:", error);
    return res
      .status(500)
      .json({ success: false, message: "IPN processing error" });
  }
});

// POST /api/payments/fail — পেমেন্ট ফেইল করলে স্লট আনলক করে রিডাইরেক্ট
router.post("/fail", async (req, res) => {
  const config = getSSLConfig();
  const payload = Object.keys(req.body || {}).length ? req.body : req.query;
  const tranId = String(payload?.tran_id || "").trim();

  try {
    if (tranId) {
      const db = getDB();
      const appointment = await db
        .collection("appointments")
        .findOne({ transactionId: tranId });

      if (appointment && appointment.paymentStatus !== "paid") {
        await db.collection("appointments").updateOne(
          { _id: appointment._id },
          {
            $set: {
              paymentStatus: "failed",
              status: "cancelled",
              updatedAt: new Date(),
            },
          }
        );
        await unlockSlot(db, appointment.slotId);
      }
    }
  } catch (error) {
    console.error("SSLCommerz Fail Callback Error:", error);
  }

  return res.redirect(
    303,
    `${config.clientUrl}/doctors?payment=failed${
      tranId ? `&tranId=${encodeURIComponent(tranId)}` : ""
    }`
  );
});

// POST /api/payments/cancel — ইউজার পেমেন্ট ক্যান্সেল করলে স্লট আনলক করে রিডাইরেক্ট
router.post("/cancel", async (req, res) => {
  const config = getSSLConfig();
  const payload = Object.keys(req.body || {}).length ? req.body : req.query;
  const tranId = String(payload?.tran_id || "").trim();

  try {
    if (tranId) {
      const db = getDB();
      const appointment = await db
        .collection("appointments")
        .findOne({ transactionId: tranId });

      if (appointment && appointment.paymentStatus !== "paid") {
        await db.collection("appointments").updateOne(
          { _id: appointment._id },
          {
            $set: {
              paymentStatus: "cancelled",
              status: "cancelled",
              updatedAt: new Date(),
            },
          }
        );
        await unlockSlot(db, appointment.slotId);
      }
    }
  } catch (error) {
    console.error("SSLCommerz Cancel Callback Error:", error);
  }

  return res.redirect(
    303,
    `${config.clientUrl}/doctors?payment=cancelled${
      tranId ? `&tranId=${encodeURIComponent(tranId)}` : ""
    }`
  );
});

module.exports = router;
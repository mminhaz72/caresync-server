const express = require("express");
const { GoogleGenAI } = require("@google/genai");
const { getDB } = require("../config/db");

const router = express.Router();

// POST /api/ai/health-assistant — Gemini AI Symptom Checker & Doctor Recommender
router.post("/health-assistant", async (req, res) => {
  try {
    const { message = "" } = req.body;

    if (!message.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please describe your symptoms or health question.",
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    const isKeyConfigured = apiKey && apiKey !== "your_gemini_api_key";

    let aiReply = "";

    if (isKeyConfigured) {
      const ai = new GoogleGenAI({ apiKey });

      const prompt = `You are CareSync AI Health Assistant, a helpful and empathetic telehealth triage assistant in Bangladesh.
A patient says: "${message.trim()}"

Provide a clear, concise response with:
1. Possible general causes (non-diagnostic, reassuring tone).
2. Recommended medical specialty (choose from: General Medicine, Cardiology, Dermatology, Pediatrics, Neurology, Orthopedics, Gynecology, ENT).
3. Simple immediate home-care tips.
4. A brief reminder that this is not a substitute for an in-person or video consultation with a licensed doctor.

Keep the response well-formatted and under 180 words. If the user writes in Bengali, respond in Bengali; otherwise respond in English.`;

      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash-lite",
        contents: prompt,
      });

      aiReply = response.text;
    } else {
      // Fallback response if GEMINI_API_KEY is not added yet
      aiReply =
        "AI Health Assistant is almost ready! Please add a valid GEMINI_API_KEY in the server .env file to enable live Gemini responses. In the meantime, based on your query, we recommend consulting a General Medicine specialist or booking an online slot on CareSync.";
    }

    // ড্যাশবোর্ডে বা অ্যানালিটিক্সে হিস্ট্রি রাখার জন্য অপশনাল সেভ
    const db = getDB();
    await db.collection("ai_logs").insertOne({
      query: message.trim(),
      response: aiReply,
      createdAt: new Date(),
    });

    res.status(200).json({
      success: true,
      reply: aiReply,
      liveAI: Boolean(isKeyConfigured),
    });
  } catch (error) {
    console.error("AI Assistant Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to get response from CareSync AI Assistant.",
    });
  }
});

module.exports = router;
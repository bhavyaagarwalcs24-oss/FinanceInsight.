const path = require("path");
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { GoogleGenAI } = require("@google/genai");

const app = express();

app.use(cors());
app.use(express.json());
// Serve frontend files
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "../index.html"));
});

app.get("/style.css", (req, res) => {
    res.sendFile(path.join(__dirname, "../style.css"));
});

app.get("/script.js", (req, res) => {
    res.sendFile(path.join(__dirname, "../script.js"));
});

app.get("/transactions.json", (req, res) => {
    res.sendFile(path.join(__dirname, "../transactions.json"));
});
const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY
});

// Check backend
app.get("/", (req, res) => {
    res.send("FinanceInsight Backend is running!");
});

// Retry Gemini request
async function generateWithRetry(model, prompt) {
    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const response = await ai.models.generateContent({
                model: model,
                contents: prompt
            });

            return response.text;

        } catch (error) {
            const status = Number(error.status || error.code || 0);

            console.log(
                `Model ${model}, attempt ${attempt}, error: ${status}`
            );

            // Retry temporary errors only
            if (![429, 500, 502, 503, 504].includes(status)) {
                throw error;
            }

            if (attempt === 3) {
                throw error;
            }

            const delay = 1500 * Math.pow(2, attempt - 1);

            console.log(`Retrying after ${delay / 1000} seconds...`);

            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
}

// AI route
app.post("/ask-ai", async (req, res) => {
    try {
        const question = req.body.question;

        if (!question || !question.trim()) {
            return res.status(400).json({
                error: "Please enter a question."
            });
        }

        const prompt = `
You are FinanceInsight AI, a helpful personal finance assistant.

Answer the user's financial question in simple and clear language.

User question:
${question}

Keep the answer practical, clear and easy to understand.
Do not give dangerous or highly specific financial advice.
`;

        let answer;

        try {
            // Primary model
            answer = await generateWithRetry(
                "gemini-3.5-flash-lite",
                prompt
            );

        } catch (primaryError) {
            console.log("Primary model unavailable. Trying alternate model...");

            // Alternate model
            answer = await generateWithRetry(
                "gemini-3.8-flash",
                prompt
            );
        }

        res.json({
            answer: answer
        });

    } catch (error) {
        console.error("Gemini Error:", error);

        const status = Number(error.status || error.code || 500);

        res.status(
            [429, 500, 502, 503, 504].includes(status) ? status : 500
        ).json({
            error: "Gemini AI is temporarily unavailable. Please try again later."
        });
    }
});

// Start server
const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});

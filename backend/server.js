const path = require("path");
const fs = require("fs");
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
function getTransactionAnalysis() {
    const filePath = path.join(__dirname, "../transactions.json");

    const transactions = JSON.parse(
        fs.readFileSync(filePath, "utf8")
    );

    let income = 0;
    let expenses = 0;
    const categoryExpenses = {};

    transactions.forEach(t => {
        const amount = Number(t.amount) || 0;

        if (t.type === "credit") {
            income += amount;
        } else if (t.type === "debit") {
            expenses += amount;

            categoryExpenses[t.category] =
                (categoryExpenses[t.category] || 0) + amount;
        }
    });

    const unusualTransactions = transactions.filter(
        t => t.type === "debit" && Number(t.amount) > 10000
    );

    return {
        totalIncome: income,
        totalExpenses: expenses,
        savings: income - expenses,
        categoryExpenses,
        unusualTransactions,
        transactions
    };
}

// AI route
app.post("/ask-ai", async (req, res) => {
    try {
        const question = req.body.question;

        if (!question || typeof question !== "string" || !question.trim()) {
            return res.status(400).json({
                error: "Please enter a question."
            });
        }

        const analysis = getTransactionAnalysis();

        console.log("Finance Data:", analysis);

        const prompt = `
You are FinanceInsight AI, a personal finance assistant.

Here is the user's actual financial data:

Total Income: ₹${analysis.totalIncome}
Total Expenses: ₹${analysis.totalExpenses}
Savings: ₹${analysis.savings}

Expenses by Category:
${JSON.stringify(analysis.categoryExpenses, null, 2)}

Unusual Transactions above ₹10,000:
${JSON.stringify(analysis.unusualTransactions, null, 2)}

All Transactions:
${JSON.stringify(analysis.transactions, null, 2)}

User Question:
${question}

Instructions:
- Answer using the actual transaction data.
- Never invent amounts or transactions.
- Use Indian Rupees.
- Identify the highest spending category when relevant.
- Explain unusual transactions.
- Give simple and practical saving suggestions.
`;

        const answer = await generateWithRetry(
            "gemini-3.5-flash-lite",
            prompt
        );

        res.json({ answer });

    } catch (error) {
        console.error("Gemini Error:", error);

        res.status(500).json({
            error: "FinanceInsight AI is temporarily unavailable. Please try again."
        });
    }
});


// Start server
const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});

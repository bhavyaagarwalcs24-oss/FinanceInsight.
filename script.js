let transactions = [];
let anomalies = [];
let spendingChart = null;
let categoryChart = null;

// ---------- Helpers ----------
function formatCurrency(amount) {
    return "₹" + Number(amount || 0).toLocaleString("en-IN");
}

function normalizeType(type) {
    const value = String(type || "").trim().toLowerCase();
    if (value === "credit" || value === "income") return "credit";
    if (value === "debit" || value === "expense") return "debit";
    return value;
}

function normalizeTransaction(t) {
    return {
        date: String(t.date || "").trim(),
        description: String(t.description || "").trim(),
        category: String(t.category || "").trim(),
        type: normalizeType(t.type),
        amount: Number(String(t.amount ?? "").replace(/,/g, "").trim())
    };
}

// ---------- Load default JSON ----------
async function loadTransactions() {
    try {
        const response = await fetch("transactions.json");
        if (!response.ok) throw new Error("Could not load transactions.json");

        const data = await response.json();
        if (!Array.isArray(data)) throw new Error("transactions.json must contain an array");

        transactions = data.map(normalizeTransaction);
    } catch (error) {
        console.error("Default data load error:", error);
        transactions = [];
    }

    processTransactions();
}

// ---------- Refresh dashboard ----------
function processTransactions() {
    calculateSummary();
    detectAnomalies();
    displayFilteredTransactions(transactions);
    generateInsights();
    createCharts();
}

function calculateSummary() {
    let income = 0;
    let expense = 0;

    transactions.forEach(t => {
        if (normalizeType(t.type) === "credit") income += Number(t.amount) || 0;
        if (normalizeType(t.type) === "debit") expense += Number(t.amount) || 0;
    });

    document.getElementById("totalIncome").innerText = formatCurrency(income);
    document.getElementById("totalExpense").innerText = formatCurrency(expense);
    document.getElementById("totalSavings").innerText = formatCurrency(income - expense);
}

// ---------- Unusual transaction detection ----------
function detectAnomalies() {
    const LIMIT = 10000;

    anomalies = transactions.filter(t => {
        return normalizeType(t.type) === "debit" &&
               Number(t.amount) > LIMIT;
    });

    document.getElementById("anomalyCount").innerText =
        String(anomalies.length);

    displayAnomalies();
}
function displayAnomalies() {
    const container = document.getElementById("anomalyContainer");
    if (!container) return;

    container.innerHTML = "";

    if (anomalies.length === 0) {
        container.innerHTML = '<p class="no-anomaly">No unusual transactions detected.</p>';
        return;
    }

    anomalies.forEach(t => {
        const item = document.createElement("div");
        item.className = "anomaly-item";

        const heading = document.createElement("h3");
        heading.textContent = "🚨 " + t.description;

        const category = document.createElement("p");
        category.textContent = "Category: " + t.category;

        const amount = document.createElement("div");
        amount.className = "anomaly-amount";
        amount.textContent = formatCurrency(t.amount);

        const note = document.createElement("p");
        note.textContent = "This transaction is unusually high compared with your other expenses.";

        item.append(heading, category, amount, note);
        container.appendChild(item);
    });
}

// ---------- Transactions table ----------
function displayFilteredTransactions(list = transactions) {
    const table = document.getElementById("transactionTable");
    if (!table) return;

    table.innerHTML = "";

    list.forEach(t => {
        const row = document.createElement("tr");
        const unusual = anomalies.some(a =>
            a.date === t.date &&
            a.description === t.description &&
            Number(a.amount) === Number(t.amount)
        );

        const values = [
            t.date,
            t.description,
            t.category,
            normalizeType(t.type) === "credit" ? "Income" : "Expense",
            formatCurrency(t.amount),
            unusual ? "🚨 Unusual" : "✓ Normal"
        ];

        values.forEach((value, index) => {
            const cell = document.createElement("td");
            cell.textContent = value;
            if (index === 5) cell.className = unusual ? "status-anomaly" : "status-normal";
            row.appendChild(cell);
        });

        table.appendChild(row);
    });
}
// ---------- Search and filters ----------
function applyFilters() {
    const search = document.getElementById("searchInput").value.trim().toLowerCase();
    const category = document.getElementById("categoryFilter").value;
    const selectedDate = document.getElementById("dateFilter").value;

    const filtered = transactions.filter(t => {
        const matchesSearch =
            t.description.toLowerCase().includes(search) ||
            t.category.toLowerCase().includes(search);

        const matchesCategory = category === "all" || t.category === category;

        // Convert dd-mm-yyyy to yyyy-mm-dd for comparison with date input.
        const parts = t.date.split("-");
        const normalizedDate = parts.length === 3 && parts[0].length === 2
            ? `${parts[2]}-${parts[1]}-${parts[0]}`
            : t.date;

        const matchesDate = !selectedDate || normalizedDate === selectedDate;
        return matchesSearch && matchesCategory && matchesDate;
    });

    displayFilteredTransactions(filtered);
}

document.getElementById("searchInput").addEventListener("input", applyFilters);
document.getElementById("categoryFilter").addEventListener("change", applyFilters);
document.getElementById("dateFilter").addEventListener("change", applyFilters);

document.getElementById("clearFilters").addEventListener("click", () => {
    document.getElementById("searchInput").value = "";
    document.getElementById("categoryFilter").value = "all";
    document.getElementById("dateFilter").value = "";
    displayFilteredTransactions(transactions);
});

// ---------- Financial insights ----------
function generateInsights() {
    const container = document.getElementById("insightContainer");
    if (!container) return;

    const expenses = transactions.filter(t => normalizeType(t.type) === "debit");

    if (expenses.length === 0) {
        container.innerHTML = '<div class="insight"><span>💡</span><p>Upload transactions to see your financial insights.</p></div>';
        return;
    }

    const totals = {};
    expenses.forEach(t => {
        const category = t.category || "Other";
        totals[category] = (totals[category] || 0) + (Number(t.amount) || 0);
    });

    const highestCategory = Object.keys(totals).reduce((best, category) =>
        totals[category] > totals[best] ? category : best
    );

    container.innerHTML = `
        <div class="insight">
            <span>💡</span>
            <p>Your highest spending category is <strong>${highestCategory}</strong>
            with <strong>${formatCurrency(totals[highestCategory])}</strong>.</p>
        </div>
        <div class="insight">
            <span>🚨</span>
            <p>We detected <strong>${anomalies.length}</strong> unusual transaction(s).</p>
        </div>
    `;
}

// ---------- Charts ----------
function createCharts() {
    if (typeof Chart === "undefined") {
        console.error("Chart.js is not loaded. Check the Chart.js script tag in index.html.");
        return;
    }
    createSpendingChart();
    createCategoryChart();
}

function createSpendingChart() {
    const canvas = document.getElementById("spendingChart");
    if (!canvas) return;

    const expenses = transactions.filter(t => normalizeType(t.type) === "debit");
    if (spendingChart) spendingChart.destroy();

    spendingChart = new Chart(canvas, {
        type: "line",
        data: {
            labels: expenses.map(t => t.date),
            datasets: [{
                label: "Spending",
                data: expenses.map(t => Number(t.amount) || 0),
                tension: 0.4,
                fill: false
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
}


function createCategoryChart() {
    const canvas = document.getElementById("categoryChart");
    if (!canvas) return;

    // Store category-wise expenses
    const totals = {};

    transactions
        .filter(t => normalizeType(t.type) === "debit")
        .forEach(t => {
            const category = t.category || "Other";
            totals[category] = (totals[category] || 0) + (Number(t.amount) || 0);
        });

    if (categoryChart) {
        categoryChart.destroy();
    }

    categoryChart = new Chart(canvas, {
        type: "doughnut",
        data: {
            labels: Object.keys(totals),
            datasets: [{
                data: Object.values(totals)
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
}

// ---------- CSV import ----------
function parseCSVLine(line) {
    const result = [];
    let value = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (char === '"') {
            if (inQuotes && line[i + 1] === '"') {
                value += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (char === "," && !inQuotes) {
            result.push(value.trim());
            value = "";
        } else {
            value += char;
        }
    }

    result.push(value.trim());
    return result;
}

function importCSVText(csvText) {
    const text = csvText.replace(/^\uFEFF/, "").trim();
    if (!text) throw new Error("The CSV file is empty.");

        const lines = text.split(/\r?\n/).filter(line => line.trim() !== "");
    const headers = parseCSVLine(lines[0]).map(h => h.trim().toLowerCase());
    const required = ["date", "description", "category", "type", "amount"];

    const missing = required.filter(h => !headers.includes(h));
    if (missing.length) {
        throw new Error("Missing columns: " + missing.join(", ") +
            ". Required columns: date, description, category, type, amount.");
    }

    const index = {};
    required.forEach(h => index[h] = headers.indexOf(h));

    const imported = [];

    for (let i = 1; i < lines.length; i++) {
        const values = parseCSVLine(lines[i]);
        if (values.length < headers.length) continue;

        const t = normalizeTransaction({
            date: values[index.date],
            description: values[index.description],
            category: values[index.category],
            type: values[index.type],
            amount: values[index.amount]
        });

        if (
            t.date &&
            t.description &&
            t.category &&
            ["credit", "debit"].includes(t.type) &&
            Number.isFinite(t.amount)
        ) {
            imported.push(t);
        } else {
            console.warn("Skipping invalid CSV row:", i + 1, values);
        }
    }

    if (imported.length === 0) {
        throw new Error("No valid transactions found. Check the CSV headings and rows.");
    }

    return imported;
}

document.getElementById("csvFile").addEventListener("change", function (event) {
    const file = event.target.files[0];
    if (!file) return;

    document.getElementById("fileName").innerText = file.name;

    if (!file.name.toLowerCase().endsWith(".csv")) {
        alert("Please select a .csv file.");
        event.target.value = "";
        return;
    }

    const reader = new FileReader();

    reader.onload = function (e) {
        try {
            const imported = importCSVText(e.target.result);
            transactions = imported;
            processTransactions();

            alert("CSV imported successfully! " + transactions.length + " transactions loaded.");
        } catch (error) {
            console.error("CSV import error:", error);
            alert("CSV import failed: " + error.message);
            document.getElementById("fileName").innerText = "No file selected";
            event.target.value = "";
        }
    };

    reader.onerror = function () {
        alert("Could not read the selected file. Please try again.");
    };

    reader.readAsText(file);
});

// ---------- Gemini AI assistant ----------
document.getElementById("askAiButton").addEventListener("click", async function () {
    const question = document.getElementById("aiQuestion").value.trim();
    const output = document.getElementById("aiResponse");

    if (!question) {
        output.innerText = "Please ask me something about your finances.";
        return;
    }

    output.innerText = "🤖 Thinking...";

    try {
        const result = await fetch("http://localhost:3000/ask-ai", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question })
        });

        const data = await result.json();
        if (!result.ok) throw new Error(data.error || "AI request failed.");

        output.innerText = data.answer || "Gemini returned an empty response.";
    } catch (error) {
        console.error("Gemini AI error:", error);
        output.innerText = "❌ AI response nahi aa raha. Check that the backend server is running.";
    }
});

document.getElementById("aiQuestion").addEventListener("keydown", function (event) {
    if (event.key === "Enter") document.getElementById("askAiButton").click();
});

// ---------- Start ----------
loadTransactions();

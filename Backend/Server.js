import express from "express";
import cors from "cors";
import pkg from "pg";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

// Load .env from project root (parent of Backend)
dotenv.config({ path: path.join(process.cwd(), ".env") });

const { Pool } = pkg;

const app = express();
app.use(cors());
app.use(express.json());

// Database connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Test connection on startup
pool.query("SELECT NOW()", (err, res) => {
  if (err) {
    console.error("❌ Database connection failed:", err.message);
  } else {
    console.log("✓ Database connected:", res.rows[0]);
  }
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Serve static frontend build
const buildFolder = path.join(__dirname, "..", "dist", "zaprintowana", "browser");
app.use(express.static(buildFolder));

// -- existing API routes --

// test połączenia
app.get("/api/test-db", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.json({ status: "ok", time: result.rows[0] });
  } catch (err) {
    console.error("test-db error:", err);
    res.status(500).json({ error: String(err) });
  }
});

// pobierz wszystkie produkty
app.get("/api/products", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM products ORDER BY created_at DESC");
    res.json(result.rows);
  } catch (err) {
    console.error("/api/products error:", err);
    res.status(500).json({ error: String(err) });
  }
});

// złożenie zamówienia
app.post("/api/order", async (req, res) => {
  const { email, items } = req.body;
  try {
    let total = items.reduce((acc, item) => acc + item.price * item.quantity, 0);

    const order = await pool.query(
      "INSERT INTO orders (id, user_id, total_price, created_at, updated_at) VALUES ($1, $2, $3, NOW(), NOW()) RETURNING id",
      [require("crypto").randomUUID(), email, total]
    );

    for (const item of items) {
      await pool.query(
        "INSERT INTO order_items (id, order_id, product_id, quantity, price, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,NOW(),NOW())",
        [require("crypto").randomUUID(), order.rows[0].id, item.id, item.quantity, item.price]
      );
    }

    res.json({ status: "ok", orderId: order.rows[0].id });
  } catch (err) {
    console.error("/api/order error:", err);
    res.status(500).json({ error: String(err) });
  }
});

// Fallback: serve index.html for SPA routes (use app.use, not app.get)
app.use((req, res) => {
  const indexHtml = path.join(buildFolder, "index.html");
  res.sendFile(indexHtml, (err) => {
    if (err) {
      console.error("Failed to send index.html:", err);
      res.status(404).send("Not found");
    }
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n✓ Backend running on http://localhost:${PORT}`);
  console.log(`✓ Serving frontend from: ${buildFolder}`);
});


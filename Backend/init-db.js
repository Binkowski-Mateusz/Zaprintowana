import fs from "fs/promises";
import { fileURLToPath } from "url";
import path from "path";
import pkg from "pg";
import dotenv from "dotenv";
import crypto from "crypto";

dotenv.config();
console.log("DEBUG: DATABASE_URL =", process.env.DATABASE_URL);

const { Pool } = pkg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const initSql = `
-- Create enum types if they don't exist
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_status') THEN
    CREATE TYPE order_status AS ENUM ('PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'product_category') THEN
    CREATE TYPE product_category AS ENUM ('WEDDING', 'BIRTHDAY', 'ANNIVERSARY', 'BABY', 'CHRISTMAS', 'VALENTINE', 'OTHER');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'product_style') THEN
    CREATE TYPE product_style AS ENUM ('DIGITAL', 'PRINT', 'BOTH');
  END IF;
END$$;

-- Create products table
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  style product_style,
  category product_category,
  color TEXT,
  size TEXT,
  material TEXT,
  price DOUBLE PRECISION NOT NULL,
  image_url TEXT,
  in_stock BOOLEAN NOT NULL DEFAULT TRUE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Create orders table
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  status order_status NOT NULL DEFAULT 'PENDING',
  total_price DOUBLE PRECISION NOT NULL,
  payment_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Create order_items table
CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  price DOUBLE PRECISION NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
`;

// sample products to insert
const sampleProducts = [
  {
    name: "Classic Wedding Invite",
    description: "Elegant wedding invitation with floral design.",
    price: 2.5,
    image_url: "products/wedding-invite.jpg",
    category: "WEDDING",
    style: "PRINT",
    color: "Ivory",
    featured: true,
  },
  {
    name: "Birthday Party Card",
    description: "Colorful birthday card with balloons.",
    price: 1.2,
    image_url: "products/birthday-card.jpg",
    category: "BIRTHDAY",
    style: "DIGITAL",
    color: "Multicolor",
    featured: false,
  },
  {
    name: "Anniversary Thank You",
    description: "Thank you card for anniversary guests.",
    price: 1.8,
    image_url: "products/anniversary-thankyou.jpg",
    category: "ANNIVERSARY",
    style: "BOTH",
    color: "Gold",
    featured: false,
  },
  {
    name: "Baby Shower Invite",
    description: "Cute baby shower invitation with animals.",
    price: 2.0,
    image_url: "products/baby-shower.jpg",
    category: "BABY",
    style: "PRINT",
    color: "Blue",
    featured: false,
  },
  {
    name: "Christmas Holiday Card",
    description: "Traditional Christmas card with festive design.",
    price: 1.5,
    image_url: "products/christmas-card.jpg",
    category: "CHRISTMAS",
    style: "PRINT",
    color: "Red",
    featured: true,
  },
];

async function run() {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const sqlPath = path.join(__dirname, "init-db.sql");

  const client = await pool.connect();
  try {
    console.log("Initializing database schema...");
    await client.query("BEGIN");
    await client.query(initSql);
    await client.query("COMMIT");
    console.log("Schema ready.");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Schema initialization failed:", err);
    client.release();
    process.exit(1);
  }

  // Insert sample products (skip if same name exists)
  let created = 0;
  let skipped = 0;
  let failed = 0;

  try {
    await client.query("BEGIN");
    for (const p of sampleProducts) {
      try {
        const check = await client.query("SELECT id FROM products WHERE name = $1 LIMIT 1", [p.name]);
        if (check.rowCount > 0) {
          skipped++;
          continue;
        }
        const id = crypto.randomUUID();
        const insertSql = `
          INSERT INTO products
            (id, name, description, price, image_url, category, style, color, in_stock, featured, created_at, updated_at)
          VALUES
            ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),NOW())
        `;
        const values = [
          id,
          p.name,
          p.description ?? null,
          p.price,
          p.image_url ?? null,
          p.category ?? null,
          p.style ?? null,
          p.color ?? null,
          true,
          !!p.featured,
        ];
        await client.query(insertSql, values);
        created++;
      } catch (innerErr) {
        console.error("Insert failed for", p.name, innerErr);
        failed++;
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Seeding transaction failed:", err);
    client.release();
    process.exit(1);
  } finally {
    client.release();
  }

  console.log(`Seed summary: created=${created}, skipped=${skipped}, failed=${failed}`);
  await pool.end();
}

run().catch((e) => {
  console.error("Fatal error:", e);
  process.exit(1);
});

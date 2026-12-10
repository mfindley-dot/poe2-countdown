const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");

const PORT = Number(process.env.PORT || 8787);
const DATABASE_URL = process.env.DATABASE_URL;
const GUILD_WRITE_KEY = process.env.GUILD_WRITE_KEY;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";

if (!DATABASE_URL || !GUILD_WRITE_KEY) {
  console.error("Missing required environment variables: DATABASE_URL and GUILD_WRITE_KEY");
  process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL });
const app = express();

app.use(cors({ origin: ALLOWED_ORIGIN === "*" ? true : ALLOWED_ORIGIN.split(",") }));
app.use(express.json({ limit: "6mb" }));

function requireWriteKey(req, res, next) {
  const provided = req.header("X-Guild-Write-Key") || "";
  if (provided !== GUILD_WRITE_KEY) {
    return res.status(401).json({ error: "Unauthorized write key." });
  }
  return next();
}

app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get("/api/kv", async (_req, res) => {
  try {
    const result = await pool.query(
      "SELECT name, data, updated_at FROM guild_kv WHERE name <> '__GEMINI_API_KEY__' ORDER BY updated_at DESC"
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/kv/:name", async (req, res) => {
  try {
    if (req.params.name === "__GEMINI_API_KEY__") {
      return res.status(403).json({ error: "Restricted key." });
    }
    const result = await pool.query("SELECT name, data, updated_at FROM guild_kv WHERE name = $1", [
      req.params.name
    ]);
    if (result.rows.length === 0) return res.status(404).json({ error: "Not found" });
    return res.json(result.rows[0]);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.put("/api/kv/:name", requireWriteKey, async (req, res) => {
  try {
    const payload = req.body && req.body.data !== undefined ? req.body.data : req.body;
    await pool.query(
      `INSERT INTO guild_kv (name, data, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (name)
       DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
      [req.params.name, JSON.stringify(payload || {})]
    );
    res.json({ ok: true, name: req.params.name });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete("/api/kv", requireWriteKey, async (req, res) => {
  try {
    const prefix = String(req.query.prefix || "");
    if (!prefix || prefix.length < 3) {
      return res.status(400).json({ error: "Valid prefix (>= 3 chars) required." });
    }
    const result = await pool.query("DELETE FROM guild_kv WHERE name LIKE $1", [`${prefix}%`]);
    return res.json({ ok: true, deleted: result.rowCount });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`GLG Guild Hall REST adapter listening on port ${PORT}`);
});

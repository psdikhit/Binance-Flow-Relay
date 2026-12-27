import express from "express";

const app = express();
const PORT = process.env.PORT || 3000;

const ENDPOINTS = [
  "https://api.binance.com",
  "https://api1.binance.com",
  "https://api2.binance.com",
  "https://api3.binance.com",
  "https://data-api.binance.vision"
];

const ALLOWED_SYMBOLS = new Set(["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "ZECUSDT"]);

async function fetchFromBinance(path) {
  let lastErr = "unknown";
  for (const base of ENDPOINTS) {
    try {
      const res = await fetch(`${base}${path}`, {
        headers: {
          "User-Agent": "Mozilla/5.0",
          "Accept": "application/json"
        }
      });
      if (res.ok) return await res.json();
      lastErr = `HTTP ${res.status} (${base})`;
    } catch (e) {
      lastErr = e.message;
    }
  }
  throw new Error(lastErr);
}

app.get("/health", (req, res) => {
  res.json({ ok: true });
});
app.get("/", (req, res) => {
  res.json({ ok: true, service: "binance-flow-relay" });
});
app.get("/snapshot", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "").toUpperCase();
    const largeUsdt = Number(req.query.largeUsdt || 50000);
    const bufferPct = Number(req.query.bufferPct || 2.0);

    if (!ALLOWED_SYMBOLS.has(symbol)) {
      return res.status(400).json({ error: "Unsupported symbol" });
    }

    const [tradesData, klinesData] = await Promise.all([
      fetchFromBinance(`/api/v3/aggTrades?symbol=${symbol}&limit=1000`),
      fetchFromBinance(`/api/v3/klines?symbol=${symbol}&interval=4h&limit=12`)
    ]);

    let netDelta = 0;
    for (const t of tradesData) {
      const notional = parseFloat(t.p) * parseFloat(t.q);
      if (notional >= largeUsdt) {
        netDelta += t.m ? -notional : notional;
      }
    }

    const closePrice = parseFloat(klinesData[klinesData.length - 1][4]);
    const prevLows = klinesData.slice(0, -1).map((c) => parseFloat(c[3]));
    const support = Math.min(...prevLows);
    const nearSupport = closePrice <= support * (1 + bufferPct / 100);

    res.json({
      symbol,
      price: closePrice,
      support,
      nearSupport,
      netDelta
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Relay running on port ${PORT}`);
});

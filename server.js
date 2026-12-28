import express from "express";

const app = express();
const PORT = process.env.PORT || 3000;

const BINANCE_HOSTS = [
  "https://data-api.binance.vision",
  "https://api1.binance.com",
  "https://api2.binance.com",
  "https://api3.binance.com",
  "https://api4.binance.com",
  "https://api.binance.com"
];

async function fetchBinanceJson(path) {
  let lastError = null;
  for (const host of BINANCE_HOSTS) {
    try {
      const res = await fetch(`${host}${path}`, {
        headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" }
      });
      if (res.status === 451 || res.status === 403) {
        lastError = new Error(`HTTP ${res.status} from ${host}`);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} from ${host}`);
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("All Binance hosts failed");
}

app.get("/", (req, res) => res.json({ ok: true, service: "binance-flow-relay" }));
app.get("/health", (req, res) => res.json({ ok: true }));

app.get("/snapshot", async (req, res) => {
  try {
    const symbol = (req.query.symbol || "BTCUSDT").toUpperCase();
    const largeUsdt = Number(req.query.largeUsdt || 50000);
    const bufferPct = Number(req.query.bufferPct || 2.0);

    const klines = await fetchBinanceJson(`/api/v3/klines?symbol=${symbol}&interval=1h&limit=48`);
    const lows = klines.map((k) => Number(k[3]));
    const highs = klines.map((k) => Number(k[2]));
    const price = Number(klines[klines.length - 1][4]);

    const support = Math.min(...lows);
    const resistance = Math.max(...highs);
    const nearSupport = price <= support * (1 + bufferPct / 100);
    const nearResistance = price >= resistance * (1 - bufferPct / 100);

    const trades = await fetchBinanceJson(`/api/v3/aggTrades?symbol=${symbol}&limit=500`);
    let buyVol = 0;
    let sellVol = 0;
    for (const t of trades) {
      const usdtVal = Number(t.p) * Number(t.q);
      if (usdtVal >= largeUsdt) {
        if (t.m) sellVol += usdtVal;
        else buyVol += usdtVal;
      }
    }

    res.json({
      symbol,
      price,
      support,
      resistance,
      nearSupport,
      nearResistance,
      netDelta: Math.round(buyVol - sellVol)
    });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`Relay running on port ${PORT}`));

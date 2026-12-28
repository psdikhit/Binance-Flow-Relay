const express = require("express");
const app = express();

const PORT = process.env.PORT || 3000;
const BINANCE_BASE = "https://api.binance.com";

app.get("/", (req, res) => {
  res.json({ ok: true, service: "binance-flow-relay" });
});

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

app.get("/snapshot", async (req, res) => {
  try {
    const symbol = (req.query.symbol || "BTCUSDT").toUpperCase();
    const largeUsdt = Number(req.query.largeUsdt || 50000);
    const bufferPct = Number(req.query.bufferPct || 2.0);

    // 1. Fetch recent 1h klines to calculate simple Support & Resistance (last 48 candles)
    const klinesRes = await fetch(
      `${BINANCE_BASE}/api/v3/klines?symbol=${symbol}&interval=1h&limit=48`
    );
    if (!klinesRes.ok) {
      throw new Error(`Binance klines HTTP ${klinesRes.status}`);
    }
    const klines = await klinesRes.json();

    const lows = klines.map((k) => Number(k[3]));
    const highs = klines.map((k) => Number(k[2]));
    const price = Number(klines[klines.length - 1][4]);

    const support = Math.min(...lows);
    const resistance = Math.max(...highs);

    const nearSupport = price <= support * (1 + bufferPct / 100);
    const nearResistance = price >= resistance * (1 - bufferPct / 100);

    // 2. Fetch recent aggregate trades to compute large-order netDelta
    const tradesRes = await fetch(
      `${BINANCE_BASE}/api/v3/aggTrades?symbol=${symbol}&limit=500`
    );
    if (!tradesRes.ok) {
      throw new Error(`Binance aggTrades HTTP ${tradesRes.status}`);
    }
    const trades = await tradesRes.json();

    let buyVol = 0;
    let sellVol = 0;
    for (const t of trades) {
      const usdtVal = Number(t.p) * Number(t.q);
      if (usdtVal >= largeUsdt) {
        if (t.m) {
          sellVol += usdtVal; // buyer is maker -> market sell
        } else {
          buyVol += usdtVal; // market buy
        }
      }
    }

    const netDelta = Math.round(buyVol - sellVol);

    res.json({
      symbol,
      price,
      support,
      resistance,
      nearSupport,
      nearResistance,
      netDelta
    });
  } catch (err) {
    console.error("Snapshot error:", err.message);
    res.status(502).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`Relay running on port ${PORT}`);
});

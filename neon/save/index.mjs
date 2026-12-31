// Neon Function between the game and the database, so no credentials reach the browser.
// POST {code, start?, runs, buys?} -> progress. Without `start` an unknown code gives 404.
import PRICES from './prices.json' with { type: 'json' };

const CODE = /^[2-9A-HJ-NP-Z]{8}$/;
const ID = /^[0-9a-f]{32}$/;
const MAX_SCORE = 1e7;
const MAX_LEVEL = 99;

const reply = (status, body) =>
  Response.json(body, { status, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
/** Turns "item at this level" into a priced purchase; the price never comes from the browser. */
const price = (b) => (b && Object.hasOwn(PRICES, b.item) && Number.isInteger(b.level) && PRICES[b.item][b.level - 1]) || 0;
const amount = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

function parse(text) {
  const { code, start = null, runs = [], buys = [] } = JSON.parse(text);
  if (typeof code !== 'string' || !CODE.test(code) || !Array.isArray(runs) || runs.length > 50) return null;
  if (!Array.isArray(buys) || buys.length > 50 || !buys.every(price)) return null;
  if (start && !(amount(start.cash, 1e9) && amount(start.time, MAX_SCORE) && amount(start.endless, MAX_SCORE))) return null;
  if (start && !amount(start.level ?? 1, MAX_LEVEL)) return null;
  if (start?.upgrades && !Object.entries(start.upgrades).every(([item, level]) => price({ item, level }))) return null;
  if (!runs.every((r) => r && ID.test(r.id) && ['time', 'endless', 'levels'].includes(r.mode) && amount(r.score, MAX_SCORE) && amount(r.level ?? 0, MAX_LEVEL))) return null;
  return [code, start && JSON.stringify(start), JSON.stringify(runs), JSON.stringify(buys.map((b) => ({ item: b.item, level: b.level, price: price(b) })))];
}

export default async function handler(request) {
  if (request.method !== 'POST') return reply(405, { error: 'method' });
  let params = null;
  try {
    const text = await request.text();
    if (text.length < 10_000) params = parse(text);
  } catch {
    /* handled below */
  }
  if (!params) return reply(400, { error: 'invalid' });

  // Neon's SQL-over-HTTP endpoint, the same one its serverless driver uses
  const db = process.env.DATABASE_URL;
  const res = await fetch(`https://${new URL(db).hostname}/sql`, {
    method: 'POST',
    headers: { 'Neon-Connection-String': db },
    body: JSON.stringify({ query: 'select sync_progress($1, $2::jsonb, $3::jsonb, $4::jsonb)::text as progress', params }),
  });
  if (!res.ok) {
    console.error('database', res.status, await res.text());
    return reply(503, { error: 'database' });
  }
  const progress = (await res.json()).rows[0].progress;
  return progress ? reply(200, JSON.parse(progress)) : reply(404, { error: 'unknown' });
}

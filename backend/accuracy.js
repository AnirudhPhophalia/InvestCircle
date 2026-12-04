// Accuracy evaluation service using Gemini API and online data verification.

function extractJson(rawText) {
  let cleaned = rawText.trim()
  // Strip code block markers if present
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  } else {
    // Try to find JSON substring
    const match = cleaned.match(/\{[\s\S]*\}/)
    if (match) cleaned = match[0]
  }
  return JSON.parse(cleaned)
}

// Yahoo symbols for the Indian demo tickers; US tickers are used as-is.
const YAHOO_SYMBOL = { TCS: 'TCS.NS', RELIANCE: 'RELIANCE.NS', HDFCBANK: 'HDFCBANK.NS' }

// Real closing prices from the day of the call to today, so the verdict rests on
// what the stock actually did — not on the model's memory (or a search quota).
async function priceMove(ticker, since) {
  const symbol = YAHOO_SYMBOL[ticker] || ticker
  const from = Math.floor(new Date(since).getTime() / 1000) - 86400
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${from}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    )
    const result = (await res.json()).chart?.result?.[0]
    const closes = (result?.indicators?.quote?.[0]?.close || [])
      .map((close, i) => ({ close, day: new Date(result.timestamp[i] * 1000).toISOString().slice(0, 10) }))
      .filter((c) => c.close != null)
    if (closes.length < 2) return null
    const first = closes[0]
    const last = closes[closes.length - 1]
    const pct = ((last.close - first.close) / first.close) * 100
    return `${ticker}: ${first.close.toFixed(2)} on ${first.day} -> ${last.close.toFixed(2)} on ${last.day} (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`
  } catch {
    return null
  }
}

async function priceLines(tickers, since) {
  const list = String(tickers || '').split(',').map((t) => t.trim().toUpperCase()).filter(Boolean)
  const lines = (await Promise.all(list.map((t) => priceMove(t, since)))).filter(Boolean)
  return lines.length ? `\nActual price move since this was written: ${lines.join('; ')}` : ''
}

async function callGeminiApi({ apiKey, prompt, model, useSearch }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`
  const body = {
    contents: [
      {
        parts: [{ text: prompt }],
      },
    ],
  }

  if (useSearch) {
    body.tools = [{ googleSearch: {} }]
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  const data = await res.json()
  if (!res.ok) {
    const errorMsg = data?.error?.message || `Gemini API returned status ${res.status}`
    const errorObj = new Error(errorMsg)
    errorObj.status = res.status
    errorObj.data = data
    throw errorObj
  }

  return data
}

export async function evaluateAccuracyWithGemini({ posts = [], comments = [], apiKey }) {
  if (!apiKey) {
    throw new Error('Gemini API key is required')
  }

  if (posts.length === 0 && comments.length === 0) {
    return {
      accuracy: null,
      hits: 0,
      misses: 0,
      neutral: 0,
      totalScored: 0,
      totalEvaluated: 0,
      evaluations: [],
      message: 'No discussion posts or comments available to evaluate.',
      evaluatedAt: new Date().toISOString(),
    }
  }

  const contentItems = (
    await Promise.all([
      ...posts.map(
        async (p, i) =>
          `[Post #${i + 1}] ID: post_${p.id}\nTitle: ${p.title}\nTickers: ${p.tickers || 'N/A'}\nCreated At: ${p.created_at || 'Recent'}\nPost Body: ${p.body}${await priceLines(p.tickers, p.created_at)}`
      ),
      ...comments.map(
        async (c, i) =>
          `[Comment #${i + 1}] ID: comment_${c.id}\nUnder Discussion: "${c.post_title || 'Market Discussion'}" (Tickers: ${c.tickers || 'N/A'})\nCreated At: ${c.created_at || 'Recent'}\nComment Body: ${c.body}${await priceLines(c.tickers, c.created_at)}`
      ),
    ])
  ).join('\n\n---\n\n')

  const prompt = `You are a professional financial research accuracy evaluator for InvestCircle.
Your task is to analyze user posts and comments in stock discussions and evaluate their historical ACCURACY based on their sentiment, directional thesis, or factual claims verified against real-world online market data, stock performance, and financial reports.

Accuracy formula:
Accuracy % = (Hits / (Hits + Misses)) * 100
(Neutral or pure non-market discussion items are excluded from the hit/miss denominator).

Rules for evaluation:
1. "HIT":
   - Bullish sentiment (buy call, positive outlook, breakout expected, price target above market) on a ticker/stock, and real-world market data shows the stock rose, broke out, beat expectations, or met the thesis.
   - Bearish sentiment (sell call, negative outlook, warning of overvaluation, caution) on a ticker/stock, and real-world market data shows the stock dropped, underperformed, or the cited risk occurred.
   - A factual financial or macro statement that is verifiably true according to online financial reports.
2. "MISS":
   - Bullish sentiment on a stock that subsequently plunged, underperformed, or failed the thesis.
   - Bearish sentiment on a stock that strongly surged or beat expectations contrary to the warning.
   - A factual financial claim that is verifiably wrong or contradicted by market facts.
3. "NEUTRAL":
   - Pure questions (e.g., "What is your target?"), general chatting, or discussions with no verifiable stance or financial claim.

Where an item lists "Actual price move since this was written", that is real closing-price data: treat it as the ground truth for any directional call (it overrides anything you remember or find).

User's Discussion Content:
${contentItems}

You must evaluate each post/comment individually.
Respond ONLY with a valid JSON object matching this schema exactly (no markdown fences, no surrounding prose):
{
  "evaluations": [
    {
      "id": "post_1",
      "type": "post",
      "title": "Short title or topic summary",
      "ticker": "TICKER (e.g. TCS, NVDA, INFY, JPM, BAC, etc. or N/A)",
      "sentiment": "Bullish",
      "claim": "Summary of user stance or thesis",
      "online_truth": "What actually happened in the market / online data",
      "verdict": "HIT",
      "reason": "1-2 sentence explanation connecting the user sentiment to online market reality"
    }
  ]
}`

  let data = null
  // gemini-1.5-flash has been retired by Google; 3.5-flash-lite is the fallback.
  const models = ['gemini-2.5-flash', 'gemini-3.5-flash-lite']

  let lastError = null
  for (const model of models) {
    // Attempt 1: with Google Search grounding
    try {
      data = await callGeminiApi({ apiKey, prompt, model, useSearch: true })
      if (data) break
    } catch (err) {
      lastError = err
      // Search unsupported (400) or its separate free-tier quota used up (429):
      // retry without it — the prompt already carries real price data.
      if (err.status === 400 || err.status === 429 || (err.message && err.message.toLowerCase().includes('tool'))) {
        try {
          data = await callGeminiApi({ apiKey, prompt, model, useSearch: false })
          if (data) break
        } catch (innerErr) {
          lastError = innerErr
        }
      }
    }
  }

  if (!data) {
    throw new Error(lastError?.message || 'Failed to communicate with Gemini API')
  }

  // The reply can arrive split across several parts (e.g. with search grounding).
  const rawCandidateText = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('')
  if (!rawCandidateText) {
    throw new Error('Gemini returned an empty response')
  }

  let parsed = null
  try {
    parsed = extractJson(rawCandidateText)
  } catch (err) {
    console.error('Failed to parse Gemini response JSON:', rawCandidateText)
    throw new Error('Could not parse accuracy analysis from AI')
  }

  const evaluations = Array.isArray(parsed?.evaluations) ? parsed.evaluations : []
  const hits = evaluations.filter((e) => (e.verdict || '').toUpperCase() === 'HIT').length
  const misses = evaluations.filter((e) => (e.verdict || '').toUpperCase() === 'MISS').length
  const neutral = evaluations.filter((e) => (e.verdict || '').toUpperCase() === 'NEUTRAL').length
  const totalScored = hits + misses
  const accuracy = totalScored > 0 ? Math.round((hits / totalScored) * 100) : null

  return {
    accuracy,
    hits,
    misses,
    neutral,
    totalScored,
    totalEvaluated: evaluations.length,
    formula: totalScored > 0 ? `${hits} / (${hits} + ${misses}) × 100 = ${accuracy}%` : 'N/A',
    evaluations,
    evaluatedAt: new Date().toISOString(),
  }
}


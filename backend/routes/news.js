import express, { Router } from 'express'
import db from '../db.js'
import { optionalAuth, requireAuth } from '../auth.js'
import { fetchSecondaryCompany, isCompanyMatchConfigured, matchCompany } from '../companyMatch.js'

const router = Router()

// Simple in-memory cache so the Discussions page doesn't hit Finnhub's rate
// limit every time someone loads the tab — one shared fetch per 5 minutes.
let liveNewsCache = { at: 0, items: [] }
const LIVE_NEWS_TTL_MS = 5 * 60 * 1000
// Every live article we've served, so a card can still be matched after it
// rotates out of the latest batch. Only these ids reach the LLM — clients
// can't submit their own text and spend the OpenRouter budget.
const liveArticlesById = new Map()

// Large US listings Finnhub's free tier covers fully (quote, profile, metrics),
// so every story's company always has fundamentals to show.
// Each maps to the words a headline must contain to count as that company's
// story — Finnhub tags loosely ("Plug Power downgrade" arrives as WMT news).
const NEWS_TICKERS = {
  AAPL: ['apple', 'iphone'],
  MSFT: ['microsoft', 'azure'],
  NVDA: ['nvidia'],
  AMZN: ['amazon', 'aws'],
  GOOGL: ['alphabet', 'google', 'youtube'],
  META: ['meta', 'facebook', 'instagram', 'whatsapp'],
  TSLA: ['tesla', 'cybertruck'],
  JPM: ['jpmorgan', 'jp morgan'],
  XOM: ['exxon'],
  NFLX: ['netflix'],
  AMD: ['amd', 'advanced micro devices'],
  WMT: ['walmart'],
}
const ARTICLES_PER_TICKER = 2

const isoDay = (msAgo) => new Date(Date.now() - msAgo).toISOString().slice(0, 10)

const namesCompany = (headline = '', ticker) =>
  [ticker.toLowerCase(), ...NEWS_TICKERS[ticker]].some((w) => new RegExp(`\\b${w}\\b`, 'i').test(headline))

// Latest company-specific stories for one ticker (Finnhub /company-news).
async function companyNews(ticker) {
  const url = `https://finnhub.io/api/v1/company-news?symbol=${ticker}&from=${isoDay(7 * 864e5)}&to=${isoDay(0)}&token=${process.env.FINNHUB_API_KEY}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Finnhub company-news ${ticker}: ${res.status}`)
  const articles = await res.json()
  return articles
    .filter((a) => a.summary && namesCompany(a.headline, ticker))
    .slice(0, ARTICLES_PER_TICKER)
    .map((a) => ({ ...a, ticker }))
}

router.get('/live', async (req, res) => {
  if (!process.env.FINNHUB_API_KEY) return res.json([])

  if (Date.now() - liveNewsCache.at < LIVE_NEWS_TTL_MS) {
    return res.json(liveNewsCache.items)
  }

  try {
    // One failing ticker shouldn't empty the feed.
    const results = await Promise.allSettled(Object.keys(NEWS_TICKERS).map(companyNews))
    const seenHeadlines = new Set()
    const items = results
      .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
      .filter((a) => !seenHeadlines.has(a.headline) && seenHeadlines.add(a.headline))
      .sort((a, b) => b.datetime - a.datetime)
      .map((a) => ({
        id: a.id,
        ticker: a.ticker,
        headline: a.headline,
        summary: a.summary,
        source: a.source,
        url: a.url,
        publishedAt: new Date(a.datetime * 1000).toISOString(),
      }))
    if (items.length === 0) throw new Error('No company news returned')

    liveNewsCache = { at: Date.now(), items }
    items.forEach((item) => liveArticlesById.set(String(item.id), item))
    res.json(items)
  } catch (err) {
    console.error('Finnhub fetch failed:', err.message)
    res.json(liveNewsCache.items) // serve stale cache (possibly empty) rather than fail the page
  }
})

router.get('/live/:id/company', async (req, res) => {
  if (!process.env.FINNHUB_API_KEY) return res.status(503).json({ error: 'Live market data is not configured' })
  const article = liveArticlesById.get(req.params.id)
  if (!article) return res.status(404).json({ error: 'Unknown live article' })
  try {
    res.json(await matchCompany(article))
  } catch (err) {
    console.error('Company match failed:', err.message)
    res.status(502).json({ error: 'Could not match a company for this article' })
  }
})

router.get('/live/:id/company/:ticker', async (req, res) => {
  if (!isCompanyMatchConfigured()) return res.status(503).json({ error: 'Company matching is not configured' })
  const article = liveArticlesById.get(req.params.id)
  if (!article) return res.status(404).json({ error: 'Unknown live article' })
  try {
    const company = await fetchSecondaryCompany(article, req.params.ticker.toUpperCase())
    if (!company) return res.status(404).json({ error: 'That company is not listed as affected by this article' })
    res.json(company)
  } catch (err) {
    console.error('Secondary company lookup failed:', err.message)
    res.status(502).json({ error: 'Could not load that company' })
  }
})

// --- Voice reactions: recorded clips stored in Postgres, visible to everyone ---

// Vercel rejects request bodies over ~4.5 MB; the recorder targets ~2-3 MB.
const MAX_VIDEO_BYTES = 4 * 1024 * 1024
const NEWS_ID = /^[\w-]{1,64}$/
const reactionColumns = `r.id, r.news_id, r.stance, r.comment, r.created_at, u.display_name, u.handle`
const toReaction = (r) => ({
  id: r.id,
  newsId: r.news_id,
  stance: r.stance,
  comment: r.comment,
  name: r.display_name,
  handle: r.handle,
  createdAt: r.created_at,
  videoPath: `/news/reactions/${r.id}/video`,
})

// Saved reactions for several stories at once: ?ids=live-1,live-2 -> { "live-1": [...] }
router.get('/reactions', requireAuth, async (req, res) => {
  const ids = String(req.query.ids || '').split(',').filter((id) => NEWS_ID.test(id)).slice(0, 50)
  if (ids.length === 0) return res.json({})
  const { rows } = await db.query(
    `SELECT ${reactionColumns} FROM voice_reactions r JOIN users u ON u.id = r.user_id
      WHERE r.news_id = ANY($1) ORDER BY r.created_at DESC`,
    [ids]
  )
  const byNewsId = {}
  for (const r of rows) (byNewsId[r.news_id] ||= []).push(toReaction(r))
  res.json(byNewsId)
})

// Supports Range requests: Safari won't play a <video> without them.
router.get('/reactions/:reactionId/video', requireAuth, async (req, res) => {
  const { rows } = await db.query('SELECT mime, video FROM voice_reactions WHERE id = $1', [req.params.reactionId])
  if (!rows[0]) return res.status(404).json({ error: 'Reaction not found' })
  const { mime, video } = rows[0]
  res.set({ 'Content-Type': mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400' })
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '')
  if (!range) return res.send(video)
  const start = range[1] ? Number(range[1]) : 0
  const end = Math.min(range[2] ? Number(range[2]) : video.length - 1, video.length - 1)
  if (start > end) return res.status(416).set('Content-Range', `bytes */${video.length}`).end()
  res.status(206).set('Content-Range', `bytes ${start}-${end}/${video.length}`).send(video.subarray(start, end + 1))
})

// Body is the raw clip (Content-Type video/webm or video/mp4); stance and
// comment come in the query string so no multipart parsing is needed.
router.post(
  '/:newsId/reactions',
  requireAuth,
  express.raw({ type: ['video/webm', 'video/mp4'], limit: MAX_VIDEO_BYTES }),
  async (req, res) => {
    const { newsId } = req.params
    const mime = (req.headers['content-type'] || '').split(';')[0]
    const stance = ['bullish', 'bearish'].includes(req.query.stance) ? req.query.stance : null
    const comment = String(req.query.comment || '').trim().slice(0, 280)
    if (!NEWS_ID.test(newsId)) return res.status(400).json({ error: 'Invalid story id' })
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) return res.status(400).json({ error: 'Send the clip as video/webm or video/mp4' })

    const { rows } = await db.query(
      `WITH r AS (
         INSERT INTO voice_reactions (news_id, user_id, stance, comment, mime, video)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *
       )
       SELECT ${reactionColumns} FROM r JOIN users u ON u.id = r.user_id`,
      [newsId, req.userId, stance, comment, mime, req.body]
    )
    res.status(201).json(toReaction(rows[0]))
  }
)

router.get('/', optionalAuth, async (req, res) => {
  const q = req.query.q ? `%${req.query.q}%` : null
  const where = q ? 'WHERE headline ILIKE $1 OR body ILIKE $1 OR tags ILIKE $1' : ''
  const { rows } = await db.query(`SELECT * FROM news_items ${where} ORDER BY published_at DESC`, q ? [q] : [])

  if (req.userId) {
    const { rows: watchRows } = await db.query('SELECT ticker FROM watchlist_items WHERE user_id = $1', [req.userId])
    const tickers = watchRows.map((r) => r.ticker)
    if (tickers.length) {
      const isMatch = (item) => tickers.some((t) => item.tags.split(',').map((s) => s.trim()).includes(t))
      // Array#sort is stable, so within each group published_at DESC order survives.
      rows.sort((a, b) => Number(isMatch(b)) - Number(isMatch(a)))
    }
  }

  res.json(rows)
})

router.get('/:id', async (req, res) => {
  const { rows } = await db.query('SELECT * FROM news_items WHERE id = $1', [req.params.id])
  if (!rows[0]) return res.status(404).json({ error: 'News item not found' })
  res.json(rows[0])
})

export default router

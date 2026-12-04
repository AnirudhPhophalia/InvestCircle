// Demo data added on top of the base seed: real follows between the four demo
// users, and nine calls on real company news from Nov 27-28, 2026 (with replies)
// for the Gemini accuracy check. Mixed on purpose: some calls were right, some wrong.
//
// addDemoExtras() is non-destructive and idempotent, so it runs both from
// seed.js and on every backend start (db.js) — that's how an already-running
// database such as production picks this up without being wiped by a re-seed.

const DEMO_HANDLES = ['lakshay_sachdeva', 'anirudh_phophalia', 'ishan_jha', 'aarav_arora']

const CALLS = [
  { by: 'lakshay_sachdeva', at: '2026-11-27T14:30:00Z', tickers: 'AMD', title: 'AMD down 24% in a month — this is the entry, not the exit', body: 'AMD fell 24% through Nov 27 in the AI chip selloff, weeks after a record Q3, and Erste just downgraded it to Hold on valuation. But management says demand is still higher than supply, and its hardware now powers Oak Ridge\'s new Lux AI factory. Bullish: I expect AMD to recover a good part of the drop over the next couple of weeks.' },
  { by: 'lakshay_sachdeva', at: '2026-11-27T19:30:00Z', tickers: 'MSFT', title: 'MSFT: the Office moat is getting tested, staying cautious', body: 'A near 24-hour Microsoft 365 outage hit Outlook, Teams and Copilot, and Anthropic\'s new productivity tools are going straight at Office. Enterprise switching is slow, but sentiment matters short term. Bearish: I expect MSFT to underperform and drift lower from ~$493 over the coming week.' },
  { by: 'lakshay_sachdeva', at: '2026-11-28T05:30:00Z', tickers: 'TSLA', title: 'Tesla\'s 16% week looks stretched going into the AGM', body: 'Tesla ran 16% in a week on the new self-driving software, but a $2.2 trillion fund is opposing Musk\'s pay package ahead of next week\'s AGM and the valuation is still sky-high. Bearish short term: I expect TSLA to give back some of this rally from $400.' },
  { by: 'anirudh_phophalia', at: '2026-11-27T17:30:00Z', tickers: 'GOOGL', title: 'GOOGL near its 52-week low — buying the dip', body: 'Street is fixated on Alphabet\'s capex, but Gemini is clearly changing how people shop (Black Friday online spend hit $13.1B). Price near $275 is close to the 52-week low. Bullish: going long, looking for a bounce above $290 within a week or two.' },
  { by: 'anirudh_phophalia', at: '2026-11-28T00:30:00Z', tickers: 'WMT', title: 'Walmart just had its best month in 25 years — riding the momentum', body: 'Walmart is now a $1 trillion stock after its best month in over 25 years. Yes, 51x earnings is rich, but momentum like this usually carries. Bullish: adding at ~$133, expecting continuation into December.' },
  { by: 'anirudh_phophalia', at: '2026-11-28T09:30:00Z', tickers: 'AAPL', title: 'AAPL setting up near a buy point', body: 'Apple is one of the Dow names showing strong relative strength and sitting near a buy point (~$358). The OpenAI countersuit is noise for the stock. Bullish: expecting a breakout to new highs this week.' },
  { by: 'aarav_arora', at: '2026-11-27T15:30:00Z', tickers: 'TSLA', title: 'Tesla up 16% on self-driving — I think it keeps going', body: 'First real conviction call from me. Tesla rallied 16% this week on the new self-driving software and Rivian is up 18% with it, with Autonomy & AI Day coming next. Bullish: I think TSLA goes higher from $400 into the event.' },
  { by: 'aarav_arora', at: '2026-11-27T21:30:00Z', tickers: 'AMZN', title: 'Amazon down 13% — the AWS backlog says buy', body: 'Amazon has sold off 13% on the $220B AI spending plan, but there is a $578B cloud backlog behind it and Discovery Capital just doubled its stake. Bullish: buying around $254, expecting it to climb back over the next weeks.' },
  { by: 'aarav_arora', at: '2026-11-28T07:30:00Z', tickers: 'META', title: 'Meta +12% on Muse talks with Amazon — chasing this', body: 'Meta rose 12% in a week on reports Amazon may let its Muse agent back into the store, plus the JD Sports Muse partnership. Bullish: expecting another leg up from ~$629 this coming week.' },
]

// onCall: index into CALLS; replyTo: index into this list.
const CALL_COMMENTS = [
  { onCall: 0, by: 'ishan_jha', at: '2026-11-27T15:10:00Z', body: 'Brave call. I would wait for the selloff to settle before buying AMD.' },
  { onCall: 0, replyTo: 0, by: 'lakshay_sachdeva', at: '2026-11-27T16:05:00Z', body: 'Fair, but demand > supply is not something you hear in a real downturn. Sizing in slowly.' },
  { onCall: 1, by: 'aarav_arora', at: '2026-11-27T20:40:00Z', body: 'Agree. I think MSFT stays weak until they show the outages are fixed.' },
  { onCall: 2, by: 'aarav_arora', at: '2026-11-28T06:45:00Z', body: 'Disagree — I think the self-driving rally has more room. Still long TSLA.' },
  { onCall: 3, by: 'ishan_jha', at: '2026-11-27T18:20:00Z', body: 'Alphabet near a 52-week low with Gemini growing feels like a gift. Bullish too.' },
  { onCall: 4, by: 'lakshay_sachdeva', at: '2026-11-28T01:50:00Z', body: '51x earnings with thin cash flow — I would be taking profits on WMT here, not adding.' },
  { onCall: 5, by: 'ishan_jha', at: '2026-11-28T10:15:00Z', body: 'The OpenAI countersuit could weigh on AAPL more than you think. Cautious here.' },
  { onCall: 7, by: 'anirudh_phophalia', at: '2026-11-27T22:30:00Z', body: 'Amazon is my favourite mega-cap right now, bullish with you.' },
  { onCall: 8, by: 'lakshay_sachdeva', at: '2026-11-28T08:40:00Z', body: 'After a 12% week I would not chase META — expecting it to stall around here.' },
]

// Everyone follows exactly two of the other people, picked at random.
function randomFollows(handles) {
  return handles.flatMap((h) =>
    handles
      .filter((other) => other !== h)
      .sort(() => Math.random() - 0.5)
      .slice(0, 2)
      .map((followee) => [h, followee])
  )
}

// `client` must be a single connection (not the pool): the advisory lock keeps
// two serverless cold starts from inserting the same rows at once.
export async function addDemoExtras(client) {
  await client.query('BEGIN')
  try {
    await client.query('SELECT pg_advisory_xact_lock(424242)')
    const { rows: users } = await client.query('SELECT id, handle FROM users WHERE handle = ANY($1)', [DEMO_HANDLES])
    if (users.length < DEMO_HANDLES.length) return client.query('COMMIT') // demo users not seeded (e.g. fresh test DB)
    const idOf = Object.fromEntries(users.map((u) => [u.handle, u.id]))

    const { rows: followRows } = await client.query('SELECT COUNT(*) AS n FROM follows')
    if (Number(followRows[0].n) === 0) {
      for (const [follower, followee] of randomFollows(DEMO_HANDLES)) {
        await client.query('INSERT INTO follows (follower_id, followee_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [idOf[follower], idOf[followee]])
      }
    }

    const { rows: existing } = await client.query('SELECT title FROM posts WHERE title = ANY($1)', [CALLS.map((c) => c.title)])
    const have = new Set(existing.map((r) => r.title))
    for (const [i, call] of CALLS.entries()) {
      if (have.has(call.title)) continue
      const { rows } = await client.query(
        'INSERT INTO posts (user_id, title, body, tickers, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [idOf[call.by], call.title, call.body, call.tickers, call.at]
      )
      const commentIds = {}
      for (const [j, c] of CALL_COMMENTS.entries()) {
        if (c.onCall !== i) continue
        const { rows: inserted } = await client.query(
          'INSERT INTO comments (post_id, user_id, parent_id, body, created_at) VALUES ($1, $2, $3, $4, $5) RETURNING id',
          [rows[0].id, idOf[c.by], c.replyTo != null ? commentIds[c.replyTo] : null, c.body, c.at]
        )
        commentIds[j] = inserted[0].id
      }
    }
    await client.query('COMMIT')
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  }
}

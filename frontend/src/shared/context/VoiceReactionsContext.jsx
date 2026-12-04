import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { api, BASE } from '../lib/api.js'
import { demoReactionsFor, initialsOf } from '../lib/voiceReactions.js'

// Lives above the router (see App.jsx) so reactions survive navigating away and
// back. Recorded clips are saved in the database (POST /news/:id/reactions) and
// loaded for every viewer, so one person's clip shows up in everyone's feed.
const VoiceReactionsContext = createContext(null)

const fromServer = (r) => ({
  id: `saved-${r.id}`,
  url: `${BASE}${r.videoPath}`,
  initials: initialsOf(r.name),
  name: r.name,
  handle: r.handle,
  stance: r.stance,
  comment: r.comment,
})

export function VoiceReactionsProvider({ children }) {
  const [demoByNewsId, setDemoByNewsId] = useState({})
  const [savedByNewsId, setSavedByNewsId] = useState({})

  const seedIfNeeded = useCallback((newsId, seedIndex) => {
    setDemoByNewsId((prev) => (prev[newsId] ? prev : { ...prev, [newsId]: demoReactionsFor(newsId, seedIndex) }))
  }, [])

  // Pull everyone's saved clips for these stories (one request for the batch).
  const syncReactions = useCallback((newsIds) => {
    if (newsIds.length === 0) return
    api
      .get(`/news/reactions?ids=${newsIds.map(encodeURIComponent).join(',')}`)
      .then((saved) =>
        setSavedByNewsId((prev) => {
          const next = { ...prev }
          for (const id of newsIds) next[id] = (saved[id] || []).map(fromServer)
          return next
        })
      )
      .catch(() => {}) // keep showing what we have
  }, [])

  // Uploads the clip; throws on failure so the recorder can show the error.
  const addReaction = useCallback(async (newsId, clip, { stance, comment } = {}) => {
    const query = new URLSearchParams({ ...(stance && { stance }), ...(comment && { comment }) })
    const saved = await api.upload(`/news/${encodeURIComponent(newsId)}/reactions?${query}`, clip)
    setSavedByNewsId((prev) => ({ ...prev, [newsId]: [fromServer(saved), ...(prev[newsId] || [])] }))
  }, [])

  // Real clips first, then the demo ones.
  const byNewsId = useMemo(() => {
    const merged = { ...demoByNewsId }
    for (const [id, saved] of Object.entries(savedByNewsId)) merged[id] = [...saved, ...(demoByNewsId[id] || [])]
    return merged
  }, [demoByNewsId, savedByNewsId])

  return (
    <VoiceReactionsContext.Provider value={{ byNewsId, seedIfNeeded, syncReactions, addReaction }}>
      {children}
    </VoiceReactionsContext.Provider>
  )
}

export function useVoiceReactions() {
  return useContext(VoiceReactionsContext)
}

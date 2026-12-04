import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'

// A tab left open across a deploy keeps running the old code (e.g. clips kept
// only in memory). When the user comes back to the tab, check whether a newer
// build is live and reload into it — never mid-interaction.
if (import.meta.env.PROD) {
  const bundleOf = (html) => html.match(/\/assets\/index-[\w-]+\.js/)?.[0]
  const current = bundleOf(document.documentElement.outerHTML)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !current) return
    fetch('/', { cache: 'no-store' })
      .then((r) => r.text())
      .then((html) => {
        const latest = bundleOf(html)
        if (latest && latest !== current) window.location.reload()
      })
      .catch(() => {})
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)

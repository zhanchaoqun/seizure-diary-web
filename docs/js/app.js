import { ensureInit } from './storage.js'
import { setActiveTab } from './ui.js'
import { ensureLocalFileConfig } from './config.js'
import { getSupabase, parseAuthRedirect, applyAuthRedirect, stripAuthRedirectFromLocation } from './supabase.js'
import { initCloud } from './cloud-sync.js'
import {
  isUnlocked,
  renderGate,
  mountGate,
  renderRecoveryForm,
  mountRecoveryForm
} from './auth-gate.js'
import { renderHome } from './pages/home.js'
import { renderRecord } from './pages/record.js'
import { renderReport } from './pages/report.js'
import { renderMine } from './pages/mine.js'
import { renderClusterForm } from './pages/cluster-form.js'
import { renderMedsDaily } from './pages/meds-daily.js'
import { renderRegimenForm } from './pages/regimen-form.js'
import { renderFamily } from './pages/family-page.js'
import { renderImportExport } from './pages/import-export.js'
import { renderOtherForm } from './pages/other-form.js'

ensureInit()

const app = document.getElementById('app')
let recoveryPending = false
let booted = false

function parseHash() {
  const raw = (location.hash || '#/').replace(/^#/, '') || '/'
  const [pathPart, queryPart] = raw.split('?')
  const path = pathPart.replace(/\/+$/, '') || '/'
  const query = {}
  if (queryPart) {
    queryPart.split('&').forEach((pair) => {
      const [k, v] = pair.split('=')
      if (k) query[decodeURIComponent(k)] = decodeURIComponent(v || '')
    })
  }
  return { path, query }
}

async function hasSupabaseSession() {
  try {
    const sb = await getSupabase()
    if (!sb) return false
    const { data } = await sb.auth.getSession()
    return !!(data && data.session && data.session.access_token)
  } catch (e) {
    return false
  }
}

async function gateOk() {
  if (isUnlocked()) return true
  return hasSupabaseSession()
}

async function route() {
  if (!booted) return
  if (recoveryPending) {
    setActiveTab(null)
    app.innerHTML = renderRecoveryForm()
    mountRecoveryForm(app, () => {
      recoveryPending = false
      route()
    })
    return
  }
  const ok = await gateOk()
  if (!ok) {
    setActiveTab(null)
    app.innerHTML = renderGate()
    mountGate(app, () => { route() })
    return
  }

  const { path, query } = parseHash()
  let html = ''
  let tab = null
  try {
    if (path === '/' || path === '/home') {
      tab = 'home'; html = renderHome()
    } else if (path === '/record') {
      html = renderRecord(query)
    } else if (path === '/report') {
      tab = 'report'; html = renderReport(query)
    } else if (path === '/mine') {
      tab = 'mine'; html = renderMine()
    } else if (path === '/cluster-form') {
      html = renderClusterForm(query)
    } else if (path === '/other-form') {
      html = renderOtherForm(query)
    } else if (path === '/meds-daily') {
      html = renderMedsDaily(query)
    } else if (path === '/regimen-form') {
      html = renderRegimenForm(query)
    } else if (path === '/family') {
      html = renderFamily()
    } else if (path === '/import-export') {
      html = renderImportExport()
    } else {
      tab = 'home'; html = renderHome()
    }
  } catch (err) {
    console.error(err)
    html = `<div class="page"><div class="card"><p>页面错误：${(err && err.message) || err}</p></div></div>`
  }
  app.innerHTML = html
  setActiveTab(tab)
  const page = app.querySelector('[data-page]')
  const mountName = page && page.dataset.page
  if (mountName && window.__ssdMount && window.__ssdMount[mountName]) {
    window.__ssdMount[mountName](app, query)
  }
  window.scrollTo(0, 0)
}

window.__ssdMount = window.__ssdMount || {}

async function boot() {
  await ensureLocalFileConfig()
  const tokens = parseAuthRedirect()
  if (tokens && tokens.access_token) {
    try { await applyAuthRedirect(tokens) } catch (e) { console.warn('[auth hash]', e) }
    if (tokens.type === 'recovery') recoveryPending = true
    stripAuthRedirectFromLocation()
  } else if (tokens && tokens.error) {
    stripAuthRedirectFromLocation()
  }
  try { await initCloud() } catch (e) { /* ignore */ }
  booted = true
  window.addEventListener('hashchange', () => { route() })
  if (!location.hash || !String(location.hash).startsWith('#/')) {
    history.replaceState(null, '', location.pathname + location.search + '#/')
  }
  await route()
}

boot()

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {})
  })
}

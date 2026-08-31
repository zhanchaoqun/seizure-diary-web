import { ensureInit } from './storage.js'
import { setActiveTab } from './ui.js'
import './cloud-sync.js'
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

async function route() {
  const { path, query } = parseHash()
  let html = ''
  let tab = null
  try {
    if (path === '/' || path === '/home') {
      tab = 'home'; html = renderHome()
    } else if (path === '/record') {
      tab = 'record'; html = renderRecord(query)
    } else if (path === '/report') {
      tab = 'report'; html = renderReport(query)
    } else if (path === '/mine') {
      tab = 'mine'; html = renderMine()
    } else if (path === '/cluster-form') {
      html = renderClusterForm(query)
    } else if (path === '/meds-daily') {
      html = renderMedsDaily(query)
    } else if (path === '/regimen-form') {
      html = renderRegimenForm(query)
    } else if (path === '/family') {
      html = renderFamily()
    } else if (path === '/import-export') {
      html = renderImportExport()
    } else if (path === '/other-form') {
      html = renderOtherForm(query)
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
  if (page && page._mount) {
    // not used
  }
  // Call mount hooks attached via custom events from page modules
  const mountName = page && page.dataset.page
  if (mountName && window.__ssdMount && window.__ssdMount[mountName]) {
    window.__ssdMount[mountName](app, query)
  }
  window.scrollTo(0, 0)
}

window.__ssdMount = window.__ssdMount || {}

window.addEventListener('hashchange', () => { route() })
window.addEventListener('DOMContentLoaded', () => { route() })
if (!location.hash) location.hash = '#/'

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {})
  })
}

/**
 * Supabase / cloud config.
 * Placeholders only in-repo. Prefer js/config.local.js (gitignored) or
 * localStorage key ssd_supabase_config_v1 set from「我的」页面.
 */
const PLACEHOLDER = {
  url: '',
  anonKey: ''
}

const LS_KEY = 'ssd_supabase_config_v1'

let localFileConfig = null
try {
  // Optional override file — may 404 when absent; ignore.
  // Imported dynamically by getSupabaseConfig callers via ensureLocalFileConfig.
} catch (e) { /* ignore */ }

export async function ensureLocalFileConfig() {
  if (localFileConfig !== null) return localFileConfig
  try {
    const mod = await import('./config.local.js')
    localFileConfig = {
      url: (mod.SUPABASE_URL || '').trim(),
      anonKey: (mod.SUPABASE_ANON_KEY || '').trim(),
      gateEmail: (mod.GATE_EMAIL || '').trim()
    }
  } catch (e) {
    localFileConfig = { url: '', anonKey: '', gateEmail: '' }
  }
  return localFileConfig
}

function readLsConfig() {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return null
    const o = JSON.parse(raw)
    if (o && o.url && o.anonKey) return { url: String(o.url).trim(), anonKey: String(o.anonKey).trim() }
  } catch (e) { /* ignore */ }
  return null
}

export function saveLsConfig({ url, anonKey }) {
  localStorage.setItem(LS_KEY, JSON.stringify({
    url: String(url || '').trim(),
    anonKey: String(anonKey || '').trim()
  }))
}

export function clearLsConfig() {
  localStorage.removeItem(LS_KEY)
}

/**
 * Sync snapshot (LS + placeholders). Call ensureLocalFileConfig() first for file override.
 */
function gateEmailOf() {
  return (localFileConfig && localFileConfig.gateEmail) || ''
}

export function getConfigSync() {
  const ls = readLsConfig()
  if (ls && ls.url && ls.anonKey) {
    return { ...ls, gateEmail: gateEmailOf(), source: 'localStorage' }
  }
  if (localFileConfig && localFileConfig.url && localFileConfig.anonKey) {
    return { ...localFileConfig, source: 'config.local.js' }
  }
  if (PLACEHOLDER.url && PLACEHOLDER.anonKey) {
    return { ...PLACEHOLDER, gateEmail: gateEmailOf(), source: 'placeholder' }
  }
  return { url: '', anonKey: '', gateEmail: gateEmailOf(), source: 'none' }
}

export function getGateEmail() {
  return gateEmailOf()
}

export async function getConfig() {
  await ensureLocalFileConfig()
  return getConfigSync()
}

export function isCloudConfigured() {
  const c = getConfigSync()
  return !!(c.url && c.anonKey)
}

export function getConfigStatus() {
  const c = getConfigSync()
  return {
    configured: !!(c.url && c.anonKey),
    source: c.source
  }
}

export { LS_KEY }

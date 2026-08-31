// Access password gate DISABLED — file kept unused; app routes without gate.
/**
 * Device access gate: set / unlock 访问密码, remember this device.
 * Password hash + version live in settings; device session in local/sessionStorage.
 */
import * as storage from './storage.js'
import { toast } from './ui.js'

const DEVICE_SESSION_KEY = 'ssd_device_session_v1'

async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text))
  const buf = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function readSessionFrom(store) {
  try {
    const raw = store.getItem(DEVICE_SESSION_KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch (e) {
    return null
  }
}

function writeSession(store, session) {
  store.setItem(DEVICE_SESSION_KEY, JSON.stringify(session))
}

function clearSessionStores() {
  try { localStorage.removeItem(DEVICE_SESSION_KEY) } catch (e) { /* ignore */ }
  try { sessionStorage.removeItem(DEVICE_SESSION_KEY) } catch (e) { /* ignore */ }
}

export function hasAccessPassword() {
  const s = storage.getSettings()
  return !!(s.accessPasswordHash)
}

export function getAccessPasswordVersion() {
  const s = storage.getSettings()
  const v = Number(s.accessPasswordVersion)
  return Number.isFinite(v) && v > 0 ? v : 1
}

export function isUnlocked() {
  if (!hasAccessPassword()) return false
  const version = getAccessPasswordVersion()
  const local = readSessionFrom(localStorage)
  if (local && local.remember && Number(local.version) === version) return true
  const sess = readSessionFrom(sessionStorage)
  if (sess && Number(sess.version) === version) return true
  return false
}

export function setDeviceSession({ remember }) {
  const version = getAccessPasswordVersion()
  clearSessionStores()
  if (remember) {
    writeSession(localStorage, { version, remember: true })
  } else {
    writeSession(sessionStorage, { version, remember: false })
  }
}

export function clearDeviceSession() {
  clearSessionStores()
}

/**
 * Persist a new access password hash, bump version (invalidates other devices),
 * and unlock this device.
 */
export async function setAccessPassword(plain, { remember = true, bump = true } = {}) {
  const password = String(plain || '').trim()
  if (!password) throw new Error('请设置访问密码')
  const hash = await sha256Hex(password)
  const cur = storage.getSettings()
  let version = Number(cur.accessPasswordVersion) || 0
  if (bump || !cur.accessPasswordHash) {
    version = (version || 0) + 1
  }
  if (version < 1) version = 1
  storage.setSettings({
    accessPasswordHash: hash,
    accessPasswordVersion: version
  })
  setDeviceSession({ remember: !!remember })
  return { version }
}

/**
 * If access password not configured yet, adopt this plain password (e.g. family join password).
 */
export async function syncAccessPasswordIfUnset(plain, { remember = true } = {}) {
  if (hasAccessPassword()) return false
  const password = String(plain || '').trim()
  if (!password) return false
  await setAccessPassword(password, { remember, bump: true })
  return true
}

export async function verifyAccessPassword(plain) {
  const password = String(plain || '').trim()
  if (!password) return false
  const hash = await sha256Hex(password)
  const s = storage.getSettings()
  return hash === s.accessPasswordHash
}

export async function unlockWithPassword(plain, { remember = true } = {}) {
  const ok = await verifyAccessPassword(plain)
  if (!ok) throw new Error('密码不正确')
  setDeviceSession({ remember: !!remember })
  return true
}

/** Change access password from settings; invalidates other remembered devices. */
export async function changeAccessPassword(plain, { remember = true } = {}) {
  return setAccessPassword(plain, { remember, bump: true })
}

/**
 * After admin resets family join password: update access hash to match and bump version.
 * Keeps this device unlocked.
 */
export async function onJoinPasswordReset(newPlain, { remember = true } = {}) {
  const password = String(newPlain || '').trim()
  if (!password) return
  await setAccessPassword(password, { remember, bump: true })
}

export function renderGate() {
  if (!hasAccessPassword()) {
    return `
      <div class="auth-gate" data-page="auth-gate">
        <div class="auth-gate-card card">
          <div class="auth-gate-brand">🔐</div>
          <h2 class="auth-gate-title">设置访问密码</h2>
          <p class="muted auth-gate-desc">首次使用请设置密码。勾选「记住这台设备」后，下次打开无需再输入。</p>
          <div class="field">
            <label>访问密码</label>
            <input type="password" id="auth-pw" autocomplete="new-password" placeholder="请输入密码" />
          </div>
          <div class="field">
            <label>确认密码</label>
            <input type="password" id="auth-pw2" autocomplete="new-password" placeholder="再次输入" />
          </div>
          <label class="checkbox-row">
            <input type="checkbox" id="auth-remember" checked />
            <span>记住这台设备</span>
          </label>
          <button type="button" class="btn mt-12" id="auth-setup">开始使用</button>
        </div>
      </div>`
  }
  return `
    <div class="auth-gate" data-page="auth-gate">
      <div class="auth-gate-card card">
        <div class="auth-gate-brand">🔐</div>
        <h2 class="auth-gate-title">解锁设备</h2>
        <p class="muted auth-gate-desc">请输入访问密码进入发作日记。</p>
        <div class="field">
          <label>访问密码</label>
          <input type="password" id="auth-pw" autocomplete="current-password" placeholder="请输入密码" />
        </div>
        <label class="checkbox-row">
          <input type="checkbox" id="auth-remember" checked />
          <span>记住这台设备</span>
        </label>
        <button type="button" class="btn mt-12" id="auth-unlock">进入</button>
      </div>
    </div>`
}

export function mountGate(root, onUnlocked) {
  const rememberEl = () => !!root.querySelector('#auth-remember')?.checked

  root.querySelector('#auth-setup')?.addEventListener('click', async () => {
    const pw = root.querySelector('#auth-pw')?.value || ''
    const pw2 = root.querySelector('#auth-pw2')?.value || ''
    if (!pw.trim()) { toast('请设置访问密码'); return }
    if (pw.trim() !== pw2.trim()) { toast('两次密码不一致'); return }
    try {
      await setAccessPassword(pw, { remember: rememberEl(), bump: true })
      toast('已设置')
      if (typeof onUnlocked === 'function') onUnlocked()
    } catch (err) {
      toast((err.message || '失败').slice(0, 40))
    }
  })

  root.querySelector('#auth-unlock')?.addEventListener('click', async () => {
    const pw = root.querySelector('#auth-pw')?.value || ''
    if (!pw.trim()) { toast('请输入密码'); return }
    try {
      await unlockWithPassword(pw, { remember: rememberEl() })
      toast('已解锁')
      if (typeof onUnlocked === 'function') onUnlocked()
    } catch (err) {
      toast('密码不正确')
    }
  })

  root.querySelector('#auth-pw')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const btn = root.querySelector('#auth-setup') || root.querySelector('#auth-unlock')
      btn?.click()
    }
  })
  root.querySelector('#auth-pw2')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') root.querySelector('#auth-setup')?.click()
  })
}

export { DEVICE_SESSION_KEY }

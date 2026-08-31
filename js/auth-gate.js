/**
 * Site access gate: one password (Supabase account), remember this device forever.
 * No family / invite / register UI.
 */
import * as storage from './storage.js'
import { toast } from './ui.js'
import { getGateEmail, ensureLocalFileConfig } from './config.js'
import * as cloud from './cloud-sync.js'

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

export function setDeviceSession({ remember } = { remember: true }) {
  const version = getAccessPasswordVersion()
  clearSessionStores()
  writeSession(localStorage, { version, remember: true })
  return remember
}

export function clearDeviceSession() {
  clearSessionStores()
}

/**
 * Persist a new access password hash, bump version (invalidates other devices),
 * and unlock this device forever.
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
  setDeviceSession({ remember: true })
  return { version }
}

export async function verifyAccessPassword(plain) {
  const password = String(plain || '').trim()
  if (!password) return false
  const hash = await sha256Hex(password)
  const s = storage.getSettings()
  return hash === s.accessPasswordHash
}

export async function unlockWithPassword(plain) {
  const ok = await verifyAccessPassword(plain)
  if (!ok) throw new Error('密码不正确')
  setDeviceSession({ remember: true })
  return true
}

/** After a successful cloud sign-in: store hash + remember this device forever. */
export async function adoptPasswordAfterLogin(plain) {
  const password = String(plain || '').trim()
  if (!password) throw new Error('请输入密码')
  const same = hasAccessPassword() && await verifyAccessPassword(password)
  if (same) {
    setDeviceSession({ remember: true })
    return { version: getAccessPasswordVersion() }
  }
  return setAccessPassword(password, { remember: true, bump: true })
}

export function renderGate() {
  return `
      <div class="auth-gate" data-page="auth-gate">
        <div class="auth-gate-card card">
          <div class="auth-gate-brand">📔</div>
          <h2 class="auth-gate-title">芽宝恢复日记</h2>
          <p class="muted auth-gate-desc">请输入访问密码进入。本机将记住，无需反复输入。</p>
          <div class="field">
            <label>密码</label>
            <input type="password" id="auth-pw" autocomplete="current-password" placeholder="请输入密码" />
          </div>
          <button type="button" class="btn mt-12" id="auth-unlock">进入</button>
          <button type="button" class="btn ghost mt-8" id="auth-forgot">忘记密码</button>
        </div>
      </div>`
}

export function renderRecoveryForm() {
  return `
      <div class="auth-gate" data-page="auth-gate">
        <div class="auth-gate-card card">
          <div class="auth-gate-brand">🔐</div>
          <h2 class="auth-gate-title">设置新密码</h2>
          <p class="muted auth-gate-desc">请设置新的访问密码，之后本机将记住。</p>
          <div class="field">
            <label>新密码</label>
            <input type="password" id="auth-pw" autocomplete="new-password" placeholder="至少 6 位" />
          </div>
          <div class="field">
            <label>确认密码</label>
            <input type="password" id="auth-pw2" autocomplete="new-password" placeholder="再次输入" />
          </div>
          <button type="button" class="btn mt-12" id="auth-set-pw">保存并进入</button>
        </div>
      </div>`
}

async function gateEmail() {
  await ensureLocalFileConfig()
  return getGateEmail()
}

export function mountGate(root, onUnlocked) {
  const go = async () => {
    const pw = root.querySelector('#auth-pw')?.value || ''
    if (!pw.trim()) { toast('请输入密码'); return }
    const btn = root.querySelector('#auth-unlock')
    if (btn) btn.disabled = true
    try {
      const email = await gateEmail()
      if (!email) throw new Error('未配置登录邮箱')
      await cloud.login(email, pw)
      await adoptPasswordAfterLogin(pw)
      toast('已进入')
      if (typeof onUnlocked === 'function') onUnlocked()
    } catch (err) {
      toast((err.message || '密码不正确').slice(0, 60))
    } finally {
      if (btn) btn.disabled = false
    }
  }

  root.querySelector('#auth-unlock')?.addEventListener('click', go)
  root.querySelector('#auth-pw')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') go()
  })
  root.querySelector('#auth-forgot')?.addEventListener('click', async () => {
    const btn = root.querySelector('#auth-forgot')
    if (btn) btn.disabled = true
    try {
      const email = await gateEmail()
      if (!email) throw new Error('未配置登录邮箱')
      const redirectTo = location.origin + location.pathname
      await cloud.recoverPassword(email, redirectTo)
      toast('已发送重置邮件，请查收后点链接设置新密码', 3200)
    } catch (err) {
      toast((err.message || '发送失败').slice(0, 60))
    } finally {
      if (btn) btn.disabled = false
    }
  })
}

export function mountRecoveryForm(root, onUnlocked) {
  const go = async () => {
    const pw = root.querySelector('#auth-pw')?.value || ''
    const pw2 = root.querySelector('#auth-pw2')?.value || ''
    if (!pw.trim()) { toast('请设置新密码'); return }
    if (pw.trim() !== pw2.trim()) { toast('两次密码不一致'); return }
    if (pw.trim().length < 6) { toast('密码至少 6 位'); return }
    const btn = root.querySelector('#auth-set-pw')
    if (btn) btn.disabled = true
    try {
      await cloud.updateAccountPassword(pw.trim())
      try { await cloud.bootstrapAfterAuth({}) } catch (e) { /* keep going */ }
      await setAccessPassword(pw.trim(), { remember: true, bump: true })
      toast('密码已更新')
      if (typeof onUnlocked === 'function') onUnlocked()
    } catch (err) {
      toast((err.message || '失败').slice(0, 60))
    } finally {
      if (btn) btn.disabled = false
    }
  }
  root.querySelector('#auth-set-pw')?.addEventListener('click', go)
  root.querySelector('#auth-pw')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') root.querySelector('#auth-pw2')?.focus()
  })
  root.querySelector('#auth-pw2')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') go()
  })
}

export { DEVICE_SESSION_KEY }

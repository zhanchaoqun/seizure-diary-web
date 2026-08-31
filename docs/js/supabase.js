/**
 * Supabase client stub (lightweight REST).
 * No secrets in-repo; url + anonKey from config.js.
 * Auth: email/password + magic link. Data: PostgREST.
 * Realtime: optional CDN SDK loaded only when startRealtime runs.
 */
import { getConfig, ensureLocalFileConfig, isCloudConfigured } from './config.js'

function headers(anonKey, accessToken, prefer) {
  const h = {
    apikey: anonKey,
    Authorization: 'Bearer ' + (accessToken || anonKey),
    'Content-Type': 'application/json'
  }
  if (prefer) h.Prefer = prefer
  return h
}

const SESSION_KEY = 'ssd_sb_session_v1'

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')
  } catch (e) { return null }
}

function saveSession(session) {
  if (!session) {
    localStorage.removeItem(SESSION_KEY)
    return
  }
  const s = Object.assign({}, session)
  if (!s.expires_at && s.expires_in != null) {
    s.expires_at = Math.floor(Date.now() / 1000) + Number(s.expires_in)
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(s))
}

export function parseAuthRedirect() {
  function parseRaw(raw) {
    if (!raw) return null
    let s = String(raw)
    if (s.startsWith('#')) s = s.slice(1)
    if (s.startsWith('?')) s = s.slice(1)
    if (s.startsWith('/')) {
      const qi = s.indexOf('?')
      if (qi >= 0) s = s.slice(qi + 1)
      else if (s.includes('access_token=') || s.includes('type=recovery')) s = s.replace(/^\/+/, '')
      else return null
    }
    if (!s.includes('access_token=') && !s.includes('type=') && !s.includes('error=')) return null
    let params
    try { params = new URLSearchParams(s) } catch (e) { return null }
    const access = params.get('access_token')
    const err = params.get('error_description') || params.get('error')
    if (!access && !err) return null
    return {
      access_token: access || '',
      refresh_token: params.get('refresh_token') || '',
      expires_in: params.get('expires_in') || '',
      expires_at: params.get('expires_at') || '',
      token_type: params.get('token_type') || 'bearer',
      type: params.get('type') || '',
      error: err || ''
    }
  }
  return parseRaw(location.hash || '') || parseRaw(location.search || '')
}

export function stripAuthRedirectFromLocation() {
  const h = location.hash || ''
  const looksHash = h && !h.startsWith('#/') && (
    h.includes('access_token') || h.includes('type=recovery') || h.includes('error=')
  )
  const looksSearch = /access_token=|type=recovery|error=/.test(location.search || '')
  if (!looksHash && !looksSearch) return
  const path = location.pathname + (looksSearch ? '' : location.search)
  history.replaceState(null, '', path + '#/')
}

function makeClient(url, anonKey) {
  const base = url.replace(/\/$/, '')
  const api = {
    url: base,
    anonKey,
    get session() { return loadSession() },
    async authSignUp(email, password) {
      const res = await fetch(base + '/auth/v1/signup', {
        method: 'POST',
        headers: headers(anonKey),
        body: JSON.stringify({ email, password })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.msg || data.error_description || data.error || '注册失败')
      if (data.access_token) saveSession(data)
      return { data: { user: data.user || data, session: data.access_token ? data : null }, error: null }
    },
    async authSignIn(email, password) {
      const res = await fetch(base + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: headers(anonKey),
        body: JSON.stringify({ email, password })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.msg || data.error_description || data.error || '登录失败')
      saveSession(data)
      return { data: { user: data.user, session: data }, error: null }
    },
    async authOtp(email, redirectTo) {
      const res = await fetch(base + '/auth/v1/otp', {
        method: 'POST',
        headers: headers(anonKey),
        body: JSON.stringify({ email, create_user: true, gotrue_meta_security: {}, options: { email_redirect_to: redirectTo } })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error_description || data.msg || data.error || '发送失败')
      return { data, error: null }
    },
    async authRecover(email, redirectTo) {
      const em = String(email || '').trim()
      let path = base + '/auth/v1/recover'
      if (redirectTo) path += '?redirect_to=' + encodeURIComponent(redirectTo)
      const res = await fetch(path, {
        method: 'POST',
        headers: headers(anonKey),
        body: JSON.stringify({ email: em })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error_description || data.msg || data.error || '发送失败')
      return { data, error: null }
    },
    async authUpdateUser({ password }) {
      const s = loadSession()
      if (!s || !s.access_token) throw new Error('请先打开重置邮件中的链接')
      const res = await fetch(base + '/auth/v1/user', {
        method: 'PUT',
        headers: headers(anonKey, s.access_token),
        body: JSON.stringify({ password: String(password || '') })
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error_description || data.msg || data.error || '更新密码失败')
      return { data, error: null }
    },
    async applySessionTokens(tokens) {
      if (!tokens || !tokens.access_token) return { data: { session: null } }
      const session = {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token || '',
        token_type: tokens.token_type || 'bearer',
        expires_in: tokens.expires_in ? Number(tokens.expires_in) : 3600,
        expires_at: tokens.expires_at ? Number(tokens.expires_at) : undefined,
        user: tokens.user || null
      }
      saveSession(session)
      try {
        const res = await fetch(base + '/auth/v1/user', {
          headers: headers(anonKey, tokens.access_token)
        })
        const user = await res.json().catch(() => null)
        if (res.ok && user) {
          session.user = user
          saveSession(session)
        }
      } catch (e) { /* ignore */ }
      return { data: { session: loadSession() }, error: null }
    },
    async authSignOut() {
      const s = loadSession()
      if (s && s.access_token) {
        await fetch(base + '/auth/v1/logout', {
          method: 'POST',
          headers: headers(anonKey, s.access_token)
        }).catch(() => {})
      }
      saveSession(null)
    },
    async getSession() {
      let s = loadSession()
      if (!s || !s.access_token) return { data: { session: null } }

      const now = Math.floor(Date.now() / 1000)
      const expiresAt = s.expires_at != null ? Number(s.expires_at) : null
      // Refresh when expired/near expiry; if only relative expires_in was stored historically
      // (no absolute expires_at), refresh once so we re-anchor.
      const shouldRefresh = !!(s.refresh_token && (
        expiresAt == null || expiresAt - now < 60
      ))

      if (shouldRefresh) {
        try {
          const res = await fetch(base + '/auth/v1/token?grant_type=refresh_token', {
            method: 'POST',
            headers: headers(anonKey),
            body: JSON.stringify({ refresh_token: s.refresh_token })
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) {
            saveSession(null)
            return { data: { session: null } }
          }
          saveSession(data)
          s = data
        } catch (e) {
          saveSession(null)
          return { data: { session: null } }
        }
      }

      return {
        data: {
          session: {
            access_token: s.access_token,
            refresh_token: s.refresh_token,
            expires_at: s.expires_at,
            user: s.user
          }
        }
      }
    },
    from(table) {
      const state = {
        table,
        filters: [],
        body: null,
        method: 'GET',
        prefer: null,
        select: '*',
        singleMode: null
      }
      const q = {
        select(cols) { state.select = cols || '*'; return q },
        eq(col, val) { state.filters.push(encodeURIComponent(col) + '=eq.' + encodeURIComponent(val)); return q },
        limit(n) { state.filters.push('limit=' + n); return q },
        insert(row) { state.method = 'POST'; state.body = row; state.prefer = 'return=representation'; return q },
        upsert(row, opts) {
          state.method = 'POST'
          state.body = row
          const conflict = opts && opts.onConflict ? opts.onConflict : 'id'
          state.prefer = 'resolution=merge-duplicates,return=representation'
          state.filters.push('on_conflict=' + encodeURIComponent(conflict))
          return q
        },
        delete() {
          state.method = 'DELETE'
          state.prefer = 'return=representation'
          return q
        },
        maybeSingle() { state.singleMode = 'maybe'; return q },
        single() { state.singleMode = 'required'; return q },
        async then(resolve, reject) {
          try {
            const s = loadSession()
            const token = s && s.access_token
            let path = base + '/rest/v1/' + state.table
            const qs = state.filters.slice()
            if (state.method === 'GET') qs.unshift('select=' + encodeURIComponent(state.select))
            if (qs.length) path += '?' + qs.join('&')
            const res = await fetch(path, {
              method: state.method,
              headers: headers(anonKey, token, state.prefer),
              body: state.body != null ? JSON.stringify(state.body) : undefined
            })
            const text = await res.text()
            let data = null
            try { data = text ? JSON.parse(text) : null } catch (e) { data = text }
            if (!res.ok) {
              const msg = (data && (data.message || data.error_description || data.hint)) || res.statusText || '请求失败'
              return resolve({ data: null, error: new Error(msg) })
            }
            if (state.singleMode && Array.isArray(data)) {
              if (state.singleMode === 'maybe') {
                return resolve({ data: data[0] || null, error: null })
              }
              if (data.length !== 1) {
                return resolve({
                  data: null,
                  error: new Error('JSON object requested, multiple (or no) rows returned')
                })
              }
              return resolve({ data: data[0], error: null })
            }
            return resolve({ data, error: null })
          } catch (err) {
            return resolve({ data: null, error: err })
          }
        }
      }
      return q
    },
    async rpc(fnName, args) {
      try {
        const s = loadSession()
        const token = s && s.access_token
        const res = await fetch(base + '/rest/v1/rpc/' + encodeURIComponent(fnName), {
          method: 'POST',
          headers: headers(anonKey, token),
          body: JSON.stringify(args != null ? args : {})
        })
        const text = await res.text()
        let data = null
        try { data = text ? JSON.parse(text) : null } catch (e) { data = text }
        if (!res.ok) {
          const msg = (data && (data.message || data.error_description || data.hint)) || res.statusText || '请求失败'
          return { data: null, error: new Error(msg) }
        }
        return { data, error: null }
      } catch (err) {
        return { data: null, error: err }
      }
    },
    channel(name) {
      // Minimal stub; realtime wired in cloud-sync via optional SDK
      return {
        name,
        on() { return this },
        subscribe() { return this },
        unsubscribe() { return this }
      }
    },
    async removeChannel() { return }
  }
  // Match supabase-js shape used by cloud-sync
  api.auth = {
    signUp: ({ email, password }) => api.authSignUp(email, password),
    signInWithPassword: ({ email, password }) => api.authSignIn(email, password),
    signInWithOtp: ({ email, options }) => api.authOtp(email, options && options.emailRedirectTo),
    resetPasswordForEmail: (email, opts) => api.authRecover(email, opts && (opts.redirectTo || opts.emailRedirectTo)),
    updateUser: (attrs) => api.authUpdateUser(attrs || {}),
    setSession: (tokens) => api.applySessionTokens(tokens || {}),
    signOut: () => api.authSignOut(),
    getSession: () => api.getSession()
  }
  return api
}

let client = null
let clientPromise = null

export async function getSupabase() {
  await ensureLocalFileConfig()
  if (!isCloudConfigured()) return null
  if (client) return client
  if (clientPromise) return clientPromise
  clientPromise = (async () => {
    const { url, anonKey } = await getConfig()
    if (!url || !anonKey) return null
    client = makeClient(url, anonKey)
    return client
  })()
  return clientPromise
}

export function resetSupabaseClient() {
  client = null
  clientPromise = null
}

export async function applyAuthRedirect(tokens) {
  await ensureLocalFileConfig()
  if (!isCloudConfigured()) return null
  const sb = await getSupabase()
  if (!sb || !tokens || !tokens.access_token) return null
  await sb.applySessionTokens(tokens)
  return sb.session
}

export { isCloudConfigured }

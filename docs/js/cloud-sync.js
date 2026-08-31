/**
 * Cloud sync scaffolding (Supabase).
 * Auth + family cloud join + clusters/regimens/daily_doses pull/push + poll "realtime".
 * Offline-local always works when config missing.
 * Report is computed client-side from synced data — no separate report table.
 */
import * as storage from './storage.js'
import { getSupabase, resetSupabaseClient, isCloudConfigured } from './supabase.js'
import { saveLsConfig, ensureLocalFileConfig, getConfigStatus } from './config.js'

const META_CLOUD_FAMILY = 'cloudFamilyId'
let pollTimer = null
let pushTimer = null
let realtimeOn = false
let cachedUser = null
let onChangeCb = null

function shouldRefreshRoute() {
  const h = location.hash || ''
  return (
    h === '#/' ||
    h === '#/home' ||
    h === '#/record' ||
    h.startsWith('#/record?') ||
    h === '#/report' ||
    h.startsWith('#/report?') ||
    h === '#/meds' ||
    h.startsWith('#/meds')
  )
}

function defaultRealtimeCallback() {
  if (shouldRefreshRoute()) {
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  }
}

function randomInviteCode() {
  return String(Math.floor(100000 + Math.random() * 900000))
}

export function looksLikeNoAccountOrInvalidLogin(err) {
  const msg = String(err?.message || err || '').toLowerCase()
  const status = err?.status || err?.code || ''
  return (
    msg.includes('invalid login') ||
    msg.includes('invalid credentials') ||
    msg.includes('user not found') ||
    msg.includes('email not confirmed') ||
    msg.includes('invalid_grant') ||
    msg.includes('邮箱或密码不对') ||
    status === 400 ||
    status === 'invalid_credentials'
  )
}

function localDataSignature() {
  const clusters = storage.getClusters()
  const regimens = storage.getRegimens()
  const doses = storage.getDailyDosesMap()
  return JSON.stringify({
    c: clusters.map((c) => [c.id, c.updatedAt || c.startTime || '']),
    r: regimens.map((r) => [r.id, r.updatedAt || r.effectiveAt || '']),
    d: Object.keys(doses)
      .sort()
      .map((k) => [k, (doses[k] && doses[k].updatedAt) || ''])
  })
}

export function saveLocalConfig(cfg) {
  saveLsConfig(cfg)
  resetSupabaseClient()
}

export async function initCloud() {
  await ensureLocalFileConfig()
  if (!isCloudConfigured()) return { configured: false }
  const sb = await getSupabase()
  if (!sb) return { configured: false }
  const { data } = await sb.auth.getSession()
  cachedUser = data?.session?.user || null
  // Quietly resume realtime when already logged in and in a cloud family
  if (cachedUser && cloudFamilyId() && !realtimeOn) {
    startRealtime(defaultRealtimeCallback).catch(() => {})
  }
  return { configured: true, user: cachedUser }
}

export function getSessionSummary() {
  return {
    email: cachedUser?.email || '',
    userId: cachedUser?.id || '',
    syncing: false,
    realtimeOn
  }
}

export function isRealtimeOn() {
  return realtimeOn
}

async function requireClient() {
  if (!isCloudConfigured()) throw new Error('未配置云同步')
  const sb = await getSupabase()
  if (!sb) throw new Error('无法连接云服务')
  return sb
}

async function requireUser() {
  const sb = await requireClient()
  const { data } = await sb.auth.getSession()
  cachedUser = data?.session?.user || null
  if (!cachedUser) throw new Error('请先登录')
  return { sb, user: cachedUser }
}

export async function signUp(email, password) {
  const sb = await requireClient()
  const { data, error } = await sb.auth.signUp({
    email: String(email || '').trim(),
    password: String(password || '')
  })
  if (error) throw error
  cachedUser = data.user
  return data
}

export async function signIn(email, password) {
  const sb = await requireClient()
  const { data, error } = await sb.auth.signInWithPassword({
    email: String(email || '').trim(),
    password: String(password || '')
  })
  if (error) throw error
  cachedUser = data.user
  return data
}

export async function signInMagicLink(email) {
  const sb = await requireClient()
  const { data, error } = await sb.auth.signInWithOtp({
    email: String(email || '').trim(),
    options: { emailRedirectTo: location.href.split('#')[0] }
  })
  if (error) throw error
  return data
}

export async function recoverPassword(email, redirectTo) {
  const sb = await requireClient()
  const { data, error } = await sb.auth.resetPasswordForEmail(
    String(email || '').trim(),
    { redirectTo: redirectTo || (location.origin + location.pathname) }
  )
  if (error) throw error
  return data
}

export async function updateAccountPassword(password) {
  const sb = await requireClient()
  const pw = String(password || '')
  if (pw.length < 6) throw new Error('密码至少 6 位')
  const { data, error } = await sb.auth.updateUser({ password: pw })
  if (error) throw error
  const { data: sess } = await sb.auth.getSession()
  cachedUser = sess?.session?.user || cachedUser
  return data
}

export async function signOut() {
  await stopRealtime()
  const sb = await getSupabase()
  if (sb) await sb.auth.signOut()
  cachedUser = null
}

/**
 * One-tap: try sign-in; if no account / invalid login, sign up then sign in;
 * then bootstrap family + push + realtime.
 */
function authErrMessage(err) {
  const raw = String(err?.message || err || '')
  const m = raw.toLowerCase()
  if (m.includes('already') || m.includes('registered') || m.includes('exists')) {
    return '这个邮箱已注册，请用注册时的密码登录，或换一个邮箱'
  }
  if (m.includes('invalid login') || m.includes('invalid credentials') || m.includes('invalid_grant')) {
    return '邮箱或密码不对。新用户请点「注册」；已注册请核对密码'
  }
  if (m.includes('password') && (m.includes('6') || m.includes('least') || m.includes('weak'))) {
    return '密码至少 6 位'
  }
  if (m.includes('email') && m.includes('invalid')) return '邮箱格式不正确'
  // Prefer Chinese if already
  if (/[\u4e00-\u9fff]/.test(raw)) return raw
  return raw.slice(0, 80) || '登录失败'
}

/**
 * One-tap helper: sign-in, or sign-up when account missing.
 * Prefer explicit login() / register() from UI when possible.
 */
export async function loginOrRegister(email, password, opts) {
  try {
    return await login(email, password, opts)
  } catch (err) {
    if (!looksLikeNoAccountOrInvalidLogin(err)) throw new Error(authErrMessage(err))
    try {
      return await register(email, password, opts)
    } catch (e2) {
      throw new Error(authErrMessage(e2))
    }
  }
}

export async function login(email, password, opts) {
  const em = String(email || '').trim()
  const pw = String(password || '')
  if (!em || !pw) throw new Error('请填写邮箱和密码')
  if (pw.length < 6) throw new Error('密码至少 6 位')
  try {
    await signIn(em, pw)
  } catch (err) {
    throw new Error(authErrMessage(err))
  }
  await bootstrapAfterAuth(opts || {})
  return getSessionSummary()
}

export async function register(email, password, opts) {
  const em = String(email || '').trim()
  const pw = String(password || '')
  if (!em || !pw) throw new Error('请填写邮箱和密码')
  if (pw.length < 6) throw new Error('密码至少 6 位')
  try {
    await signUp(em, pw)
  } catch (err) {
    throw new Error(authErrMessage(err))
  }
  const sb = await requireClient()
  const { data } = await sb.auth.getSession()
  if (data?.session?.user) {
    cachedUser = data.session.user
  } else {
    try {
      await signIn(em, pw)
    } catch (err) {
      throw new Error(authErrMessage(err))
    }
  }
  await bootstrapAfterAuth(opts || {})
  return getSessionSummary()
}

/**
 * After auth: ensure profile.
 * If inviteCode: join that family first (never auto-create; also rescues a
 * previously auto-created empty family). Else reuse existing membership,
 * else createCloudFamily for the first person. Then one pullAll + pushAll + realtime.
 */
export async function bootstrapAfterAuth(opts = {}) {
  const { sb, user } = await requireUser()
  const email = user.email || ''
  const localPart = email.includes('@') ? email.split('@')[0] : email
  const settings = storage.getSettings()
  const adminName = (settings.patientName || localPart || '管理员').slice(0, 64)
  const inviteCode = String(opts.inviteCode || '').trim()
  const nickname = String(opts.nickname || '').trim()

  await ensureProfile(nickname || localPart || email || '用户')

  if (inviteCode) {
    await joinCloudFamily({
      inviteCode,
      nickname: nickname || adminName,
      skipSync: true
    })
  } else {
    // Look up existing family membership (prefer latest join)
    const { data: memberships, error: memErr } = await sb
      .from('family_members')
      .select('family_id, role, display_name')
      .eq('user_id', user.id)
      .order('joined_at', { ascending: false })
      .limit(1)
    if (memErr) throw memErr

    const membership = Array.isArray(memberships) ? memberships[0] : null
    if (membership?.family_id) {
      storage.setMeta(META_CLOUD_FAMILY, membership.family_id)
      const { data: fam, error: famErr } = await sb
        .from('families')
        .select('*')
        .eq('id', membership.family_id)
        .limit(1)
        .maybeSingle()
      if (famErr) throw famErr
      if (fam) {
        const { data: members } = await sb
          .from('family_members')
          .select('*')
          .eq('family_id', fam.id)
        const local = {
          id: fam.id,
          name: fam.name,
          joinPassword: fam.invite_code,
          members: (members || []).map((m) => ({
            id: m.user_id,
            name: m.display_name || '成员',
            role: m.role,
            joinedAt: m.joined_at || new Date().toISOString()
          })),
          createdAt: fam.created_at,
          updatedAt: new Date().toISOString(),
          cloud: true
        }
        storage.setFamily(local)
        storage.setCurrentMemberId(user.id)
        storage.setDisplayName(membership.display_name || localPart || '成员')
      }
    } else {
      const existingLocal = storage.getFamily()
      const newInvite =
        (existingLocal && existingLocal.joinPassword) ||
        randomInviteCode()
      await createCloudFamily({
        name: '我的家庭',
        inviteCode: newInvite,
        adminName: nickname || adminName
      })
    }
  }

  try {
    await pullAll()
    await pushAll()
  } catch (e) {
    // ignore empty / transient sync errors during bootstrap
    console.warn('[bootstrap sync]', e)
  }

  try {
    await startRealtime(defaultRealtimeCallback)
  } catch (e) {
    console.warn('[bootstrap realtime]', e)
  }

  return {
    familyId: cloudFamilyId(),
    inviteCode: await getCloudInviteCode()
  }
}

/** Invite code from local family cache, or fetch from families table. */
export async function getCloudInviteCode() {
  const local = storage.getFamily()
  if (local?.joinPassword) return String(local.joinPassword)
  const familyId = cloudFamilyId()
  if (!familyId) return ''
  try {
    const { sb } = await requireUser()
    const { data, error } = await sb
      .from('families')
      .select('invite_code')
      .eq('id', familyId)
      .limit(1)
      .maybeSingle()
    if (error) throw error
    const code = data?.invite_code || ''
    if (code && local) {
      storage.setFamily({ ...local, joinPassword: code })
    }
    return String(code || '')
  } catch (e) {
    console.warn('[getCloudInviteCode]', e)
    return ''
  }
}

export async function ensureProfile(displayName) {
  const { sb, user } = await requireUser()
  const row = {
    id: user.id,
    display_name: (displayName || user.email || '用户').slice(0, 64),
    updated_at: new Date().toISOString()
  }
  const { error } = await sb.from('profiles').upsert(row)
  if (error) throw error
  return row
}

export async function createCloudFamily({ name, inviteCode, adminName }) {
  const { sb, user } = await requireUser()
  await ensureProfile(adminName)
  const code = String(inviteCode || '').trim() || randomInviteCode()
  const familyId = (crypto.randomUUID && crypto.randomUUID()) || ('fam_' + Date.now().toString(36))
  const { error: fe } = await sb.from('families').insert({
    id: familyId,
    name: (name || '').trim() || '我的家庭',
    invite_code: code,
    created_by: user.id
  })
  if (fe) throw fe
  const { error: me } = await sb.from('family_members').insert({
    family_id: familyId,
    user_id: user.id,
    role: 'admin',
    display_name: (adminName || '').trim() || '管理员'
  })
  if (me) throw me
  storage.setMeta(META_CLOUD_FAMILY, familyId)
  const local = {
    id: familyId,
    name: (name || '').trim() || '我的家庭',
    joinPassword: code,
    members: [{
      id: user.id,
      name: (adminName || '').trim() || '管理员',
      role: 'admin',
      joinedAt: new Date().toISOString()
    }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    cloud: true
  }
  storage.setFamily(local)
  storage.setCurrentMemberId(user.id)
  storage.setDisplayName(local.members[0].name)
  return local
}

export async function joinCloudFamily({ inviteCode, nickname, skipSync } = {}) {
  const { sb, user } = await requireUser()
  const email = user.email || ''
  const localPart = email.includes('@') ? email.split('@')[0] : email
  const settings = storage.getSettings()
  const displayName =
    (nickname || '').trim() ||
    (settings.patientName || '').trim() ||
    localPart ||
    '成员'
  await ensureProfile(displayName)
  const code = String(inviteCode || '').trim()
  const { data: rpcData, error } = await sb.rpc('join_family', {
    p_invite_code: code,
    p_display_name: displayName
  })
  if (error) {
    const msg = String(error.message || error || '')
    if (/invalid invite/i.test(msg)) {
      throw new Error('邀请码不正确或家庭不存在')
    }
    throw error
  }
  const fam = Array.isArray(rpcData) ? rpcData[0] : rpcData
  if (!fam || !fam.id) throw new Error('邀请码不正确或家庭不存在')
  storage.setMeta(META_CLOUD_FAMILY, fam.id)
  const { data: members } = await sb.from('family_members').select('*').eq('family_id', fam.id)
  const local = {
    id: fam.id,
    name: fam.name,
    joinPassword: fam.invite_code,
    members: (members || []).map((m) => ({
      id: m.user_id,
      name: m.display_name || '成员',
      role: m.role,
      joinedAt: m.joined_at || new Date().toISOString()
    })),
    createdAt: fam.created_at,
    updatedAt: new Date().toISOString(),
    cloud: true
  }
  storage.setFamily(local)
  storage.setCurrentMemberId(user.id)
  storage.setDisplayName(displayName)
  // bootstrapAfterAuth passes skipSync and does one pullAll/pushAll/realtime after family is set
  if (!skipSync) {
    try {
      await pullAll()
      await pushAll()
    } catch (e) { /* ignore */ }
    try {
      await startRealtime(defaultRealtimeCallback)
    } catch (e) { /* ignore */ }
  }
  return local
}


function cloudFamilyId() {
  return storage.getMeta(META_CLOUD_FAMILY) || (storage.getFamily()?.cloud ? storage.getFamily().id : '') || ''
}

export function getCloudFamilyId() {
  return cloudFamilyId()
}


/** Hard-delete a cluster row in cloud (fire-and-forget safe). */
export async function deleteCloudCluster(id) {
  if (!id) return
  try {
    if (!isCloudConfigured()) return
    const familyId = cloudFamilyId()
    if (!familyId) return
    const { sb } = await requireUser()
    const { error } = await sb
      .from('clusters')
      .delete()
      .eq('id', id)
      .eq('family_id', familyId)
    if (error) throw error
  } catch (e) {
    console.warn('[deleteCloudCluster]', e)
  }
}

/** Hard-delete a regimen row in cloud (fire-and-forget safe). */
export async function deleteCloudRegimen(id) {
  if (!id) return
  try {
    if (!isCloudConfigured()) return
    const familyId = cloudFamilyId()
    if (!familyId) return
    const { sb } = await requireUser()
    const { error } = await sb
      .from('regimens')
      .delete()
      .eq('id', id)
      .eq('family_id', familyId)
    if (error) throw error
  } catch (e) {
    console.warn('[deleteCloudRegimen]', e)
  }
}

export async function pushClusters() {
  const { sb, user } = await requireUser()
  const familyId = cloudFamilyId()
  if (!familyId) throw new Error('请先创建或加入家庭')
  const list = storage.getClusters()
  if (!list.length) return 0
  const rows = list.map((c) => ({
    id: c.id,
    family_id: familyId,
    payload: c,
    updated_at: c.updatedAt || c.startTime || new Date().toISOString(),
    updated_by: user.id
  }))
  const chunk = 40
  for (let i = 0; i < rows.length; i += chunk) {
    const { error } = await sb.from('clusters').upsert(rows.slice(i, i + chunk))
    if (error) throw error
  }
  return rows.length
}

export async function pullClusters() {
  const { sb } = await requireUser()
  const familyId = cloudFamilyId()
  if (!familyId) throw new Error('请先创建或加入家庭')
  const { data, error } = await sb.from('clusters').select('id,payload,updated_at').eq('family_id', familyId)
  if (error) throw error
  const remote = (data || []).map((r) => r.payload).filter(Boolean)
  const existing = storage.getClusters()
  const byId = {}
  existing.forEach((c) => { byId[c.id] = c })
  remote.forEach((c) => {
    if (!c || !c.id) return
    const prev = byId[c.id]
    if (!prev) byId[c.id] = c
    else {
      const pt = prev.updatedAt || prev.startTime || ''
      const rt = c.updatedAt || c.startTime || ''
      if (rt >= pt) byId[c.id] = c
    }
  })
  const merged = Object.values(byId)
  storage.saveClusters(merged)
  return merged.length
}

export async function pushRegimens() {
  const { sb, user } = await requireUser()
  const familyId = cloudFamilyId()
  if (!familyId) throw new Error('请先创建或加入家庭')
  const list = storage.getRegimens()
  if (!list.length) return 0
  const rows = list.map((r) => ({
    id: r.id,
    family_id: familyId,
    payload: r,
    updated_at: r.updatedAt || r.effectiveAt || new Date().toISOString(),
    updated_by: user.id
  }))
  const chunk = 40
  for (let i = 0; i < rows.length; i += chunk) {
    const { error } = await sb.from('regimens').upsert(rows.slice(i, i + chunk))
    if (error) throw error
  }
  return rows.length
}

export async function pullRegimens() {
  const { sb } = await requireUser()
  const familyId = cloudFamilyId()
  if (!familyId) throw new Error('请先创建或加入家庭')
  const { data, error } = await sb.from('regimens').select('id,payload,updated_at').eq('family_id', familyId)
  if (error) throw error
  const remote = (data || []).map((r) => r.payload).filter(Boolean)
  const existing = storage.getRegimens()
  const byId = {}
  existing.forEach((r) => { byId[r.id] = r })
  remote.forEach((r) => {
    if (!r || !r.id) return
    const prev = byId[r.id]
    if (!prev) byId[r.id] = r
    else {
      const pt = prev.updatedAt || prev.effectiveAt || ''
      const rt = r.updatedAt || r.effectiveAt || ''
      if (rt >= pt) byId[r.id] = r
    }
  })
  const merged = Object.values(byId)
  storage.saveRegimens(merged)
  return merged.length
}

export async function pushDailyDoses() {
  const { sb, user } = await requireUser()
  const familyId = cloudFamilyId()
  if (!familyId) throw new Error('请先创建或加入家庭')
  const map = storage.getDailyDosesMap()
  const keys = Object.keys(map || {})
  if (!keys.length) return 0
  // Do NOT stamp Date.now() onto rows missing updatedAt — that races LWW with peers.
  // Skip empty stubs without updatedAt; for content without updatedAt use epoch for cloud column only.
  const rows = []
  for (const dateKey of keys) {
    const record = map[dateKey]
    if (!record || typeof record !== 'object') continue
    const hasItems = Array.isArray(record.items) && record.items.length > 0
    if (!record.updatedAt && !hasItems) continue
    rows.push({
      date_key: dateKey,
      family_id: familyId,
      payload: record,
      updated_at: record.updatedAt || '1970-01-01T00:00:00.000Z',
      updated_by: user.id
    })
  }
  if (!rows.length) return 0

  const chunk = 40
  for (let i = 0; i < rows.length; i += chunk) {
    const { error } = await sb
      .from('daily_doses')
      .upsert(rows.slice(i, i + chunk), { onConflict: 'family_id,date_key' })
    if (error) throw error
  }
  return rows.length
}

export async function pullDailyDoses() {
  const { sb } = await requireUser()
  const familyId = cloudFamilyId()
  if (!familyId) throw new Error('请先创建或加入家庭')
  const { data, error } = await sb
    .from('daily_doses')
    .select('date_key,payload,updated_at')
    .eq('family_id', familyId)
  if (error) throw error
  const local = storage.getDailyDosesMap()
  const merged = Object.assign({}, local)
  ;(data || []).forEach((row) => {
    const dateKey = row.date_key
    if (!dateKey) return
    const remotePayload = row.payload && typeof row.payload === 'object' ? row.payload : null
    if (!remotePayload) return
    const prev = merged[dateKey]
    if (!prev) {
      merged[dateKey] = remotePayload
      return
    }
    const pt = prev.updatedAt || ''
    const rt = remotePayload.updatedAt || row.updated_at || ''
    if (rt >= pt) merged[dateKey] = remotePayload
  })
  storage.saveDailyDosesMap(merged)
  return Object.keys(merged).length
}

/** Push clusters + regimens + daily_doses. Returns summary counts. */
export async function pushAll() {
  const clusters = await pushClusters()
  const regimens = await pushRegimens()
  const dailyDoses = await pushDailyDoses()
  return { clusters, regimens, dailyDoses }
}

/** Pull all three; merge locally; return whether anything changed. */
export async function pullAll() {
  const before = localDataSignature()
  const clusters = await pullClusters()
  const regimens = await pullRegimens()
  const dailyDoses = await pullDailyDoses()
  const after = localDataSignature()
  return {
    clusters,
    regimens,
    dailyDoses,
    changed: before !== after
  }
}

/**
 * Debounced (~1.5s) pushAll when logged in + has cloud family.
 * Errors ignored quietly.
 */
export function schedulePush() {
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = setTimeout(() => {
    pushTimer = null
    ;(async () => {
      try {
        if (!isCloudConfigured()) return
        if (!cloudFamilyId()) return
        const sb = await getSupabase()
        if (!sb) return
        const { data } = await sb.auth.getSession()
        cachedUser = data?.session?.user || null
        if (!cachedUser) return
        await pushAll()
      } catch (e) {
        // ignore quietly
      }
    })()
  }, 1500)
}

/** Polling-based "realtime" (works without websocket SDK). Interval 8s. */
export async function startRealtime(onChange) {
  await requireUser()
  const familyId = cloudFamilyId()
  if (!familyId) throw new Error('请先创建或加入家庭')
  await stopRealtime()
  onChangeCb = typeof onChange === 'function' ? onChange : defaultRealtimeCallback
  realtimeOn = true
  let lastSig = localDataSignature()
  const tick = async () => {
    try {
      const result = await pullAll()
      const sig = localDataSignature()
      if (result.changed || sig !== lastSig) {
        lastSig = sig
        if (typeof onChangeCb === 'function') onChangeCb()
      }
    } catch (e) {
      console.warn('[realtime poll]', e)
    }
  }
  await tick()
  pollTimer = setInterval(tick, 8000)
  return true
}

export async function stopRealtime() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
  realtimeOn = false
  onChangeCb = null
}

ensureLocalFileConfig().then(() => {
  if (isCloudConfigured()) initCloud().catch(() => {})
})

export { getConfigStatus, isCloudConfigured }

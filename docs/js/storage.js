const KEYS = {
  clusters: 'ssd_clusters_v1',
  regimens: 'ssd_regimens_v1',
  dailyDoses: 'ssd_daily_doses_v1',
  dailySleep: 'ssd_daily_sleep_v1',
  otherNotes: 'ssd_other_notes_v1',
  settings: 'ssd_settings_v1',
  meta: 'ssd_meta_v1',
  family: 'ssd_family_v1',
  currentMemberId: 'ssd_current_member_id_v1',
  displayName: 'ssd_display_name_v1'
}

const DEFAULT_SETTINGS = {
  patientName: '芽宝',
  demoSeedOnLaunch: false,
  yearHint: 2025,
  gender: '女',
  ageText: '',
  diagnosedAt: ''
}

function lsGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (raw == null) return fallback
    return JSON.parse(raw)
  } catch (e) {
    return fallback
  }
}

function lsSet(key, value) {
  localStorage.setItem(key, JSON.stringify(value))
}

function lsRemove(key) {
  localStorage.removeItem(key)
}

export function ensureInit() {
  if (lsGet(KEYS.settings, null) == null) lsSet(KEYS.settings, DEFAULT_SETTINGS)
  if (lsGet(KEYS.clusters, null) == null) lsSet(KEYS.clusters, [])
  if (lsGet(KEYS.regimens, null) == null) lsSet(KEYS.regimens, [])
  if (lsGet(KEYS.dailyDoses, null) == null) lsSet(KEYS.dailyDoses, {})
  if (lsGet(KEYS.dailySleep, null) == null) lsSet(KEYS.dailySleep, {})
  if (lsGet(KEYS.otherNotes, null) == null) lsSet(KEYS.otherNotes, [])
  if (lsGet(KEYS.meta, null) == null) lsSet(KEYS.meta, {})
}

export function uid(prefix) {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)
}

export function getSettings() {
  return Object.assign({}, DEFAULT_SETTINGS, lsGet(KEYS.settings, {}) || {})
}

export function setSettings(partial) {
  const next = Object.assign({}, getSettings(), partial)
  lsSet(KEYS.settings, next)
  return next
}

export function getMeta(key) {
  const m = lsGet(KEYS.meta, {}) || {}
  return key ? m[key] : m
}

export function setMeta(key, value) {
  const m = lsGet(KEYS.meta, {}) || {}
  m[key] = value
  lsSet(KEYS.meta, m)
}

export function getFamily() {
  return lsGet(KEYS.family, null)
}

export function setFamily(family) {
  if (!family) {
    lsRemove(KEYS.family)
    return null
  }
  lsSet(KEYS.family, family)
  return family
}

export function getCurrentMemberId() {
  return lsGet(KEYS.currentMemberId, '') || ''
}

export function setCurrentMemberId(id) {
  lsSet(KEYS.currentMemberId, id || '')
}

export function getDisplayName() {
  return lsGet(KEYS.displayName, '') || ''
}

export function setDisplayName(name) {
  lsSet(KEYS.displayName, name || '')
}

export function getClusters() {
  return (lsGet(KEYS.clusters, []) || []).slice().sort((a, b) => {
    return (b.startTime || '').localeCompare(a.startTime || '')
  })
}

export function saveClusters(list) {
  lsSet(KEYS.clusters, list || [])
}

export function getClusterById(id) {
  return getClusters().find(c => c.id === id) || null
}

export function upsertCluster(cluster) {
  const list = lsGet(KEYS.clusters, []) || []
  const idx = list.findIndex(c => c.id === cluster.id)
  if (idx >= 0) list[idx] = cluster
  else list.unshift(cluster)
  lsSet(KEYS.clusters, list)
  return cluster
}

export function deleteCluster(id) {
  const list = (lsGet(KEYS.clusters, []) || []).filter(c => c.id !== id)
  lsSet(KEYS.clusters, list)
  // Hard-delete cloud row so pull merge cannot resurrect it
  import('./cloud-sync.js')
    .then((cloud) => cloud.deleteCloudCluster(id))
    .catch((e) => console.warn('[deleteCloudCluster]', e))
}

export function getRegimens() {
  return (lsGet(KEYS.regimens, []) || []).slice().sort((a, b) => {
    return (b.effectiveAt || '').localeCompare(a.effectiveAt || '')
  })
}

export function saveRegimens(list) {
  lsSet(KEYS.regimens, list || [])
}

export function upsertRegimen(regimen) {
  const list = lsGet(KEYS.regimens, []) || []
  const idx = list.findIndex(r => r.id === regimen.id)
  if (idx >= 0) list[idx] = regimen
  else list.unshift(regimen)
  lsSet(KEYS.regimens, list)
  return regimen
}

export function deleteRegimen(id) {
  const list = (lsGet(KEYS.regimens, []) || []).filter(r => r.id !== id)
  lsSet(KEYS.regimens, list)
  // Hard-delete cloud row so pull merge cannot resurrect it
  import('./cloud-sync.js')
    .then((cloud) => cloud.deleteCloudRegimen(id))
    .catch((e) => console.warn('[deleteCloudRegimen]', e))
}

export function formatToday() {
  const n = new Date()
  const m = (n.getMonth() + 1).toString().padStart(2, '0')
  const day = n.getDate().toString().padStart(2, '0')
  return `${n.getFullYear()}-${m}-${day}`
}

export function getCurrentRegimen(dateStr) {
  const list = getRegimens()
  const d = dateStr || formatToday()
  const applicable = list.filter(r => (r.effectiveAt || '').slice(0, 10) <= d)
  return applicable[0] || null
}

export function getDailyDosesMap() {
  return lsGet(KEYS.dailyDoses, {}) || {}
}

export function saveDailyDosesMap(map) {
  lsSet(KEYS.dailyDoses, map || {})
}

export function getDailyDoses(dateStr) {
  const map = getDailyDosesMap()
  return map[dateStr] || null
}

export function saveDailyDoses(dateStr, record) {
  const map = getDailyDosesMap()
  map[dateStr] = record
  lsSet(KEYS.dailyDoses, map)
}

export function getDailySleepMap() {
  return lsGet(KEYS.dailySleep, {}) || {}
}

export function saveDailySleepMap(map) {
  lsSet(KEYS.dailySleep, map || {})
}

export function getDailySleep(dateStr) {
  const map = getDailySleepMap()
  return map[dateStr] || null
}

export function saveDailySleep(dateStr, record) {
  const map = getDailySleepMap()
  map[dateStr] = record
  lsSet(KEYS.dailySleep, map)
}

export function getOtherNotes() {
  return (lsGet(KEYS.otherNotes, []) || []).slice().sort((a, b) => {
    return (b.dateTime || '').localeCompare(a.dateTime || '')
  })
}

export function saveOtherNotes(list) {
  lsSet(KEYS.otherNotes, list || [])
}

export function getOtherNoteById(id) {
  return getOtherNotes().find((n) => n.id === id) || null
}

export function upsertOtherNote(note) {
  const list = lsGet(KEYS.otherNotes, []) || []
  const idx = list.findIndex((n) => n.id === note.id)
  if (idx >= 0) list[idx] = note
  else list.unshift(note)
  lsSet(KEYS.otherNotes, list)
  return note
}

export function deleteOtherNote(id) {
  const list = (lsGet(KEYS.otherNotes, []) || []).filter((n) => n.id !== id)
  lsSet(KEYS.otherNotes, list)
}

export function replaceAllData({ clusters, regimens, dailyDoses, dailySleep, otherNotes, settings, family, merge }) {
  if (merge) {
    if (clusters) {
      const existing = lsGet(KEYS.clusters, []) || []
      const byId = {}
      existing.forEach(c => { byId[c.id] = c })
      clusters.forEach(c => { byId[c.id] = c })
      lsSet(KEYS.clusters, Object.values(byId))
    }
    if (regimens) {
      const existing = lsGet(KEYS.regimens, []) || []
      const byId = {}
      existing.forEach(r => { byId[r.id] = r })
      regimens.forEach(r => { byId[r.id] = r })
      lsSet(KEYS.regimens, Object.values(byId))
    }
    if (dailyDoses) {
      const map = getDailyDosesMap()
      Object.assign(map, dailyDoses)
      lsSet(KEYS.dailyDoses, map)
    }
    if (dailySleep) {
      const map = getDailySleepMap()
      Object.assign(map, dailySleep)
      lsSet(KEYS.dailySleep, map)
    }
    if (otherNotes) {
      const existing = lsGet(KEYS.otherNotes, []) || []
      const byId = {}
      existing.forEach((n) => { byId[n.id] = n })
      otherNotes.forEach((n) => { byId[n.id] = n })
      lsSet(KEYS.otherNotes, Object.values(byId))
    }
  } else {
    if (clusters) lsSet(KEYS.clusters, clusters)
    if (regimens) lsSet(KEYS.regimens, regimens)
    if (dailyDoses) lsSet(KEYS.dailyDoses, dailyDoses)
    if (dailySleep) lsSet(KEYS.dailySleep, dailySleep)
    if (otherNotes) lsSet(KEYS.otherNotes, otherNotes)
  }
  if (settings) setSettings(settings)
  if (family !== undefined) setFamily(family)
}

export function clearAll() {
  lsSet(KEYS.clusters, [])
  lsSet(KEYS.regimens, [])
  lsSet(KEYS.dailyDoses, {})
  lsSet(KEYS.dailySleep, {})
  lsSet(KEYS.otherNotes, [])
  lsSet(KEYS.meta, {})
  setSettings(DEFAULT_SETTINGS)
}

export { KEYS, DEFAULT_SETTINGS }

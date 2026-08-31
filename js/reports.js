import * as storage from './storage.js'
import * as dateUtil from './date.js'
import { SEIZURE_TYPES, SEIZURE_TYPE_TONIC, SEIZURE_TYPE_MYO, SEIZURE_TYPE_OTHER } from './constants.js'

function clusterTotalCount(c) {
  return (c.seizures || []).reduce((s, x) => s + (parseInt(x.count, 10) || 0), 0)
}

function cutoffDateStr(days) {
  const d = new Date()
  d.setDate(d.getDate() - (days - 1))
  return dateUtil.formatDate(d)
}

function clustersInDays(days) {
  const all = storage.getClusters()
  if (!days) return all
  const start = cutoffDateStr(days)
  return all.filter((c) => (c.startTime || '').slice(0, 10) >= start)
}

function regimensInDays(days) {
  const all = storage.getRegimens()
  if (!days) return all
  const start = cutoffDateStr(days)
  return all.filter((r) => (r.effectiveAt || '').slice(0, 10) >= start)
}

function countsInDays(n) {
  return clustersInDays(n).reduce((s, c) => s + clusterTotalCount(c), 0)
}

function hasSeizureToday() {
  const today = storage.formatToday()
  return storage.getClusters().some((c) => (c.startTime || '').slice(0, 10) === today)
}

function durationText(c) {
  const secs = (c.seizures || []).reduce((s, x) => s + (parseInt(x.durationSec, 10) || 0), 0)
  if (!secs) return ''
  if (secs < 60) return secs + '秒'
  const m = Math.floor(secs / 60)
  const r = secs % 60
  return r ? `${m}分${r}秒` : `${m}分`
}

function formatMedDose(m) {
  const parts = []
  if (m.morning !== '' && m.morning != null) parts.push('早' + m.morning)
  if (m.noon !== '' && m.noon != null) parts.push('中' + m.noon)
  if (m.evening !== '' && m.evening != null) parts.push('晚' + m.evening)
  const unit = m.unit || ''
  const dose = parts.join(' ')
  if (dose && unit) return dose + ' ' + unit
  return dose || unit
}

function byDateSeries(mode, days) {
  // mode: clusters | counts | byType
  const clusters = clustersInDays(days)
  const map = {}
  clusters.forEach((c) => {
    const d = (c.startTime || '').slice(0, 10)
    if (!d) return
    if (!map[d]) map[d] = { date: d, clusters: 0, counts: 0, byType: {} }
    map[d].clusters += 1
    map[d].counts += clusterTotalCount(c)
    ;(c.seizures || []).forEach((s) => {
      const t = s.type || SEIZURE_TYPE_OTHER
      map[d].byType[t] = (map[d].byType[t] || 0) + (parseInt(s.count, 10) || 0)
    })
  })
  const dates = Object.keys(map).sort()
  const start = days ? cutoffDateStr(days) : ''
  const markers = storage.getRegimens().map((r) => ({
    date: (r.effectiveAt || '').slice(0, 10),
    label: (r.meds || []).map((m) => {
      const parts = [m.morning, m.noon, m.evening].filter((x) => x !== '' && x != null)
      return `${m.name} ${parts.join('-')}${m.unit || ''}`
    }).join('；') || r.note || '调药',
    note: r.note || ''
  })).filter((m) => m.date && (!start || m.date >= start))

  if (mode === 'byType') {
    return {
      dates,
      series: SEIZURE_TYPES.map((t) => ({
        name: t,
        data: dates.map((d) => (map[d].byType[t] || 0))
      })),
      markers,
      map
    }
  }
  const key = mode === 'counts' ? 'counts' : 'clusters'
  return {
    dates,
    series: [{ name: mode === 'counts' ? '总次数' : '串次', data: dates.map((d) => map[d][key]) }],
    markers,
    map
  }
}

function byHourSeries(days) {
  const buckets = Array(24).fill(0)
  clustersInDays(days).forEach((c) => {
    const h = dateUtil.hourOf(c.startTime)
    if (h == null) return
    buckets[h] += clusterTotalCount(c)
  })
  return {
    labels: buckets.map((_, i) => i + '时'),
    data: buckets
  }
}

function relationStats(days) {
  const meal = {}
  const wake = {}
  const exercise = {}
  clustersInDays(days).forEach((c) => {
    const ctx = c.context || {}
    const n = clusterTotalCount(c)
    const m = ctx.mealRelation || '未填'
    const w = ctx.wakeRelation || '未填'
    const e = ctx.exercise || '未填'
    meal[m] = (meal[m] || 0) + n
    wake[w] = (wake[w] || 0) + n
    exercise[e] = (exercise[e] || 0) + n
  })
  const toArr = (obj) => Object.keys(obj).map((k) => ({ name: k, value: obj[k] })).sort((a, b) => b.value - a.value)
  return {
    meal: toArr(meal),
    wake: toArr(wake),
    exercise: toArr(exercise)
  }
}

function summary(days) {
  const clusters = clustersInDays(days)
  let totalSeizures = 0
  const byType = {}
  SEIZURE_TYPES.forEach((t) => { byType[t] = 0 })
  clusters.forEach((c) => {
    ;(c.seizures || []).forEach((s) => {
      const n = parseInt(s.count, 10) || 0
      totalSeizures += n
      const t = s.type || SEIZURE_TYPE_OTHER
      byType[t] = (byType[t] || 0) + n
    })
  })
  return {
    clusterCount: clusters.length,
    totalSeizures,
    byType,
    regimenCount: regimensInDays(days).length
  }
}

function triggerStats(days) {
  const map = {}
  clustersInDays(days).forEach((c) => {
    const n = clusterTotalCount(c) || 1
    const ctx = c.context || {}
    const labels = []
    ;(ctx.triggers || []).forEach((t) => {
      if (t && t !== '无') labels.push(t)
    })
    if (ctx.triggerOther) labels.push(ctx.triggerOther)
    if (ctx.scene) labels.push(ctx.scene)
    if (ctx.sceneOther) labels.push(ctx.sceneOther)
    if (!labels.length) return
    labels.forEach((l) => { map[l] = (map[l] || 0) + n })
  })
  return Object.keys(map).map((k) => ({ name: k, value: map[k] })).sort((a, b) => b.value - a.value)
}

function manifestationStats(days) {
  const map = {}
  clustersInDays(days).forEach((c) => {
    const n = clusterTotalCount(c) || 1
    const ctx = c.context || {}
    ;(c.seizures || []).forEach((s) => {
      if (s.type) map[s.type] = (map[s.type] || 0) + (parseInt(s.count, 10) || 0)
      if (s.otherDetail) map[s.otherDetail] = (map[s.otherDetail] || 0) + (parseInt(s.count, 10) || 0)
    })
    ;(ctx.preSigns || []).forEach((x) => { if (x && x !== '其他') map[x] = (map[x] || 0) + n })
    ;(ctx.postSigns || []).forEach((x) => { if (x && x !== '其他') map[x] = (map[x] || 0) + n })
    if (ctx.preOther) map[ctx.preOther] = (map[ctx.preOther] || 0) + n
    if (ctx.postOther) map[ctx.postOther] = (map[ctx.postOther] || 0) + n
  })
  return Object.keys(map).map((k) => ({ name: k, value: map[k] })).sort((a, b) => b.value - a.value)
}

export {
  clusterTotalCount,
  clustersInDays,
  regimensInDays,
  countsInDays,
  hasSeizureToday,
  durationText,
  formatMedDose,
  byDateSeries,
  byHourSeries,
  relationStats,
  summary,
  triggerStats,
  manifestationStats
}
export { SEIZURE_TYPES, SEIZURE_TYPE_TONIC, SEIZURE_TYPE_MYO, SEIZURE_TYPE_OTHER }

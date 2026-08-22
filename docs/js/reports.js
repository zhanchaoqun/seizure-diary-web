import * as storage from './storage.js'
import * as dateUtil from './date.js'
import { SEIZURE_TYPES, SEIZURE_TYPE_TONIC, SEIZURE_TYPE_MYO, SEIZURE_TYPE_OTHER } from './constants.js'

function clusterTotalCount(c) {
  return (c.seizures || []).reduce((s, x) => s + (parseInt(x.count, 10) || 0), 0)
}

function byDateSeries(mode) {
  // mode: clusters | counts | byType
  const clusters = storage.getClusters()
  const map = {}
  clusters.forEach(c => {
    const d = (c.startTime || '').slice(0, 10)
    if (!d) return
    if (!map[d]) map[d] = { date: d, clusters: 0, counts: 0, byType: {} }
    map[d].clusters += 1
    map[d].counts += clusterTotalCount(c)
    ;(c.seizures || []).forEach(s => {
      const t = s.type || SEIZURE_TYPE_OTHER
      map[d].byType[t] = (map[d].byType[t] || 0) + (parseInt(s.count, 10) || 0)
    })
  })
  const dates = Object.keys(map).sort()
  const regimens = storage.getRegimens()
  const markers = regimens.map(r => ({
    date: (r.effectiveAt || '').slice(0, 10),
    label: (r.meds || []).map(m => {
      const parts = [m.morning, m.noon, m.evening].filter(x => x !== '' && x != null)
      return `${m.name} ${parts.join('-')}${m.unit || ''}`
    }).join('；') || r.note || '调药',
    note: r.note || ''
  })).filter(m => m.date)

  if (mode === 'byType') {
    return {
      dates,
      series: SEIZURE_TYPES.map(t => ({
        name: t,
        data: dates.map(d => (map[d].byType[t] || 0))
      })),
      markers,
      map
    }
  }
  const key = mode === 'counts' ? 'counts' : 'clusters'
  return {
    dates,
    series: [{ name: mode === 'counts' ? '总次数' : '串次', data: dates.map(d => map[d][key]) }],
    markers,
    map
  }
}

function byHourSeries() {
  const buckets = Array(24).fill(0)
  storage.getClusters().forEach(c => {
    const h = dateUtil.hourOf(c.startTime)
    if (h == null) return
    buckets[h] += clusterTotalCount(c)
  })
  return {
    labels: buckets.map((_, i) => i + '时'),
    data: buckets
  }
}

function relationStats() {
  const meal = {}
  const wake = {}
  const exercise = {}
  storage.getClusters().forEach(c => {
    const ctx = c.context || {}
    const n = clusterTotalCount(c)
    const m = ctx.mealRelation || '未填'
    const w = ctx.wakeRelation || '未填'
    const e = ctx.exercise || '未填'
    meal[m] = (meal[m] || 0) + n
    wake[w] = (wake[w] || 0) + n
    exercise[e] = (exercise[e] || 0) + n
  })
  const toArr = obj => Object.keys(obj).map(k => ({ name: k, value: obj[k] })).sort((a, b) => b.value - a.value)
  return {
    meal: toArr(meal),
    wake: toArr(wake),
    exercise: toArr(exercise)
  }
}

function summary() {
  const clusters = storage.getClusters()
  let totalSeizures = 0
  const byType = {}
  SEIZURE_TYPES.forEach(t => { byType[t] = 0 })
  clusters.forEach(c => {
    ;(c.seizures || []).forEach(s => {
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
    regimenCount: storage.getRegimens().length
  }
}

export {
  clusterTotalCount,
  byDateSeries,
  byHourSeries,
  relationStats,
  summary
}
export { SEIZURE_TYPES, SEIZURE_TYPE_TONIC, SEIZURE_TYPE_MYO, SEIZURE_TYPE_OTHER }

import * as storage from './storage.js'
import * as videoUtil from './video.js'

function buildExportObject() {
  const clusters = storage.getClusters().map(c => {
    const copy = JSON.parse(JSON.stringify(c))
    if (copy.context && copy.context.videos) {
      copy.context.videos = copy.context.videos.map(v => videoUtil.exportVideoMeta(v))
    }
    return copy
  })
  return {
    exportedAt: new Date().toISOString(),
    app: '发作记录',
    version: 1,
    settings: storage.getSettings(),
    clusters,
    regimens: storage.getRegimens(),
    dailyDoses: storage.getDailyDosesMap(),
    dailySleep: storage.getDailySleepMap(),
    otherNotes: storage.getOtherNotes()
  }
}

function toJSONString(pretty) {
  return JSON.stringify(buildExportObject(), null, pretty ? 2 : 0)
}

function escapeCsv(v) {
  const s = v == null ? '' : String(v)
  if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"'
  return s
}

function toClustersCSV() {
  const headers = [
    'id', 'startTime', 'endTime', 'type', 'count', 'durationSec', 'otherDetail',
    'mealRelation', 'wakeRelation', 'exercise', 'exerciseAte', 'scene', 'sceneOther',
    'triggers', 'fever', 'feverTemp', 'preSigns', 'postSigns', 'sleepMinutes',
    'hasVideo', 'videoCount', 'videoMeta', 'note'
  ]
  const rows = [headers.join(',')]
  storage.getClusters().forEach(c => {
    const ctx = c.context || {}
    const seizures = c.seizures && c.seizures.length ? c.seizures : [{ type: '', count: 0 }]
    seizures.forEach((s, idx) => {
      const videoMeta = (ctx.videos || []).map(v => videoUtil.exportVideoMeta(v))
      rows.push([
        idx === 0 ? c.id : c.id + '#' + (idx + 1),
        c.startTime,
        c.endTime || '',
        s.type,
        s.count,
        s.durationSec || '',
        s.otherDetail || '',
        ctx.mealRelation || '',
        ctx.wakeRelation || '',
        ctx.exercise || '',
        ctx.exerciseAte || '',
        ctx.scene || '',
        ctx.sceneOther || '',
        (ctx.triggers || []).join('|'),
        ctx.fever ? '1' : '0',
        ctx.feverTemp || '',
        (ctx.preSigns || []).join('|'),
        (ctx.postSigns || []).join('|'),
        ctx.sleepMinutes || '',
        ctx.hasVideo ? '1' : '0',
        (ctx.videos || []).length,
        JSON.stringify(videoMeta),
        c.note || ''
      ].map(escapeCsv).join(','))
    })
  })
  return rows.join('\n')
}

function toRegimensCSV() {
  const headers = ['id', 'effectiveAt', 'medName', 'unit', 'morning', 'noon', 'evening', 'note']
  const rows = [headers.join(',')]
  storage.getRegimens().forEach(r => {
    (r.meds || []).forEach(m => {
      rows.push([
        r.id, r.effectiveAt, m.name, m.unit || '',
        m.morning || '', m.noon || '', m.evening || '', r.note || ''
      ].map(escapeCsv).join(','))
    })
  })
  return rows.join('\n')
}

function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
  return filename
}

function exportJSONFile() {
  return downloadText(`seizure-export-${Date.now()}.json`, toJSONString(true), 'application/json')
}

function exportCSVFile() {
  return downloadText(`seizure-clusters-${Date.now()}.csv`, toClustersCSV(), 'text/csv;charset=utf-8')
}

function exportRegimensCSVFile() {
  return downloadText(`regimens-${Date.now()}.csv`, toRegimensCSV(), 'text/csv;charset=utf-8')
}

export {
  buildExportObject,
  toJSONString,
  toClustersCSV,
  toRegimensCSV,
  downloadText,
  exportJSONFile,
  exportCSVFile,
  exportRegimensCSVFile
}

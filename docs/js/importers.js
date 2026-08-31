import * as storage from './storage.js'
import { SEIZURE_TYPE_TONIC, SEIZURE_TYPE_MYO, SEIZURE_TYPE_OTHER } from './constants.js'

function mapDiaryType(text) {
  const t = (text || '').toLowerCase()
  if (/强直|全身抖|全面發作|全面发作|震颤|振动|抖动.*秒|持续/.test(t) && /秒|s\b|强直/.test(t)) {
    return SEIZURE_TYPE_TONIC
  }
  if (/强直|全身抖|全身震|全身抖动|全面/.test(t)) return SEIZURE_TYPE_TONIC
  if (/肌阵|myoclonic|抽搐|抽筋|抽动|抖动|振动|震颤|x\d|\d次/.test(t)) return SEIZURE_TYPE_MYO
  if (/失神|局灶|其他|眼神|咳嗽/.test(t)) return SEIZURE_TYPE_OTHER
  return SEIZURE_TYPE_MYO
}

function extractCount(text) {
  if (!text) return 1
  let m = text.match(/(\d+)\s*[-~到至]\s*(\d+)\s*次/)
  if (m) return Math.round((+m[1] + +m[2]) / 2)
  m = text.match(/[xX×*]\s*(\d+)/)
  if (m) return +m[1]
  m = text.match(/(\d+)\s*次/)
  if (m) return +m[1]
  m = text.match(/约\s*(\d+)/)
  if (m) return +m[1]
  m = text.match(/\b(\d+)\b/)
  if (m && +m[1] < 100) return +m[1]
  return 1
}

function extractDurationSec(text) {
  if (!text) return null
  let m = text.match(/持续\s*(\d+)\s*[-~]?\s*(\d+)?\s*s/i)
  if (m) return m[2] ? Math.round((+m[1] + +m[2]) / 2) : +m[1]
  m = text.match(/(\d+)\s*[-~]\s*(\d+)\s*秒/)
  if (m) return Math.round((+m[1] + +m[2]) / 2)
  m = text.match(/(\d+)\s*秒/)
  if (m) return +m[1]
  m = text.match(/持续\s*(\d+)/)
  if (m) return +m[1]
  return null
}

function parseTimeToken(tok, year, month, day) {
  if (!tok) return null
  let t = tok.trim().replace(/：/g, ':').replace(/\./g, ':')
  if (/晚|凌晨|上午|下午/.test(t) && !/\d/.test(t)) {
    if (/凌晨/.test(t)) return `${year}-${pad(month)}-${pad(day)} 03:00`
    if (/晚/.test(t)) return `${year}-${pad(month)}-${pad(day)} 20:00`
    if (/上午/.test(t)) return `${year}-${pad(month)}-${pad(day)} 10:00`
    if (/下午/.test(t)) return `${year}-${pad(month)}-${pad(day)} 15:00`
  }
  // 凌晨3:30
  let m = t.match(/凌晨\s*(\d{1,2})[:：](\d{2})/)
  if (m) return `${year}-${pad(month)}-${pad(day)} ${pad(+m[1])}:${m[2]}`
  m = t.match(/(\d{1,2})[:：.](\d{2})\s*(am|pm|AM|PM)?/)
  if (m) {
    let h = +m[1]
    const min = m[2]
    const ap = (m[3] || '').toLowerCase()
    if (ap === 'pm' && h < 12) h += 12
    if (ap === 'am' && h === 12) h = 0
    // bare "5:52pm" style already handled; Chinese 下午
    return `${year}-${pad(month)}-${pad(day)} ${pad(h)}:${min}`
  }
  m = t.match(/(\d{1,2})\s*(am|pm)/i)
  if (m) {
    let h = +m[1]
    const ap = m[2].toLowerCase()
    if (ap === 'pm' && h < 12) h += 12
    if (ap === 'am' && h === 12) h = 0
    return `${year}-${pad(month)}-${pad(day)} ${pad(h)}:00`
  }
  return `${year}-${pad(month)}-${pad(day)} 12:00`
}

function pad(n) { return n.toString().padStart(2, '0') }

function extractPostSigns(text) {
  const signs = []
  if (!text) return signs
  if (/睡|困/.test(text)) signs.push('睡觉')
  if (/尿/.test(text)) signs.push('尿尿')
  if (/抱|疲/.test(text)) signs.push('疲乏要抱')
  if (/手.*(不稳|颤|抖)|動作不穩|动作不稳/.test(text)) signs.push('手不稳')
  if (/不说话|沒有說話|没有说话/.test(text)) signs.push('不说话')
  if (/精神差|没精神|沒精神/.test(text)) signs.push('精神差')
  return signs
}

function extractSleepMinutes(text) {
  if (!text) return null
  let m = text.match(/睡\s*(\d+\.?\d*)\s*(hr|h|小时|小時)/i)
  if (m) return Math.round(parseFloat(m[1]) * 60)
  m = text.match(/睡\s*(\d+)\s*(min|分钟|分鐘)/i)
  if (m) return +m[1]
  m = text.match(/睡\s*(\d+)/)
  if (m) return +m[1] < 24 ? +m[1] * 60 : +m[1]
  return null
}

function extractScene(text) {
  if (/洗澡/.test(text)) return '洗澡'
  if (/遊樂|游乐|操場|操场|攀岩|户外/.test(text)) return '户外'
  if (/抱/.test(text)) return '被抱着'
  if (/站立|走路|走了/.test(text)) return '户外'
  if (/坐/.test(text)) return ''
  if (/玩|玩耍/.test(text)) return '玩耍'
  if (/吃饭|吃飯|餐/.test(text)) return ''
  return ''
}

function extractMeal(text) {
  if (/吃饭|吃飯|餐中|吃饭时|吃飯時/.test(text)) return '餐中'
  if (/吃完|餐后|餐後/.test(text)) return '刚吃完(<30m)'
  return ''
}

function extractTriggers(text, dateNote) {
  const all = (text || '') + ' ' + (dateNote || '')
  const t = []
  if (/惊吓|驚嚇|嚇|惊着/.test(all)) t.push('惊吓')
  if (/发烧|發燒/.test(all)) t.push('发烧')
  if (/累|疲劳|疲勞/.test(all)) t.push('疲劳')
  if (/叫醒|喊醒/.test(all)) t.push('被叫醒')
  if (/哭/.test(all)) t.push('哭闹后')
  if (!t.length) t.push('无')
  return t
}

/**
 * Best-effort markdown diary table parser.
 * Expects pipe table: 日期 | 時間 | 發作性質 | 持續時間 | 後續表現
 */
function importMarkdownDiary(md, options) {
  const year = (options && options.year) || storage.getSettings().yearHint || 2025
  const lines = (md || '').split(/\r?\n/)
  const clusters = []
  const regimens = []
  let curMonth = null
  let curDay = null
  let dateNote = ''
  let lastDateKey = ''

  const dateCellRe = /^(\d{1,2})\/(\d{1,2})/

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line.startsWith('|')) continue
    if (/^\|\s*-+/.test(line) || /日期/.test(line)) continue

    const cells = line.split('|').map(c => c.trim()).filter((_, idx, arr) => idx > 0 && idx < arr.length - 1)
    if (cells.length < 3) continue

    const dateCell = cells[0] || ''
    const timeCell = cells[1] || ''
    const nature = cells[2] || ''
    const durCell = cells[3] || ''
    const postCell = cells[4] || ''

    // regimen notes in date cell
    if (/左乙|丙戊|布立|开马西|药/.test(dateCell) || /ml|mg/.test(dateCell)) {
      const dm = dateCell.match(dateCellRe)
      if (dm) {
        curMonth = +dm[1]
        curDay = +dm[2]
        regimens.push(parseRegimenFromNote(dateCell, year, curMonth, curDay))
      }
    }

    const dm = dateCell.match(dateCellRe)
    if (dm) {
      curMonth = +dm[1]
      curDay = +dm[2]
      dateNote = dateCell
      lastDateKey = `${curMonth}/${curDay}`
    } else if (/发烧|發燒|出去玩|入院/.test(dateCell)) {
      dateNote = (dateNote + ' ' + dateCell).trim()
    }

    // skip empty nature / admission-only rows
    if (!nature || !curMonth || !curDay) continue
    if (/每日都有|入院/.test(nature) && !/\d/.test(nature)) continue
    if (/^[-—]+$/.test(nature)) continue

    // range dates like 6/30-7/06 skip as single cluster
    if (/\d\/\d+\s*-\s*\d/.test(dateCell) && /每日/.test(nature)) continue

    const startTime = parseTimeToken(timeCell || '12:00', year, curMonth, curDay)
    const type = mapDiaryType(nature + ' ' + durCell)
    const count = extractCount(nature)
    let durationSec = extractDurationSec(nature) || extractDurationSec(durCell)
    // convert min durations roughly only if tonic
    if (!durationSec && type === SEIZURE_TYPE_TONIC) {
      const mm = (durCell + nature).match(/(\d+)\s*min/i)
      if (mm) durationSec = +mm[1] * 60
    }

    const seizures = [{
      id: storage.uid('sz'),
      type,
      count,
      durationSec: type === SEIZURE_TYPE_TONIC ? (durationSec || null) : null,
      otherDetail: type === SEIZURE_TYPE_OTHER ? nature.slice(0, 80) : ''
    }]

    const postSigns = extractPostSigns(postCell + ' ' + nature)
    const sleepMinutes = postSigns.indexOf('睡觉') >= 0 ? extractSleepMinutes(postCell + ' ' + nature) : null
    const hasVideo = /视频|視頻|有视频/.test(nature + postCell + dateNote)

    const cluster = {
      id: storage.uid('cl'),
      startTime,
      endTime: '',
      seizures,
      context: {
        mealRelation: extractMeal(nature + ' ' + postCell),
        wakeRelation: '',
        exercise: /累|运动|玩/.test(dateNote + nature) ? '<30m' : '无',
        exerciseAte: '不适用',
        scene: extractScene(nature + postCell),
        sceneOther: '',
        triggers: extractTriggers(nature, dateNote),
        fever: /发烧|發燒/.test(dateNote + nature + postCell),
        feverTemp: '',
        preSigns: /害怕|恐惧|恐懼|表情|重复问|重複問|发呆|發呆/.test(nature) ? ['表情异常'] : [],
        postSigns,
        sleepMinutes,
        hasVideo,
        videos: []
      },
      note: [nature, postCell].filter(Boolean).join(' | ').slice(0, 200),
      source: 'markdown-import',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
    clusters.push(cluster)
  }

  return {
    clusters,
    regimens: regimens.filter(Boolean),
    stats: { clusterCount: clusters.length, regimenCount: regimens.filter(Boolean).length }
  }
}

function parseRegimenFromNote(note, year, month, day) {
  const effectiveAt = `${year}-${pad(month)}-${pad(day)} 08:00`
  const meds = []
  // 左乙1ml / 左乙1.5ml / 左乙2ml
  let m = note.match(/左乙\s*(\d+\.?\d*)\s*ml/i)
  if (m) {
    meds.push({
      name: '左乙拉西坦',
      unit: 'ml',
      morning: m[1], noon: '', evening: m[1],
      scheduleHint: `${m[1]}-${m[1]}`
    })
  }
  m = note.match(/丙戊酸[鈉钠]?\s*(\d+\.?\d*)\s*ml/i) || note.match(/(\d+\.?\d*)\s*ml\s*丙戊/)
  if (m) {
    const dose = m[1]
    meds.push({
      name: '丙戊酸钠',
      unit: 'ml',
      morning: dose, noon: '', evening: dose,
      scheduleHint: `${dose}-0-${dose}`
    })
  }
  // plain "3.5ml" on date often means 丙戊酸钠 titration in this diary
  if (!meds.length) {
    m = note.match(/(\d+\.?\d*)\s*ml/)
    if (m) {
      meds.push({
        name: '丙戊酸钠',
        unit: 'ml',
        morning: m[1], noon: '', evening: m[1],
        scheduleHint: `${m[1]}-0-${m[1]}`
      })
    }
  }
  if (!meds.length) return null
  return {
    id: storage.uid('rg'),
    effectiveAt,
    meds,
    note: note.slice(0, 120),
    createdAt: new Date().toISOString()
  }
}

function importJSON(text) {
  const data = typeof text === 'string' ? JSON.parse(text) : text
  const clusters = (data.clusters || []).map(normalizeCluster)
  const regimens = data.regimens || []
  const dailyDoses = data.dailyDoses || {}
  const dailySleep = data.dailySleep || {}
  const otherNotes = data.otherNotes || []
  return { clusters, regimens, dailyDoses, dailySleep, otherNotes, settings: data.settings || null }
}

function normalizeCluster(c) {
  const seizures = (c.seizures || []).map(s => {
    let type = s.type
    // migrate old types
    if (type === '强直' || type === '强直阵挛') type = SEIZURE_TYPE_TONIC
    else if (type === '肌阵挛') type = SEIZURE_TYPE_MYO
    else if (['失神', '局灶'].indexOf(type) >= 0) {
      return {
        id: s.id || storage.uid('sz'),
        type: SEIZURE_TYPE_OTHER,
        count: s.count || 1,
        durationSec: null,
        otherDetail: s.otherDetail || type
      }
    } else if (SEIZURE_TYPE_TONIC !== type && SEIZURE_TYPE_MYO !== type && type !== SEIZURE_TYPE_OTHER) {
      if (/强直|全身抖/.test(type || '')) type = SEIZURE_TYPE_TONIC
      else if (/肌阵|伸手/.test(type || '')) type = SEIZURE_TYPE_MYO
      else type = SEIZURE_TYPE_OTHER
    }
    return {
      id: s.id || storage.uid('sz'),
      type,
      count: s.count || 1,
      durationSec: type === SEIZURE_TYPE_TONIC ? (s.durationSec || null) : null,
      otherDetail: type === SEIZURE_TYPE_OTHER ? (s.otherDetail || '') : ''
    }
  })
  const ctx = c.context || {}
  return {
    id: c.id || storage.uid('cl'),
    startTime: c.startTime,
    endTime: c.endTime || '',
    seizures,
    context: {
      mealRelation: ctx.mealRelation || '',
      wakeRelation: ctx.wakeRelation || '',
      exercise: ctx.exercise || '无',
      exerciseAte: ctx.exerciseAte || '不适用',
      scene: ctx.scene || '',
      sceneOther: ctx.sceneOther || '',
      triggers: ctx.triggers || ['无'],
      triggerOther: ctx.triggerOther || '',
      fever: !!ctx.fever,
      feverTemp: ctx.feverTemp || '',
      preSigns: ctx.preSigns || [],
      preOther: ctx.preOther || '',
      postSigns: ctx.postSigns || [],
      postOther: ctx.postOther || '',
      sleepMinutes: ctx.sleepMinutes || null,
      hasVideo: !!ctx.hasVideo || !!(ctx.videos && ctx.videos.length),
      videos: ctx.videos || []
    },
    note: c.note || '',
    source: c.source || 'json-import',
    createdAt: c.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
}

/**
 * Simple CSV:
 * startTime,endTime,type,count,durationSec,otherDetail,meal,wake,exercise,scene,triggers,fever,preSigns,postSigns,note,hasVideo
 * Multiple seizures: repeat rows with same startTime or use type2/count2 columns — here we group by startTime.
 */
function importCSV(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim())
  if (lines.length < 2) return { clusters: [], regimens: [], dailyDoses: {} }
  const headers = splitCsvLine(lines[0]).map(h => h.trim())
  const rows = lines.slice(1).map(l => {
    const cols = splitCsvLine(l)
    const obj = {}
    headers.forEach((h, i) => { obj[h] = (cols[i] || '').trim() })
    return obj
  })

  const byStart = {}
  rows.forEach(r => {
    const start = r.startTime || r.开始时间
    if (!start) return
    if (!byStart[start]) byStart[start] = []
    byStart[start].push(r)
  })

  const clusters = Object.keys(byStart).map(start => {
    const group = byStart[start]
    const first = group[0]
    const seizures = group.map(r => {
      let type = r.type || r.类型 || SEIZURE_TYPE_MYO
      if (type === '强直') type = SEIZURE_TYPE_TONIC
      if (type === '肌阵挛') type = SEIZURE_TYPE_MYO
      if (['失神', '局灶', '强直阵挛'].indexOf(type) >= 0) {
        return {
          id: storage.uid('sz'),
          type: SEIZURE_TYPE_OTHER,
          count: parseInt(r.count || r.次数 || '1', 10) || 1,
          durationSec: null,
          otherDetail: r.otherDetail || type
        }
      }
      if (!/强直|肌阵|其他/.test(type)) type = SEIZURE_TYPE_OTHER
      return {
        id: storage.uid('sz'),
        type,
        count: parseInt(r.count || r.次数 || '1', 10) || 1,
        durationSec: type === SEIZURE_TYPE_TONIC ? (parseInt(r.durationSec || r.持续秒 || '', 10) || null) : null,
        otherDetail: type === SEIZURE_TYPE_OTHER ? (r.otherDetail || r.其他说明 || '') : ''
      }
    })
    const splitMulti = (s) => (s || '').split(/[|;,，、]/).map(x => x.trim()).filter(Boolean)
    return normalizeCluster({
      startTime: start,
      endTime: first.endTime || first.结束时间 || '',
      seizures,
      context: {
        mealRelation: first.meal || first.距吃饭 || '',
        wakeRelation: first.wake || first.距离睡醒 || '',
        exercise: first.exercise || first.运动 || '无',
        scene: first.scene || first.场景 || '',
        triggers: splitMulti(first.triggers || first.诱因) || ['无'],
        fever: /1|true|是|yes/i.test(first.fever || first.发烧 || ''),
        preSigns: splitMulti(first.preSigns || first.发作前),
        postSigns: splitMulti(first.postSigns || first.发作后),
        hasVideo: /1|true|是|yes/i.test(first.hasVideo || first.有视频 || ''),
        videos: []
      },
      note: first.note || first.备注 || ''
    })
  })

  return { clusters, regimens: [], dailyDoses: {} }
}

function splitCsvLine(line) {
  const out = []
  let cur = ''
  let inQ = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQ) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
      else if (ch === '"') inQ = false
      else cur += ch
    } else {
      if (ch === '"') inQ = true
      else if (ch === ',') { out.push(cur); cur = '' }
      else cur += ch
    }
  }
  out.push(cur)
  return out
}

export {
  importMarkdownDiary,
  importJSON,
  importCSV,
  mapDiaryType,
  normalizeCluster
}

import * as storage from '../storage.js'
import * as dateUtil from '../date.js'
import * as videoUtil from '../video.js'
import * as C from '../constants.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog, chipHtml } from '../ui.js'
import * as cloud from '../cloud-sync.js'

function emptySeizure() {
  return {
    id: storage.uid('sz'),
    type: C.SEIZURE_TYPE_MYO,
    count: 1,
    durationSec: '',
    otherDetail: ''
  }
}

function emptyContext() {
  return {
    mealRelation: '',
    wakeRelation: '',
    exercise: '无',
    exerciseAte: '不适用',
    scene: '',
    sceneOther: '',
    triggers: ['无'],
    triggerOther: '',
    fever: false,
    feverTemp: '',
    preSigns: [],
    preOther: '',
    postSigns: [],
    postOther: '',
    sleepMinutes: '',
    hasVideo: false,
    videos: []
  }
}

function minutesOfDay(str) {
  const t = (str || '').replace('T', ' ')
  const m = t.match(/(\d{1,2}):(\d{2})/)
  if (!m) return null
  return (+m[1]) * 60 + (+m[2])
}

function similarClusters(startDateTime, excludeId) {
  const target = minutesOfDay(startDateTime)
  if (target == null) return []
  const windowMin = 90
  return storage.getClusters().filter((c) => {
    if (excludeId && c.id === excludeId) return false
    const m = minutesOfDay(c.startTime)
    if (m == null) return false
    let diff = Math.abs(m - target)
    if (diff > 12 * 60) diff = 24 * 60 - diff
    return diff <= windowMin
  })
}

function isPresent(v) {
  return v != null && v !== ''
}

function modeScalar(values) {
  const present = values.filter(isPresent)
  if (!present.length) return ''
  const freq = {}
  present.forEach((v) => { freq[v] = (freq[v] || 0) + 1 })
  let best = present[0]
  let bestN = 0
  // values are newest-first; first max count wins → recency on ties
  present.forEach((v) => {
    if (freq[v] > bestN) {
      best = v
      bestN = freq[v]
    }
  })
  return best
}

function modeBool(values) {
  const present = []
  values.forEach((v) => {
    if (v === true || v === false) present.push(v)
  })
  if (!present.length) return false
  let t = 0
  present.forEach((v) => { if (v) t++ })
  const f = present.length - t
  if (t > f) return true
  if (f > t) return false
  return present[0]
}

function meanPresent(values) {
  const xs = []
  values.forEach((v) => {
    if (!isPresent(v)) return
    const n = Number(v)
    if (!Number.isNaN(n)) xs.push(n)
  })
  if (!xs.length) return null
  return xs.reduce((a, b) => a + b, 0) / xs.length
}

function formatFeverTemp(n) {
  const r = Math.round(n * 10) / 10
  return Math.abs(r % 1) < 1e-9 ? String(Math.round(r)) : r.toFixed(1)
}

function majorityMulti(arrays, catalog, noneLabel, emptyFallback) {
  const n = arrays.length
  if (!n) return (emptyFallback || []).slice()
  const freq = {}
  let exclusiveNone = 0
  arrays.forEach((arr) => {
    const list = Array.isArray(arr) ? arr : []
    if (noneLabel && list.length === 1 && list[0] === noneLabel) exclusiveNone++
    const seen = {}
    list.forEach((v) => {
      if (!v || seen[v]) return
      seen[v] = 1
      freq[v] = (freq[v] || 0) + 1
    })
  })
  if (noneLabel && exclusiveNone / n >= 0.5) return [noneLabel]
  const picked = []
  const used = {}
  ;(catalog || []).forEach((v) => {
    if (v === noneLabel) return
    if ((freq[v] || 0) / n >= 0.5) {
      picked.push(v)
      used[v] = 1
    }
  })
  Object.keys(freq).forEach((v) => {
    if (used[v] || v === noneLabel) return
    if (freq[v] / n >= 0.5) picked.push(v)
  })
  if (!picked.length) return (emptyFallback || []).slice()
  return picked
}

function dominatingText(texts) {
  const present = texts
    .filter((t) => isPresent(t))
    .map((t) => String(t).trim())
    .filter(Boolean)
  if (!present.length) return ''
  const freq = {}
  present.forEach((t) => { freq[t] = (freq[t] || 0) + 1 })
  let best = present[0]
  let bestN = 0
  present.forEach((t) => {
    if (freq[t] > bestN) {
      best = t
      bestN = freq[t]
    }
  })
  if (bestN / present.length < 0.5) return ''
  return best
}

function clusterTypes(c) {
  const seen = {}
  const types = []
  ;(c.seizures || []).forEach((s) => {
    if (s.type && !seen[s.type]) {
      seen[s.type] = 1
      types.push(s.type)
    }
  })
  return types
}

function modeType(similar) {
  const values = []
  similar.forEach((c) => {
    clusterTypes(c).forEach((t) => values.push(t))
  })
  return modeScalar(values) || C.SEIZURE_TYPE_MYO
}

function seizureRowForType(similar, type) {
  const counts = []
  const durs = []
  similar.forEach((c) => {
    const rows = (c.seizures || []).filter((s) => s.type === type)
    if (!rows.length) return
    let sum = 0
    let has = false
    rows.forEach((s) => {
      if (isPresent(s.count)) {
        const n = Number(s.count)
        if (!Number.isNaN(n)) {
          sum += n
          has = true
        }
      }
      if (isPresent(s.durationSec)) {
        const d = Number(s.durationSec)
        if (!Number.isNaN(d)) durs.push(d)
      }
    })
    if (has) counts.push(sum)
  })
  const row = emptySeizure()
  row.type = type
  row.count = counts.length ? String(Math.max(1, Math.round(meanPresent(counts)))) : '1'
  if (type === C.SEIZURE_TYPE_TONIC && durs.length) {
    row.durationSec = String(Math.round(meanPresent(durs)))
  } else {
    row.durationSec = ''
  }
  row.otherDetail = ''
  return row
}

function aggregateSeizures(similar) {
  if (!similar.length) return [emptySeizure()]
  const n = similar.length
  let multi = 0
  const typeFreq = {}
  similar.forEach((c) => {
    const types = clusterTypes(c)
    if (types.length >= 2) multi++
    types.forEach((t) => { typeFreq[t] = (typeFreq[t] || 0) + 1 })
  })
  let typesOut
  if (multi / n >= 0.5) {
    typesOut = C.SEIZURE_TYPES.filter((t) => (typeFreq[t] || 0) / n >= 0.5)
    Object.keys(typeFreq).forEach((t) => {
      if (typesOut.indexOf(t) < 0 && typeFreq[t] / n >= 0.5) typesOut.push(t)
    })
    if (!typesOut.length) typesOut = [modeType(similar)]
  } else {
    typesOut = [modeType(similar)]
  }
  return typesOut.map((t) => seizureRowForType(similar, t))
}

function aggregateContext(similar) {
  const ctx = emptyContext()
  ctx.hasVideo = false
  ctx.videos = []
  if (!similar.length) return ctx
  const ctxs = similar.map((c) => {
    const x = Object.assign({}, c.context || {})
    if (x.scene === '被抱着') x.scene = '抱着'
    return x
  })
  ctx.mealRelation = modeScalar(ctxs.map((x) => x.mealRelation))
  ctx.wakeRelation = modeScalar(ctxs.map((x) => x.wakeRelation))
  const ex = modeScalar(ctxs.map((x) => x.exercise))
  if (ex) ctx.exercise = ex
  const ea = modeScalar(ctxs.map((x) => x.exerciseAte))
  if (ea) ctx.exerciseAte = ea
  if (ctx.exercise === '无') ctx.exerciseAte = '不适用'
  ctx.scene = modeScalar(ctxs.map((x) => x.scene))
  ctx.fever = modeBool(ctxs.map((x) => x.fever))
  const tempMean = meanPresent(ctxs.map((x) => x.feverTemp))
  ctx.feverTemp = (ctx.fever && tempMean != null) ? formatFeverTemp(tempMean) : ''
  ctx.triggers = majorityMulti(ctxs.map((x) => x.triggers), C.TRIGGERS, '无', ['无'])
  ctx.preSigns = majorityMulti(ctxs.map((x) => x.preSigns), C.PRE_SIGNS, C.NONE_SIGN, [])
  ctx.postSigns = majorityMulti(ctxs.map((x) => x.postSigns), C.POST_SIGNS, C.NONE_SIGN, [])
  const sleepMean = meanPresent(ctxs.map((x) => x.sleepMinutes))
  ctx.sleepMinutes = ((ctx.postSigns || []).indexOf('睡觉') >= 0 && sleepMean != null)
    ? String(Math.round(sleepMean))
    : ''
  ctx.sceneOther = ctx.scene === '其他'
    ? dominatingText(ctxs.map((x) => x.sceneOther))
    : ''
  ctx.triggerOther = (ctx.triggers || []).indexOf('其他') >= 0
    ? dominatingText(ctxs.map((x) => x.triggerOther))
    : ''
  ctx.preOther = (ctx.preSigns || []).indexOf('其他') >= 0
    ? dominatingText(ctxs.map((x) => x.preOther))
    : ''
  ctx.postOther = (ctx.postSigns || []).indexOf('其他') >= 0
    ? dominatingText(ctxs.map((x) => x.postOther))
    : ''
  return ctx
}

function applyNewClusterPrefill(startDateTime) {
  const similar = similarClusters(startDateTime)
  const context = aggregateContext(similar)
  const seizures = aggregateSeizures(similar)
  const wake = inferWake(startDateTime)
  if (wake.value && !context.wakeRelation) context.wakeRelation = wake.value
  return {
    context,
    seizures,
    prefillN: similar.length,
    wakeHint: wake.hint
  }
}

function inferWake(startDateTime) {
  const date = (startDateTime || '').slice(0, 10)
  const rec = date ? storage.getDailySleep(date) : null
  if (!rec || !rec.wake) {
    return { value: '', hint: '未找到睡眠记录，请手选' }
  }
  const startMin = minutesOfDay(startDateTime)
  const wakeMin = minutesOfDay(rec.wake)
  if (startMin == null || wakeMin == null) {
    return { value: '', hint: '未找到睡眠记录，请手选' }
  }
  let diff = startMin - wakeMin
  if (diff < 0) diff += 24 * 60
  let value = '醒后>2h'
  if (diff < 30) value = '刚醒(<30m)'
  else if (diff < 60) value = '醒后30-60m'
  else if (diff < 120) value = '醒后1-2h'
  return { value, hint: '根据今早起床 ' + rec.wake + ' 估算' }
}

function toLocalValue(dateStr, timeStr) {
  if (!dateStr || !timeStr) return ''
  return dateStr + 'T' + timeStr
}

function splitLocalValue(v) {
  if (!v) return { date: '', time: '' }
  const s = String(v).replace(' ', 'T')
  const [d, t] = s.split('T')
  return { date: d || '', time: (t || '').slice(0, 5) }
}

function compactDateLabel(isoDate, emptyLabel) {
  const s = String(isoDate || '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return emptyLabel
  const y = +s.slice(0, 4)
  const mo = +s.slice(5, 7)
  const d = +s.slice(8, 10)
  if (y === new Date().getFullYear()) return mo + '/' + d
  return String(y).slice(-2) + '/' + mo + '/' + d
}


function stateFromCluster(c) {
  const now = new Date()
  if (!c) {
    const startDate = dateUtil.formatDate(now)
    const startTimeOnly = dateUtil.pad(now.getHours()) + ':' + dateUtil.pad(now.getMinutes())
    const startDateTime = startDate + ' ' + startTimeOnly
    const pre = applyNewClusterPrefill(startDateTime)
    return {
      id: '',
      startLocal: toLocalValue(startDate, startTimeOnly),
      endLocal: '',
      seizures: pre.seizures,
      context: pre.context,
      note: '',
      prefillN: pre.prefillN,
      wakeHint: pre.wakeHint
    }
  }
  const ctx = Object.assign(emptyContext(), c.context || {})
  if (ctx.scene === '被抱着') ctx.scene = '抱着'
  ctx.videos = (ctx.videos || []).map((v) => Object.assign({}, v, {
    sizeMb: ((v.size || 0) / (1024 * 1024)).toFixed(1)
  }))
  const wake = inferWake(c.startTime)
  return {
    id: c.id,
    startLocal: toLocalValue(dateUtil.toPickerDate(c.startTime), dateUtil.toPickerTime(c.startTime)),
    endLocal: c.endTime
      ? toLocalValue(dateUtil.toPickerDate(c.endTime), dateUtil.toPickerTime(c.endTime))
      : '',
    seizures: (c.seizures || []).map((s) => Object.assign({}, emptySeizure(), s, {
      durationSec: s.durationSec != null ? String(s.durationSec) : '',
      count: s.count != null ? String(s.count) : '1'
    })),
    context: ctx,
    note: c.note || '',
    prefillN: 0,
    wakeHint: wake.hint
  }
}

function renderSeizures(seizures) {
  return seizures.map((s, idx) => `
    <div class="seizure-card" data-sz="${idx}">
      <div class="row-between mb-8">
        <strong>发作${idx + 1}</strong>
        ${seizures.length > 1 ? `<button type="button" class="btn sm danger" data-rm-sz="${idx}">移除</button>` : ''}
      </div>
      <div class="section-label">类型</div>
      <div class="chip-wrap">
        ${C.SEIZURE_TYPES.map((t) => `
          <button type="button" class="chip ${s.type === t ? 'active' : ''}" data-set-type="${idx}" data-t="${escapeHtml(t)}">${escapeHtml(t)}</button>
        `).join('')}
      </div>
      <div class="field mt-8">
        <label>次数 <span class="req">*</span></label>
        <input type="number" min="1" inputmode="numeric" data-count="${idx}" value="${escapeHtml(s.count)}" />
      </div>
      ${s.type === C.SEIZURE_TYPE_TONIC ? `
        <div class="field">
          <label>持续秒数（可选）</label>
          <input type="number" min="0" inputmode="numeric" data-dur="${idx}" value="${escapeHtml(s.durationSec)}" placeholder="如 3" />
        </div>` : ''}
      ${s.type === C.SEIZURE_TYPE_OTHER ? `
        <div class="field">
          <label>具体情况</label>
          <input type="text" data-other="${idx}" value="${escapeHtml(s.otherDetail)}" placeholder="请描述" />
        </div>` : ''}
    </div>
  `).join('')
}

function renderForm(state) {
  const ctx = state.context
  const showSleep = (ctx.postSigns || []).indexOf('睡觉') >= 0
  const showSceneOther = ctx.scene === '其他'
  const showTriggerOther = (ctx.triggers || []).indexOf('其他') >= 0
  const showPreOther = (ctx.preSigns || []).indexOf('其他') >= 0
  const showPostOther = (ctx.postSigns || []).indexOf('其他') >= 0
  const showExerciseEat = ctx.exercise && ctx.exercise !== '无'

  return `
    ${topbar(state.id ? '编辑串次' : '发作串次', { back: true, backHash: state.id ? '#/record' : '#/' })}
    <div class="page" data-page="cluster-form">
      <div class="card">
        <div class="card-title">1. 时间</div>
        <div class="dt-row">
          <span class="dt-lbl">开始 <span class="req">*</span></span>
          <label class="dt-date">
            <span class="dt-date-text">${escapeHtml(compactDateLabel(splitLocalValue(state.startLocal).date, '日期'))}</span>
            <input type="date" id="startDate" value="${escapeHtml(splitLocalValue(state.startLocal).date)}" />
          </label>
          <input type="time" id="startTime" value="${escapeHtml(splitLocalValue(state.startLocal).time)}" />
        </div>
        <div class="dt-row">
          <span class="dt-lbl">结束</span>
          <label class="dt-date">
            <span class="dt-date-text">${escapeHtml(compactDateLabel(splitLocalValue(state.endLocal).date, '—'))}</span>
            <input type="date" id="endDate" value="${escapeHtml(splitLocalValue(state.endLocal).date)}" />
          </label>
          <input type="time" id="endTime" value="${escapeHtml(splitLocalValue(state.endLocal).time)}" />
        </div>
      </div>

      <div class="card">
        <div class="card-title">2. 发作列表</div>
        <div id="seizure-list">${renderSeizures(state.seizures)}</div>
        <button type="button" class="btn secondary" id="add-sz">+ 再添加一次发作</button>
      </div>

      <div class="card">
        <div class="card-title">3. 本串情境</div>
        ${state.prefillN ? `<p class="muted mb-8">已按相近时刻 ${state.prefillN} 次记录预填</p>` : ''}
        <div class="section-label">场景</div>
        ${chipHtml(C.SCENE, ctx.scene, { field: 'scene' })}
        ${showSceneOther ? `<div class="field mt-8"><label>场景其他</label><input type="text" id="sceneOther" value="${escapeHtml(ctx.sceneOther)}" /></div>` : ''}

        <div class="section-label">发作期表现（可多选）</div>
        ${chipHtml(C.PRE_SIGNS, ctx.preSigns, { multi: true, field: 'preSigns' })}
        ${showPreOther ? `<div class="field mt-8"><label>发作期其他</label><input type="text" id="preOther" value="${escapeHtml(ctx.preOther)}" /></div>` : ''}

        <div class="section-label">发作后表现（可多选）</div>
        ${chipHtml(C.POST_SIGNS, ctx.postSigns, { multi: true, field: 'postSigns' })}
        ${showPostOther ? `<div class="field mt-8"><label>发作后其他</label><input type="text" id="postOther" value="${escapeHtml(ctx.postOther)}" /></div>` : ''}
        ${showSleep ? `<div class="field mt-8"><label>睡多久（分钟）</label><input type="number" id="sleepMinutes" value="${escapeHtml(ctx.sleepMinutes)}" /></div>` : ''}

        <div class="section-label">诱因（可多选）</div>
        ${chipHtml(C.TRIGGERS, ctx.triggers, { multi: true, field: 'triggers' })}
        ${showTriggerOther ? `<div class="field mt-8"><label>诱因其他</label><input type="text" id="triggerOther" value="${escapeHtml(ctx.triggerOther)}" /></div>` : ''}

        <div class="switch-row">
          <span>今天发烧</span>
          <input type="checkbox" class="switch" id="fever" ${ctx.fever ? 'checked' : ''} />
        </div>
        ${ctx.fever ? `<div class="field"><label>体温 ℃</label><input type="number" step="0.1" id="feverTemp" value="${escapeHtml(ctx.feverTemp)}" placeholder="如 38.5" /></div>` : ''}

        <div class="section-label">已经运动</div>
        ${chipHtml(C.EXERCISE, ctx.exercise, { field: 'exercise' })}
        ${showExerciseEat ? `
          <div class="section-label">运动中饮食</div>
          ${chipHtml(C.EXERCISE_EAT, ctx.exerciseAte, { field: 'exerciseAte' })}
        ` : ''}

        <div class="section-label">距吃饭</div>
        ${chipHtml(C.MEAL_RELATION, ctx.mealRelation, { field: 'mealRelation' })}

        <div class="section-label">距离睡眠</div>
        <p class="muted mb-8">${escapeHtml(state.wakeHint || '未找到睡眠记录，请手选')}</p>
        ${chipHtml(C.WAKE_RELATION, ctx.wakeRelation, { field: 'wakeRelation' })}

        <div class="switch-row">
          <span>有视频</span>
          <input type="checkbox" class="switch" id="hasVideo" ${ctx.hasVideo ? 'checked' : ''} />
        </div>
        <div class="mt-8" id="video-section" style="${ctx.hasVideo ? '' : 'display:none'}">
          <input type="file" id="videoFile" accept="video/*" capture="environment" style="width:100%" />
          <p class="fab-hint">最长约 ${C.VIDEO_MAX_DURATION}s，≤${C.VIDEO_MAX_SIZE_MB}MB；保存在本机 IndexedDB</p>
          <div id="video-list">
            ${(ctx.videos || []).map((v, i) => `
              <div class="video-item">
                <span>${escapeHtml(v.name || v.id)} · ${v.sizeMb || ((v.size || 0) / 1048576).toFixed(1)}MB</span>
                <span>
                  <button type="button" class="btn sm secondary" data-play-vid="${i}">播放</button>
                  <button type="button" class="btn sm danger" data-del-vid="${i}">删</button>
                </span>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">4. 备注</div>
        <div class="field">
          <textarea id="note" placeholder="可选备注">${escapeHtml(state.note)}</textarea>
        </div>
      </div>

      <button type="button" class="btn" id="save-cluster">保存</button>
      ${state.id ? `<button type="button" class="btn danger mt-8" id="del-cluster">删除本串</button>` : ''}
    </div>`
}

function toggleExclusive(arr, v, noneLabel) {
  let next = (arr || []).slice()
  if (v === noneLabel) return [noneLabel]
  next = next.filter((x) => x !== noneLabel)
  const i = next.indexOf(v)
  if (i >= 0) next.splice(i, 1)
  else next.push(v)
  return next
}

export function renderClusterForm(query = {}) {
  const cluster = query.id ? storage.getClusterById(query.id) : null
  let state = stateFromCluster(cluster)

  const html = renderForm(state)

  queueMicrotask(() => {
    const root = document.getElementById('app')
    const remount = () => {
      root.innerHTML = renderForm(state)
      bindAll()
    }

    function readScalarInputs() {
      const sd = root.querySelector('#startDate')
      const st = root.querySelector('#startTime')
      if (sd || st) state.startLocal = toLocalValue(sd && sd.value, st && st.value)
      const ed = root.querySelector('#endDate')
      const et = root.querySelector('#endTime')
      if (ed || et) state.endLocal = toLocalValue(ed && ed.value, et && et.value)
      const note = root.querySelector('#note')
      if (note) state.note = note.value
      const so = root.querySelector('#sceneOther')
      if (so) state.context.sceneOther = so.value
      const to = root.querySelector('#triggerOther')
      if (to) state.context.triggerOther = to.value
      const po = root.querySelector('#preOther')
      if (po) state.context.preOther = po.value
      const pso = root.querySelector('#postOther')
      if (pso) state.context.postOther = pso.value
      const sm = root.querySelector('#sleepMinutes')
      if (sm) state.context.sleepMinutes = sm.value
      const ft = root.querySelector('#feverTemp')
      if (ft) state.context.feverTemp = ft.value
      root.querySelectorAll('[data-count]').forEach((el) => {
        const i = +el.dataset.count
        if (state.seizures[i]) state.seizures[i].count = el.value
      })
      root.querySelectorAll('[data-dur]').forEach((el) => {
        const i = +el.dataset.dur
        if (state.seizures[i]) state.seizures[i].durationSec = el.value
      })
      root.querySelectorAll('[data-other]').forEach((el) => {
        const i = +el.dataset.other
        if (state.seizures[i]) state.seizures[i].otherDetail = el.value
      })
    }

    function bindAll() {
      bindNav(root)
      function refreshCompactDate(inputId, emptyLabel) {
        const input = root.querySelector('#' + inputId)
        const wrap = input && input.closest('.dt-date')
        const textEl = wrap && wrap.querySelector('.dt-date-text')
        if (textEl) textEl.textContent = compactDateLabel(input.value, emptyLabel)
      }
      function onStartDtChange() {
        readScalarInputs()
        refreshCompactDate('startDate', '日期')
        if (state.id) return
        const keptNote = state.note
        const keptEnd = state.endLocal
        const keptVideos = (state.context.videos || []).slice()
        const keptHasVideo = !!state.context.hasVideo
        const startDateTime = (state.startLocal || '').replace('T', ' ')
        const pre = applyNewClusterPrefill(startDateTime)
        pre.context.videos = keptVideos
        pre.context.hasVideo = keptHasVideo
        state.context = pre.context
        state.seizures = pre.seizures
        state.prefillN = pre.prefillN
        state.wakeHint = pre.wakeHint
        state.note = keptNote
        state.endLocal = keptEnd
        remount()
      }
      root.querySelector('#startDate')?.addEventListener('change', onStartDtChange)
      root.querySelector('#startTime')?.addEventListener('change', onStartDtChange)
      function onEndDtChange() {
        readScalarInputs()
        refreshCompactDate('endDate', '—')
      }
      root.querySelector('#endDate')?.addEventListener('change', onEndDtChange)
      root.querySelector('#endTime')?.addEventListener('change', onEndDtChange)
      root.querySelector('#add-sz')?.addEventListener('click', () => {
        readScalarInputs()
        state.seizures.push(emptySeizure())
        remount()
      })
      root.querySelectorAll('[data-rm-sz]').forEach((btn) => {
        btn.addEventListener('click', () => {
          readScalarInputs()
          state.seizures.splice(+btn.dataset.rmSz, 1)
          remount()
        })
      })
      root.querySelectorAll('[data-set-type]').forEach((btn) => {
        btn.addEventListener('click', () => {
          readScalarInputs()
          const idx = +btn.dataset.setType
          const t = btn.dataset.t
          state.seizures[idx].type = t
          if (t !== C.SEIZURE_TYPE_TONIC) state.seizures[idx].durationSec = ''
          if (t !== C.SEIZURE_TYPE_OTHER) state.seizures[idx].otherDetail = ''
          remount()
        })
      })

      root.querySelectorAll('[data-chip-field]').forEach((wrap) => {
        const field = wrap.dataset.chipField
        const multi = wrap.dataset.multi === '1'
        wrap.querySelectorAll('[data-chip]').forEach((chip) => {
          chip.addEventListener('click', () => {
            readScalarInputs()
            const v = chip.dataset.chip
            if (!multi) {
              state.context[field] = v
              if (field === 'scene' && v !== '其他') state.context.sceneOther = ''
              if (field === 'exercise' && v === '无') state.context.exerciseAte = '不适用'
            } else {
              if (field === 'triggers') {
                if (v === '无') state.context.triggers = ['无']
                else {
                  let arr = (state.context.triggers || []).filter((x) => x !== '无')
                  const i = arr.indexOf(v)
                  if (i >= 0) arr.splice(i, 1)
                  else arr.push(v)
                  if (!arr.length) arr = ['无']
                  state.context.triggers = arr
                }
                if ((state.context.triggers || []).indexOf('其他') < 0) state.context.triggerOther = ''
              } else if (field === 'preSigns' || field === 'postSigns') {
                state.context[field] = toggleExclusive(state.context[field], v, C.NONE_SIGN)
                if (field === 'preSigns' && (state.context.preSigns || []).indexOf('其他') < 0) state.context.preOther = ''
                if (field === 'postSigns') {
                  if ((state.context.postSigns || []).indexOf('其他') < 0) state.context.postOther = ''
                  if ((state.context.postSigns || []).indexOf('睡觉') < 0) state.context.sleepMinutes = ''
                }
              } else {
                let arr = (state.context[field] || []).slice()
                const i = arr.indexOf(v)
                if (i >= 0) arr.splice(i, 1)
                else arr.push(v)
                state.context[field] = arr
              }
            }
            remount()
          })
        })
      })

      root.querySelector('#fever')?.addEventListener('change', (e) => {
        readScalarInputs()
        state.context.fever = e.target.checked
        if (!e.target.checked) state.context.feverTemp = ''
        remount()
      })
      root.querySelector('#hasVideo')?.addEventListener('change', (e) => {
        readScalarInputs()
        state.context.hasVideo = e.target.checked
        remount()
      })

      root.querySelector('#videoFile')?.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0]
        if (!file) return
        try {
          toast('处理视频…')
          const meta = await videoUtil.saveVideoFile(file)
          meta.sizeMb = ((meta.size || 0) / (1024 * 1024)).toFixed(1)
          readScalarInputs()
          state.context.videos = (state.context.videos || []).concat([meta])
          state.context.hasVideo = true
          toast('已保存到本地')
          remount()
        } catch (err) {
          toast((err && err.message) || '上传失败')
        }
      })

      root.querySelectorAll('[data-del-vid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const idx = +btn.dataset.delVid
          const ok = await confirmDialog({ title: '删除视频？', danger: true })
          if (!ok) return
          readScalarInputs()
          const v = state.context.videos[idx]
          await videoUtil.removeLocalVideo(v)
          state.context.videos.splice(idx, 1)
          remount()
        })
      })

      root.querySelectorAll('[data-play-vid]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const v = state.context.videos[+btn.dataset.playVid]
          try {
            const url = await videoUtil.getVideoObjectURL(v)
            if (!url) { toast('找不到视频'); return }
            const w = window.open('', '_blank')
            if (w) {
              w.document.write(`<video src="${url}" controls autoplay style="width:100%;max-height:100vh"></video>`)
            } else {
              const a = document.createElement('a')
              a.href = url; a.target = '_blank'; a.click()
            }
          } catch (e) {
            toast('播放失败')
          }
        })
      })

      root.querySelector('#save-cluster')?.addEventListener('click', () => {
        readScalarInputs()
        const startParts = splitLocalValue(state.startLocal)
        if (!startParts.date || !startParts.time) {
          toast('请填写开始时间'); return
        }
        if (!state.seizures.length) { toast('请至少添加一次发作'); return }
        for (let i = 0; i < state.seizures.length; i++) {
          const s = state.seizures[i]
          if (!s.type) { toast(`发作${i + 1}请选类型`); return }
          if (!s.count || parseInt(s.count, 10) < 1) { toast(`发作${i + 1}次数无效`); return }
          if (s.type === C.SEIZURE_TYPE_OTHER && !(s.otherDetail || '').trim()) {
            toast(`发作${i + 1}请填写具体情况`); return
          }
        }
        const startTime = dateUtil.combineDateTime(startParts.date, startParts.time)
        const endDateRaw = (root.querySelector('#endDate') && root.querySelector('#endDate').value) || ''
        const endTimeRaw = (root.querySelector('#endTime') && root.querySelector('#endTime').value) || ''
        let endTime = ''
        if (endTimeRaw) {
          const endDate = endDateRaw || startParts.date
          if (endDate) endTime = dateUtil.combineDateTime(endDate, endTimeRaw)
        }
        const seizures = state.seizures.map((s) => ({
          id: s.id || storage.uid('sz'),
          type: s.type,
          count: parseInt(s.count, 10) || 1,
          durationSec: s.type === C.SEIZURE_TYPE_TONIC && s.durationSec !== ''
            ? parseInt(s.durationSec, 10) || null
            : null,
          otherDetail: s.type === C.SEIZURE_TYPE_OTHER ? (s.otherDetail || '').trim() : ''
        }))
        const ctx = Object.assign({}, state.context)
        if (!ctx.triggers || !ctx.triggers.length) ctx.triggers = ['无']
        if (ctx.scene !== '其他') ctx.sceneOther = ''
        if ((ctx.triggers || []).indexOf('其他') < 0) ctx.triggerOther = ''
        if ((ctx.preSigns || []).indexOf('其他') < 0) ctx.preOther = ''
        if ((ctx.postSigns || []).indexOf('其他') < 0) ctx.postOther = ''
        ctx.sleepMinutes = (ctx.postSigns || []).indexOf('睡觉') >= 0 && ctx.sleepMinutes !== ''
          ? parseInt(ctx.sleepMinutes, 10) || null
          : null
        ctx.hasVideo = !!(ctx.hasVideo || (ctx.videos && ctx.videos.length))
        ctx.videos = (ctx.videos || []).map((v) => {
          const copy = Object.assign({}, v)
          delete copy.sizeMb
          return copy
        })
        const existing = state.id ? storage.getClusterById(state.id) : null
        const cluster = {
          id: state.id || storage.uid('cl'),
          startTime,
          endTime,
          seizures,
          context: ctx,
          note: state.note || '',
          source: state.id ? 'edit' : 'manual',
          createdAt: existing?.createdAt || new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
        storage.upsertCluster(cluster)
        try { cloud.schedulePush() } catch (e) { /* ignore */ }
        toast('已保存')
        setTimeout(() => { location.hash = '#/' }, 350)
      })

      root.querySelector('#del-cluster')?.addEventListener('click', async () => {
        if (!state.id) return
        const ok = await confirmDialog({ title: '删除本串？', content: '本地视频也会删除', danger: true })
        if (!ok) return
        for (const v of (state.context.videos || [])) await videoUtil.removeLocalVideo(v)
        storage.deleteCluster(state.id)
        location.hash = '#/'
      })
    }

    bindAll()
  })

  return html
}

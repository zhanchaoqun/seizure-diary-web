import * as storage from '../storage.js'
import * as reports from '../reports.js'
import * as dateUtil from '../date.js'
import { PERIODS } from '../constants.js'
import { topbar, bindNav, escapeHtml, toast } from '../ui.js'
import * as cloud from '../cloud-sync.js'

function clusterTags(c) {
  const typeTags = []
  const seen = {}
  ;(c.seizures || []).forEach((s) => {
    if (s.type && !seen[s.type]) { seen[s.type] = 1; typeTags.push(s.type) }
  })
  return typeTags
}

function buildItemsFromRegimen(regimen) {
  const items = []
  if (!regimen || !regimen.meds) return items
  regimen.meds.forEach((m) => {
    PERIODS.forEach((p) => {
      const dose = m[p.key]
      if (dose === '' || dose == null) return
      items.push({
        id: storage.uid('dose'),
        period: p.key,
        name: m.name,
        dose: String(dose),
        unit: m.unit || '',
        takenAt: '',
        takenTimeOnly: '',
        taken: false
      })
    })
  })
  return items
}

function todayMedsState() {
  const today = storage.formatToday()
  const regimen = storage.getCurrentRegimen(today)
  const daily = storage.getDailyDoses(today)
  const expected = []
  if (regimen && regimen.meds) {
    regimen.meds.forEach((m) => {
      PERIODS.forEach((p) => {
        const dose = m[p.key]
        if (dose === '' || dose == null) return
        expected.push({ period: p.key, name: m.name })
      })
    })
  }
  const items = (daily && daily.items) || []
  const periods = PERIODS.map((p) => {
    const slots = expected.filter((e) => e.period === p.key)
    if (!slots.length) return null
    const taken = slots.filter((slot) => {
      const match = items.find((i) => i.period === slot.period && i.name === slot.name)
      return !!(match && (match.takenAt || match.taken))
    }).length
    return { key: p.key, label: p.label, taken, total: slots.length, done: taken === slots.length && slots.length > 0 }
  }).filter(Boolean)
  const medsTaken = periods.reduce((s, p) => s + p.taken, 0)
  const medsTotal = periods.reduce((s, p) => s + p.total, 0)
  return {
    today,
    regimen,
    hasRegimen: !!(regimen && expected.length),
    periods,
    medsTaken,
    medsTotal
  }
}

function togglePeriod(periodKey) {
  const today = storage.formatToday()
  const regimen = storage.getCurrentRegimen(today)
  if (!regimen) { toast('暂无调药方案'); return false }
  const record = storage.getDailyDoses(today)
  let items = record && record.items && record.items.length
    ? record.items.map((i) => Object.assign({}, i))
    : buildItemsFromRegimen(regimen)
  const periodItems = items.filter((i) => i.period === periodKey)
  if (!periodItems.length) { toast('该时段无剂量'); return false }
  const allTaken = periodItems.every((i) => i.taken || i.takenAt)
  const now = dateUtil.nowDateTime()
  items = items.map((i) => {
    if (i.period !== periodKey) return i
    if (allTaken) return Object.assign({}, i, { taken: false, takenAt: '', takenTimeOnly: '' })
    return Object.assign({}, i, {
      taken: true,
      takenAt: now,
      takenTimeOnly: dateUtil.toPickerTime(now)
    })
  })
  storage.saveDailyDoses(today, {
    date: today,
    regimenId: regimen.id || '',
    items,
    updatedAt: new Date().toISOString()
  })
  try { cloud.schedulePush() } catch (e) { /* ignore */ }
  return true
}


function daysDiagnosed(diagnosedAt) {
  const raw = String(diagnosedAt || '').slice(0, 10)
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const diagLocalMidnight = new Date(+m[1], +m[2] - 1, +m[3])
  const now = new Date()
  const todayLocalMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.floor((todayLocalMidnight - diagLocalMidnight) / 86400000)
}

function emptySleep(dateStr) {
  return { date: dateStr, bedtime: '', wake: '', naps: [], updatedAt: new Date().toISOString() }
}

export function renderHome() {
  const settings = storage.getSettings()
  const gender = (settings.gender || '').trim()
  const ageText = (settings.ageText || '').trim()
  const diagnosedAt = (settings.diagnosedAt || '').slice(0, 10)
  const summary = reports.summary()
  const all = storage.getClusters()
  const today = storage.formatToday()
  const todayList = all.filter((c) => (c.startTime || '').slice(0, 10) === today)
  const todayClusterCount = todayList.length
  const todaySeizureCount = todayList.reduce((s, c) => s + reports.clusterTotalCount(c), 0)
  const recent = all.slice(0, 5).map((c) => ({
    id: c.id,
    startTime: c.startTime,
    total: reports.clusterTotalCount(c),
    typeTags: clusterTags(c),
    sceneText: (c.context && (c.context.sceneOther || c.context.scene)) || '—'
  }))
  const meds = todayMedsState()
  const sleep = storage.getDailySleep(today) || emptySleep(today)

  const days = daysDiagnosed(diagnosedAt)
  const heroTags = []
  if (gender) heroTags.push(`<span class="hero-tag">${escapeHtml(gender)}</span>`)
  if (ageText) heroTags.push(`<span class="hero-tag">${escapeHtml(ageText)}</span>`)
  if (days == null) {
    heroTags.push('<span class="hero-tag muted">未填确诊日</span>')
  } else {
    heroTags.push(`<span class="hero-tag">已确诊 ${days} 天</span>`)
  }
  if (todayClusterCount > 0) {
    heroTags.push('<span class="hero-tag warn">今日有发作</span>')
  } else {
    heroTags.push('<span class="hero-tag ok">今日无发作</span>')
  }

  const html = `
    ${topbar('芽宝恢复日记')}
    <div class="page" data-page="home">
      <div class="card home-hero">
        <div class="hero-title">芽宝恢复日记</div>
        <div class="hero-sub muted">家庭招呼记录</div>
        <div class="hero-tags">${heroTags.join('')}</div>
        <div class="stat-row mt-12">
          <div class="stat-box">
            <div class="stat-box-num">${summary.clusterCount}</div>
            <div class="stat-box-label">串次</div>
          </div>
          <div class="stat-box">
            <div class="stat-box-num">${summary.totalSeizures}</div>
            <div class="stat-box-label">总次数</div>
          </div>
          <div class="stat-box">
            <div class="stat-box-num">${summary.regimenCount}</div>
            <div class="stat-box-label">调药</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">快捷记录</div>
        <div class="quick-grid">
          <button type="button" class="quick-tile" data-nav="#/cluster-form">
            <span class="quick-tile-ico">⚡</span>
            <span class="quick-tile-lbl">发作串次</span>
          </button>
          <button type="button" class="quick-tile" data-nav="#/regimen-form">
            <span class="quick-tile-ico">📋</span>
            <span class="quick-tile-lbl">调药记录</span>
          </button>
          <button type="button" class="quick-tile" data-nav="#/other-form">
            <span class="quick-tile-ico">✏️</span>
            <span class="quick-tile-lbl">其他</span>
          </button>
        </div>
      </div>

      <div class="card meds-card">
        <div class="section-head">
          <div class="card-title" style="margin-bottom:0">用药</div>
          ${meds.hasRegimen ? `<span class="muted">已服 ${meds.medsTaken}/${meds.medsTotal}</span>` : ''}
        </div>
        ${meds.hasRegimen ? `
          <div class="period-row">
            ${meds.periods.map((p) => `
              <button type="button" class="period-chip ${p.done ? 'done' : ''}" data-period="${escapeHtml(p.key)}">
                ${escapeHtml(p.label)} ${p.done ? '✓' : '○'}
              </button>
            `).join('')}
          </div>
        ` : '<div class="muted">暂无调药方案，点「调药记录」添加</div>'}
      </div>

      <div class="card">
        <div class="card-title">睡眠记录</div>
        <div class="sleep-pair">
          <div class="sleep-cell">
            <label for="sleep-bedtime">昨晚入睡</label>
            <input type="time" id="sleep-bedtime" value="${escapeHtml(sleep.bedtime || '')}" />
          </div>
          <div class="sleep-cell">
            <label for="sleep-wake">今早起床</label>
            <input type="time" id="sleep-wake" value="${escapeHtml(sleep.wake || '')}" />
          </div>
        </div>
        <div class="section-label">白天小睡</div>
        ${(sleep.naps || []).map((n, i) => `
          <div class="nap-row">
            <span class="muted">${escapeHtml(n.start || '')} 至 ${escapeHtml(n.end || '')}</span>
            <button type="button" class="btn sm ghost" data-del-nap="${i}">删</button>
          </div>
        `).join('')}
        <div class="nap-add">
          <input type="time" id="nap-start" aria-label="开始" />
          <span class="muted">至</span>
          <input type="time" id="nap-end" aria-label="结束" />
          <button type="button" class="btn sm" id="add-nap">+</button>
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <div class="card-title" style="margin-bottom:0">今日</div>
          <span class="muted">发作 ${todayClusterCount} 串 · ${todaySeizureCount} 次</span>
        </div>
        ${todayList.length ? todayList.map((c) => `
          <div class="list-row" data-nav="#/cluster-form?id=${encodeURIComponent(c.id)}">
            <div>
              <div class="list-title">${escapeHtml((c.startTime || '').slice(11, 16))}</div>
              <div class="list-sub">${clusterTags(c).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('') || '—'}</div>
            </div>
            <div class="list-right">×${reports.clusterTotalCount(c)}</div>
          </div>
        `).join('') : '<div class="muted">今日暂无发作</div>'}
      </div>

      <div class="card">
        <div class="section-head">
          <div class="card-title" style="margin-bottom:0">最近串次</div>
          <button type="button" class="section-link" data-nav="#/record">全部</button>
        </div>
        ${recent.length ? recent.map((r) => `
          <div class="list-row" data-nav="#/cluster-form?id=${encodeURIComponent(r.id)}">
            <div>
              <div class="list-title">${escapeHtml(r.startTime)}</div>
              <div class="list-sub">${r.typeTags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')} 共${r.total}次 · ${escapeHtml(r.sceneText)}</div>
            </div>
          </div>
        `).join('') : '<div class="muted">暂无记录，点击上方「发作串次」添加</div>'}
      </div>
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)

    function persistSleep(next) {
      const rec = Object.assign(emptySleep(today), storage.getDailySleep(today) || {}, next, {
        date: today,
        updatedAt: new Date().toISOString()
      })
      storage.saveDailySleep(today, rec)
    }

    root.querySelectorAll('[data-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (togglePeriod(btn.dataset.period)) {
          location.hash = '#/'
          window.dispatchEvent(new HashChangeEvent('hashchange'))
        }
      })
    })

    root.querySelector('#sleep-bedtime')?.addEventListener('change', (e) => {
      persistSleep({ bedtime: e.target.value })
    })
    root.querySelector('#sleep-wake')?.addEventListener('change', (e) => {
      persistSleep({ wake: e.target.value })
    })
    root.querySelector('#add-nap')?.addEventListener('click', () => {
      const start = root.querySelector('#nap-start')?.value || ''
      const end = root.querySelector('#nap-end')?.value || ''
      if (!start || !end) { toast('请填写小睡开始和结束'); return }
      const cur = storage.getDailySleep(today) || emptySleep(today)
      const naps = (cur.naps || []).concat([{ id: storage.uid('nap'), start, end }])
      persistSleep({ bedtime: cur.bedtime || '', wake: cur.wake || '', naps })
      location.hash = '#/'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    root.querySelectorAll('[data-del-nap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cur = storage.getDailySleep(today) || emptySleep(today)
        const naps = (cur.naps || []).slice()
        naps.splice(+btn.dataset.delNap, 1)
        persistSleep({ bedtime: cur.bedtime || '', wake: cur.wake || '', naps })
        location.hash = '#/'
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
    })
  })
  return html
}

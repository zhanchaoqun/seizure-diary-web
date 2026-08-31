import * as storage from '../storage.js'
import * as reports from '../reports.js'
import * as exporters from '../exporters.js'
import { SEIZURE_TYPES, TYPE_COLORS } from '../constants.js'
import { topbar, bindNav, escapeHtml, toast, patientCardHtml } from '../ui.js'

const PERIODS = [30, 90, 183]
const PERIOD_LABEL = { 30: '近一月', 90: '近三月', 183: '近半年' }

function drawDateChart(canvas, mode, days) {
  const seriesData = reports.byDateSeries(mode, days)
  const ctx = canvas.getContext('2d')
  const dpr = window.devicePixelRatio || 1
  const W = canvas.clientWidth || 340
  const H = 200
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#FAFBFC'
  ctx.fillRect(0, 0, W, H)
  const padL = 28, padR = 10, padT = 16, padB = 36
  const dates = seriesData.dates
  if (!dates.length) {
    ctx.fillStyle = '#8E8E93'
    ctx.font = '12px sans-serif'
    ctx.fillText('该时段无发作记录', W / 2 - 48, H / 2)
    return seriesData.markers
  }
  let maxV = 1
  seriesData.series.forEach((s) => s.data.forEach((v) => { if (v > maxV) maxV = v }))
  const xAt = (i) => padL + (dates.length <= 1 ? (W - padL - padR) / 2 : i * (W - padL - padR) / (dates.length - 1))
  seriesData.markers.forEach((m) => {
    const i = dates.indexOf(m.date)
    if (i < 0) return
    const x = xAt(i)
    ctx.strokeStyle = '#FF3B30'
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(x, padT)
    ctx.lineTo(x, H - padB)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = '#FF3B30'
    ctx.font = '8px sans-serif'
    ctx.fillText((m.label || '').slice(0, 10), Math.min(x + 2, W - 60), padT + 8)
  })
  seriesData.series.forEach((s, si) => {
    ctx.strokeStyle = TYPE_COLORS[si % TYPE_COLORS.length]
    ctx.fillStyle = TYPE_COLORS[si % TYPE_COLORS.length]
    ctx.lineWidth = 2
    ctx.beginPath()
    s.data.forEach((v, i) => {
      const x = xAt(i)
      const y = H - padB - (v / maxV) * (H - padT - padB)
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.stroke()
    s.data.forEach((v, i) => {
      const x = xAt(i)
      const y = H - padB - (v / maxV) * (H - padT - padB)
      ctx.beginPath()
      ctx.arc(x, y, 3, 0, Math.PI * 2)
      ctx.fill()
    })
  })
  ctx.fillStyle = '#8E8E93'
  ctx.font = '8px sans-serif'
  const step = Math.max(1, Math.ceil(dates.length / 6))
  dates.forEach((d, i) => {
    if (i % step !== 0 && i !== dates.length - 1) return
    ctx.fillText(d.slice(5), xAt(i) - 12, H - 12)
  })
  ctx.font = '9px sans-serif'
  ctx.fillText('0', 4, H - padB)
  ctx.fillText(String(maxV), 4, padT + 8)
  return seriesData.markers
}

function drawHourChart(canvas, days) {
  const { data } = reports.byHourSeries(days)
  const ctx = canvas.getContext('2d')
  const dpr = window.devicePixelRatio || 1
  const W = canvas.clientWidth || 340
  const H = 170
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#FAFBFC'
  ctx.fillRect(0, 0, W, H)
  const maxV = Math.max(1, ...data)
  const padL = 20, padR = 8, padT = 10, padB = 28
  const bw = (W - padL - padR) / 24
  data.forEach((v, i) => {
    const h = (v / maxV) * (H - padT - padB)
    const x = padL + i * bw
    const y = H - padB - h
    ctx.fillStyle = '#007AFF'
    ctx.fillRect(x + 1, y, Math.max(2, bw - 2), h)
  })
  ctx.fillStyle = '#8E8E93'
  ctx.font = '8px sans-serif'
  ;[0, 6, 12, 18, 23].forEach((i) => {
    ctx.fillText(String(i), padL + i * bw, H - 10)
  })
}

function barList(arr) {
  const max = Math.max(1, ...arr.map((x) => x.value))
  return arr.map((x) => {
    const pct = Math.round(x.value / max * 100)
    return `
      <div class="bar-row">
        <div class="name">${escapeHtml(x.name)}</div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        <div class="val">${x.value}</div>
      </div>`
  }).join('') || '<div class="empty">暂无</div>'
}

function progressList(arr) {
  const max = Math.max(1, ...arr.map((x) => x.value))
  return arr.map((x) => {
    const pct = Math.round(x.value / max * 100)
    return `
      <div class="progress-row">
        <div class="progress-head">
          <span>${escapeHtml(x.name)}</span>
          <span>${x.value}</span>
        </div>
        <div class="progress-bar">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
      </div>`
  }).join('')
}

export function renderReport(query = {}) {
  let days = parseInt(query.days, 10)
  if (PERIODS.indexOf(days) < 0) days = 30
  const mode = query.mode === 'med' ? 'med' : 'seizure'
  let dateMode = 'counts'
  const settings = storage.getSettings()
  const summary = reports.summary(days)
  const typeList = SEIZURE_TYPES.map((name, i) => ({
    name,
    value: summary.byType[name] || 0,
    color: TYPE_COLORS[i % TYPE_COLORS.length]
  })).filter((t) => t.value > 0)
  const extraTypes = Object.keys(summary.byType).filter((k) => SEIZURE_TYPES.indexOf(k) < 0 && summary.byType[k] > 0)
  extraTypes.forEach((name, i) => {
    typeList.push({
      name,
      value: summary.byType[name],
      color: TYPE_COLORS[(SEIZURE_TYPES.length + i) % TYPE_COLORS.length]
    })
  })
  const triggers = reports.triggerStats(days)
  const manifestations = reports.manifestationStats(days)
  const rel = reports.relationStats(days)
  const latest = storage.getRegimens()[0] || null
  const currentMeds = latest ? (latest.meds || []).filter((m) => m && m.name) : []
  const medChangeCount = reports.regimensInDays(days).length
  const todayFlag = reports.hasSeizureToday()

  const html = `
    ${topbar('报告')}
    <div class="page" data-page="report">
      <div class="card">
        ${patientCardHtml(settings, { hasSeizureToday: todayFlag })}
      </div>

      <div class="filter-row">
        ${PERIODS.map((d) => `
          <button type="button" class="filter-btn ${days === d ? 'active' : ''}" data-days="${d}">${PERIOD_LABEL[d]}</button>
        `).join('')}
      </div>
      <div class="toggle-row">
        <button type="button" class="toggle-btn ${mode === 'seizure' ? 'active' : ''}" data-mode="seizure">发作统计</button>
        <button type="button" class="toggle-btn ${mode === 'med' ? 'active' : ''}" data-mode="med">用药统计</button>
      </div>

      ${mode === 'seizure' ? `
        <div class="card">
          <div class="section-head">
            <div class="card-title" style="margin-bottom:0">发作趋势（次）</div>
            <span class="muted">共 ${summary.totalSeizures} 次</span>
          </div>
          <div class="tabs" id="date-mode-tabs">
            <button type="button" data-mode="clusters">串次</button>
            <button type="button" class="active" data-mode="counts">总次数</button>
            <button type="button" data-mode="byType">分类型</button>
          </div>
          <div class="chart-wrap"><canvas id="dateChart" height="200"></canvas></div>
          <div id="markers" class="mt-8 muted" style="font-size:12px"></div>
        </div>

        ${typeList.length ? `
        <div class="card">
          <div class="card-title">发作类型（次）</div>
          ${typeList.map((t) => `
            <div class="type-list-item">
              <span class="type-dot" style="background:${t.color}"></span>
              <span>${escapeHtml(t.name)}</span>
              <span class="type-count">${t.value}</span>
            </div>
          `).join('')}
        </div>` : ''}

        ${triggers.length ? `
        <div class="card">
          <div class="card-title">发作诱因（次）</div>
          ${progressList(triggers)}
        </div>` : ''}

        ${manifestations.length ? `
        <div class="card">
          <div class="card-title">发作表现（次）</div>
          <div class="chip-row">
            ${manifestations.map((m) => `<span class="chip static">${escapeHtml(m.name)} ${m.value}</span>`).join('')}
          </div>
        </div>` : ''}

        <div class="card">
          <div class="card-title">按一天中的时刻</div>
          <div class="chart-wrap"><canvas id="hourChart" height="170"></canvas></div>
        </div>

        <div class="card">
          <div class="card-title">关联：睡醒</div>
          ${barList(rel.wake)}
        </div>
        <div class="card">
          <div class="card-title">关联：吃饭</div>
          ${barList(rel.meal)}
        </div>
        <div class="card">
          <div class="card-title">关联：运动</div>
          ${barList(rel.exercise)}
        </div>
      ` : `
        <div class="card">
          <div class="card-title">当前用药方案</div>
          ${currentMeds.length ? currentMeds.map((m) => `
            <div class="med-line">
              <span>${escapeHtml(m.name)}</span>
              <span class="muted">${escapeHtml(reports.formatMedDose(m))}</span>
            </div>
          `).join('') : '<div class="muted">暂无，请在调药记录中添加</div>'}
        </div>
        <div class="card">
          <div class="card-title">调药记录数</div>
          <div class="stat-box-num" style="text-align:center;padding:16px">${medChangeCount}</div>
        </div>
      `}

      <p class="muted" style="text-align:center;padding:8px">注意：该报告包含所选时间段的记录</p>
      <div class="card">
        <div class="card-title">导出数据（JSON / CSV）</div>
        <div class="btn-row">
          <button type="button" class="btn secondary" id="exp-json">导出 JSON</button>
          <button type="button" class="btn secondary" id="exp-csv">导出 CSV</button>
        </div>
      </div>
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
    function setQuery(next) {
      const q = []
      q.push('days=' + (next.days != null ? next.days : days))
      q.push('mode=' + (next.mode || mode))
      location.hash = '#/report?' + q.join('&')
    }
    root.querySelectorAll('[data-days]').forEach((btn) => {
      btn.addEventListener('click', () => setQuery({ days: btn.dataset.days }))
    })
    root.querySelectorAll('.toggle-btn[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => setQuery({ mode: btn.dataset.mode }))
    })
    const dateCanvas = root.querySelector('#dateChart')
    const hourCanvas = root.querySelector('#hourChart')
    const markersEl = root.querySelector('#markers')
    function refreshCharts() {
      if (!dateCanvas) return
      const markers = drawDateChart(dateCanvas, dateMode, days)
      if (hourCanvas) drawHourChart(hourCanvas, days)
      if (markersEl) {
        markersEl.innerHTML = markers.length
          ? '调药标记：' + markers.map((m) => `${escapeHtml(m.date)} ${escapeHtml(m.label)}`).join('；')
          : ''
      }
    }
    if (mode === 'seizure') refreshCharts()
    root.querySelectorAll('#date-mode-tabs [data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        dateMode = btn.dataset.mode
        root.querySelectorAll('#date-mode-tabs button').forEach((b) => b.classList.toggle('active', b === btn))
        refreshCharts()
      })
    })
    root.querySelector('#exp-json')?.addEventListener('click', () => {
      try { exporters.exportJSONFile(); toast('JSON 已下载') } catch (e) { toast('导出失败') }
    })
    root.querySelector('#exp-csv')?.addEventListener('click', () => {
      try { exporters.exportCSVFile(); toast('CSV 已下载') } catch (e) { toast('导出失败') }
    })
    window.addEventListener('resize', refreshCharts, { once: true })
  })

  return html
}

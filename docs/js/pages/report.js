import * as reports from '../reports.js'
import * as exporters from '../exporters.js'
import { SEIZURE_TYPES, TYPE_COLORS } from '../constants.js'
import { topbar, bindNav, escapeHtml, toast } from '../ui.js'

function drawDateChart(canvas, mode) {
  const seriesData = reports.byDateSeries(mode)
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
    ctx.fillText('暂无数据', W / 2 - 30, H / 2)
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

function drawHourChart(canvas) {
  const { data } = reports.byHourSeries()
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

export function renderReport() {
  let dateMode = 'clusters'
  const summary = reports.summary()
  const typeSummary = SEIZURE_TYPES.map((name) => ({ name, value: summary.byType[name] || 0 }))
  const rel = reports.relationStats()

  const html = `
    ${topbar('报告')}
    <div class="page" data-page="report">
      <div class="card">
        <div class="stat-row">
          <div class="stat"><div class="n">${summary.clusterCount}</div><div class="l">串次</div></div>
          <div class="stat"><div class="n">${summary.totalSeizures}</div><div class="l">总次数</div></div>
          <div class="stat"><div class="n">${summary.regimenCount}</div><div class="l">调药</div></div>
        </div>
        <div class="mt-12">
          ${typeSummary.map((t, i) => `
            <div class="bar-row">
              <div class="name" style="width:120px">${escapeHtml(t.name)}</div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, t.value)}%;background:${TYPE_COLORS[i]}"></div></div>
              <div class="val">${t.value}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-title">按日期</div>
        <div class="tabs" id="date-mode-tabs">
          <button type="button" class="active" data-mode="clusters">串次</button>
          <button type="button" data-mode="counts">总次数</button>
          <button type="button" data-mode="byType">分类型</button>
        </div>
        <div class="chart-wrap"><canvas id="dateChart" height="200"></canvas></div>
        <div id="markers" class="mt-8 muted" style="font-size:12px"></div>
      </div>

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

      <div class="btn-row">
        <button type="button" class="btn secondary" id="exp-json">导出 JSON</button>
        <button type="button" class="btn secondary" id="exp-csv">导出 CSV</button>
      </div>
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
    const dateCanvas = root.querySelector('#dateChart')
    const hourCanvas = root.querySelector('#hourChart')
    const markersEl = root.querySelector('#markers')

    function refreshCharts() {
      const markers = drawDateChart(dateCanvas, dateMode)
      drawHourChart(hourCanvas)
      markersEl.innerHTML = markers.length
        ? '调药标记：' + markers.map((m) => `${escapeHtml(m.date)} ${escapeHtml(m.label)}`).join('；')
        : ''
    }
    refreshCharts()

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

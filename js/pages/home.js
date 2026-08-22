import * as storage from '../storage.js'
import * as reports from '../reports.js'
import { topbar, bindNav, escapeHtml } from '../ui.js'

export function renderHome() {
  const settings = storage.getSettings()
  const summary = reports.summary()
  const recent = storage.getClusters().slice(0, 5).map((c) => {
    const typeTags = []
    const seen = {}
    ;(c.seizures || []).forEach((s) => {
      if (!seen[s.type]) { seen[s.type] = 1; typeTags.push(s.type) }
    })
    return {
      id: c.id,
      startTime: c.startTime,
      total: reports.clusterTotalCount(c),
      typeTags,
      sceneText: (c.context && (c.context.sceneOther || c.context.scene)) || '—'
    }
  })

  const html = `
    ${topbar('发作记录')}
    <div class="page" data-page="home">
      <div class="card">
        <div class="row-between">
          <div>
            <div class="muted">患者</div>
            <div style="font-size:20px;font-weight:700">${escapeHtml(settings.patientName || '芽宝')}</div>
          </div>
        </div>
        <div class="stat-row mt-12">
          <div class="stat"><div class="n">${summary.clusterCount}</div><div class="l">串次</div></div>
          <div class="stat"><div class="n">${summary.totalSeizures}</div><div class="l">总次数</div></div>
          <div class="stat"><div class="n">${summary.regimenCount}</div><div class="l">调药</div></div>
        </div>
      </div>

      <div class="shortcut-grid">
        <button type="button" class="shortcut" data-nav="#/cluster-form">
          <span class="ico">⚡</span><span class="lbl">发作串次</span>
        </button>
        <button type="button" class="shortcut" data-nav="#/meds-daily">
          <span class="ico">💊</span><span class="lbl">每日用药</span>
        </button>
        <button type="button" class="shortcut" data-nav="#/regimen-form">
          <span class="ico">📋</span><span class="lbl">调药记录</span>
        </button>
      </div>

      <div class="card mt-12">
        <div class="card-title">
          <span>最近串次</span>
          <button type="button" class="btn sm secondary" data-nav="#/record">全部</button>
        </div>
        ${recent.length ? recent.map((r) => `
          <div class="list-item" data-nav="#/cluster-form?id=${encodeURIComponent(r.id)}">
            <div class="main">
              <div class="title">${escapeHtml(r.startTime)}</div>
              <div class="sub">${r.total} 次 · ${escapeHtml(r.sceneText)}</div>
              <div>${r.typeTags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}</div>
            </div>
          </div>
        `).join('') : '<div class="empty">暂无记录，点上方「发作串次」开始</div>'}
      </div>
    </div>`
  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
  })
  return html
}

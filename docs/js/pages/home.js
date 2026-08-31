import * as storage from '../storage.js'
import * as reports from '../reports.js'
import { topbar, bindNav, escapeHtml, patientCardHtml } from '../ui.js'
import * as cloud from '../cloud-sync.js'
import { getConfigStatus } from '../config.js'

export function renderHome() {
  const settings = storage.getSettings()
  const todayFlag = reports.hasSeizureToday()
  const stats = {
    month: reports.countsInDays(30),
    halfYear: reports.countsInDays(183),
    year: reports.countsInDays(365)
  }
  const recent = storage.getClusters().slice(0, 5).map((c) => {
    const typeTags = []
    const seen = {}
    ;(c.seizures || []).forEach((s) => {
      if (!seen[s.type]) { seen[s.type] = 1; typeTags.push(s.type) }
    })
    const total = reports.clusterTotalCount(c)
    const dur = reports.durationText(c)
    return {
      id: c.id,
      startTime: c.startTime,
      total,
      typeTags,
      right: dur || (total ? total + '次' : '')
    }
  })
  const latest = storage.getRegimens()[0] || null
  const currentMeds = latest ? (latest.meds || []).filter((m) => m && m.name) : []
  const cloudStatus = getConfigStatus()
  const session = cloud.getSessionSummary()
  const loggedIn = !!(session.userId && cloudStatus.configured)
  const showCloudHint = cloudStatus.configured && !loggedIn

  const html = `
    ${topbar('芽宝发作日记')}
    <div class="page" data-page="home">
      <div class="card">
        ${patientCardHtml(settings, { hasSeizureToday: todayFlag })}
      </div>
      ${showCloudHint ? `<p class="muted mb-8 cloud-hint" data-nav="#/mine">未登录云端，点此到「我的」开启家人同步</p>` : ''}

      <div class="stat-row mb-16">
        <div class="stat-box">
          <div class="stat-box-num">${stats.month}</div>
          <div class="stat-box-label">近一月发作</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-num">${stats.halfYear}</div>
          <div class="stat-box-label">近半年发作</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-num">${stats.year}</div>
          <div class="stat-box-label">近一年发作</div>
        </div>
      </div>

      <div class="card">
        <div class="card-title">快捷操作</div>
        <div class="quick-row">
          <button type="button" class="quick-item" data-nav="#/cluster-form">
            <span class="quick-circle quick-orange">+</span>
            <span class="quick-label">发作记录</span>
          </button>
          <button type="button" class="quick-item" data-nav="#/regimen-form">
            <span class="quick-circle quick-blue">+</span>
            <span class="quick-label">调药记录</span>
          </button>
          <button type="button" class="quick-item" data-nav="#/meds-daily">
            <span class="quick-circle quick-green">+</span>
            <span class="quick-label">服药记录</span>
          </button>
        </div>
      </div>

      <div class="card">
        <div class="section-head">
          <div class="card-title" style="margin-bottom:0">最近发作</div>
          <button type="button" class="section-link" data-nav="#/record">查看全部</button>
        </div>
        ${recent.length ? recent.map((r) => `
          <div class="list-row" data-nav="#/cluster-form?id=${encodeURIComponent(r.id)}">
            <div>
              <div class="list-title">${escapeHtml(r.startTime)}</div>
              <div class="list-sub">${r.typeTags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('') || '—'}</div>
            </div>
            <div class="list-right">${escapeHtml(r.right)}</div>
          </div>
        `).join('') : '<div class="muted">暂无记录</div>'}
      </div>

      <div class="card">
        <div class="section-head">
          <div class="card-title" style="margin-bottom:0">当前用药</div>
          <button type="button" class="section-link" data-nav="#/record?sub=regimens">查看全部</button>
        </div>
        ${currentMeds.length ? currentMeds.map((m) => `
          <div class="list-row">
            <div class="list-title">${escapeHtml(m.name)}</div>
            <div class="list-sub">${escapeHtml(reports.formatMedDose(m))}</div>
          </div>
        `).join('') : '<div class="muted">暂无，可在调药记录中添加</div>'}
      </div>
    </div>`
  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
  })
  return html
}

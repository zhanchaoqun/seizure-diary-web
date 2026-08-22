import * as storage from '../storage.js'
import { SEIZURE_TYPES } from '../constants.js'
import * as reports from '../reports.js'
import * as videoUtil from '../video.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'

export function renderRecord(query = {}) {
  const sub = query.sub || 'clusters'
  const typeFilter = query.type || ''
  const clusters = storage.getClusters()
  const regimens = storage.getRegimens()
  const map = storage.getDailyDosesMap()
  const recentDoses = Object.keys(map).sort().reverse().slice(0, 7).map((date) => {
    const rec = map[date]
    const items = rec.items || []
    return { date, total: items.length, taken: items.filter((i) => i.takenAt).length }
  })
  const filtered = typeFilter
    ? clusters.filter((c) => (c.seizures || []).some((s) => s.type === typeFilter))
    : clusters

  const html = `
    ${topbar('记录')}
    <div class="page" data-page="record">
      <div class="tabs">
        <button type="button" class="${sub === 'clusters' ? 'active' : ''}" data-sub="clusters">串次</button>
        <button type="button" class="${sub === 'meds' ? 'active' : ''}" data-sub="meds">用药</button>
        <button type="button" class="${sub === 'regimens' ? 'active' : ''}" data-sub="regimens">调药</button>
      </div>

      ${sub === 'clusters' ? `
        <div class="chip-wrap mb-8">
          <button type="button" class="chip ${!typeFilter ? 'active' : ''}" data-type="">全部</button>
          ${SEIZURE_TYPES.map((t) => `<button type="button" class="chip ${typeFilter === t ? 'active' : ''}" data-type="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}
        </div>
        <button type="button" class="btn mb-8" data-nav="#/cluster-form">+ 新增串次</button>
        <div class="card">
          ${filtered.length ? filtered.map((c) => `
            <div class="list-item">
              <div class="main" data-nav="#/cluster-form?id=${encodeURIComponent(c.id)}">
                <div class="title">${escapeHtml(c.startTime)}</div>
                <div class="sub">${reports.clusterTotalCount(c)} 次 · ${(c.context && (c.context.sceneOther || c.context.scene)) || '—'}</div>
                <div>${(c.seizures || []).map((s) => `<span class="tag">${escapeHtml(s.type)}×${s.count}</span>`).join('')}</div>
              </div>
              <button type="button" class="btn sm danger" data-del-cluster="${escapeHtml(c.id)}">删</button>
            </div>
          `).join('') : '<div class="empty">暂无串次</div>'}
        </div>
      ` : ''}

      ${sub === 'meds' ? `
        <button type="button" class="btn mb-8" data-nav="#/meds-daily">今日用药打卡</button>
        <div class="card">
          ${recentDoses.length ? recentDoses.map((d) => `
            <div class="list-item" data-nav="#/meds-daily?date=${encodeURIComponent(d.date)}">
              <div class="main">
                <div class="title">${escapeHtml(d.date)}</div>
                <div class="sub">已服 ${d.taken}/${d.total}</div>
              </div>
            </div>
          `).join('') : '<div class="empty">暂无每日用药记录</div>'}
        </div>
      ` : ''}

      ${sub === 'regimens' ? `
        <button type="button" class="btn mb-8" data-nav="#/regimen-form">+ 新增调药</button>
        <div class="card">
          ${regimens.length ? regimens.map((r) => `
            <div class="list-item">
              <div class="main" data-nav="#/regimen-form?id=${encodeURIComponent(r.id)}">
                <div class="title">${escapeHtml((r.effectiveAt || '').slice(0, 16))}</div>
                <div class="sub">${escapeHtml((r.meds || []).map((m) => `${m.name} ${[m.morning, m.noon, m.evening].filter((x) => x !== '' && x != null).join('-')}${m.unit || ''}`).join('；') || r.note || '')}</div>
              </div>
              <button type="button" class="btn sm danger" data-del-regimen="${escapeHtml(r.id)}">删</button>
            </div>
          `).join('') : '<div class="empty">暂无调药记录</div>'}
        </div>
      ` : ''}
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
    root.querySelectorAll('[data-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        location.hash = `#/record?sub=${btn.dataset.sub}`
      })
    })
    root.querySelectorAll('[data-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.type
        location.hash = t ? `#/record?sub=clusters&type=${encodeURIComponent(t)}` : '#/record?sub=clusters'
      })
    })
    root.querySelectorAll('[data-del-cluster]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation()
        const id = btn.dataset.delCluster
        const ok = await confirmDialog({ title: '删除串次？', content: '将同时删除关联本地视频', danger: true })
        if (!ok) return
        const c = storage.getClusterById(id)
        if (c && c.context && c.context.videos) {
          for (const v of c.context.videos) await videoUtil.removeLocalVideo(v)
        }
        storage.deleteCluster(id)
        toast('已删除')
        location.hash = '#/record?sub=clusters'
        // force re-render
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
    })
    root.querySelectorAll('[data-del-regimen]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation()
        const ok = await confirmDialog({ title: '删除调药记录？', danger: true })
        if (!ok) return
        storage.deleteRegimen(btn.dataset.delRegimen)
        toast('已删除')
        location.hash = '#/record?sub=regimens'
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
    })
  })
  return html
}

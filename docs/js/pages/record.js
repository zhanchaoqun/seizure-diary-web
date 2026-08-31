import * as storage from '../storage.js'
import { SEIZURE_TYPES, PERIODS } from '../constants.js'
import * as reports from '../reports.js'
import * as videoUtil from '../video.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'

const SUBS = ['clusters', 'regimens', 'meds', 'other']
const SUB_LABELS = { clusters: '发作记录', regimens: '调药记录', meds: '服药记录', other: '其他记录' }
const SUB_ADD = {
  clusters: '#/cluster-form',
  regimens: '#/regimen-form',
  meds: '#/meds-daily',
  other: '#/other-form'
}

function resolveSub(query) {
  if (query.sub && SUBS.indexOf(query.sub) >= 0) return query.sub
  const tab = parseInt(query.tab, 10)
  if (tab === 1) return 'regimens'
  if (tab === 2) return 'meds'
  if (tab === 0) return 'clusters'
  return 'clusters'
}

function periodLabel(key) {
  const p = PERIODS.find((x) => x.key === key)
  return p ? p.label : (key || '')
}

function typeTags(c) {
  const seen = {}
  const tags = []
  ;(c.seizures || []).forEach((s) => {
    if (s.type && !seen[s.type]) { seen[s.type] = 1; tags.push(s.type) }
  })
  return tags
}

export function renderRecord(query = {}) {
  const sub = resolveSub(query)
  const typeFilter = query.type || ''
  const clusters = storage.getClusters()
  const regimens = storage.getRegimens()
  const map = storage.getDailyDosesMap()
  const doseDates = Object.keys(map).sort().reverse()
  const otherNotes = storage.getOtherNotes()
  const filtered = typeFilter
    ? clusters.filter((c) => (c.seizures || []).some((s) => s.type === typeFilter))
    : clusters

  const html = `
    ${topbar('记录')}
    <div class="page page-record" data-page="record">
      <div class="tabs record-tabs">
        <button type="button" class="${sub === 'clusters' ? 'active' : ''}" data-sub="clusters">发作记录</button>
        <button type="button" class="${sub === 'regimens' ? 'active' : ''}" data-sub="regimens">调药记录</button>
        <button type="button" class="${sub === 'meds' ? 'active' : ''}" data-sub="meds">服药记录</button>
        <button type="button" class="${sub === 'other' ? 'active' : ''}" data-sub="other">其他记录</button>
      </div>

      ${sub === 'clusters' ? `
        <div class="chip-wrap mb-8">
          <button type="button" class="chip ${!typeFilter ? 'active' : ''}" data-type="">全部</button>
          ${SEIZURE_TYPES.map((t) => `<button type="button" class="chip ${typeFilter === t ? 'active' : ''}" data-type="${escapeHtml(t)}">${escapeHtml(t)}</button>`).join('')}
        </div>
        <button type="button" class="btn mb-8" data-nav="#/cluster-form">+ 新增发作记录</button>
        ${filtered.length ? filtered.map((c) => {
          const total = reports.clusterTotalCount(c)
          const dur = reports.durationText(c)
          const tags = typeTags(c)
          const note = c.note || (c.context && (c.context.sceneOther || c.context.scene)) || ''
          return `
            <div class="record-card">
              <div class="record-head" data-nav="#/cluster-form?id=${encodeURIComponent(c.id)}">
                <span>${escapeHtml(c.startTime)}</span>
                ${tags.length ? `<span class="type-tag">${escapeHtml(tags.join(' / '))}</span>` : ''}
              </div>
              ${dur ? `<div class="record-line">⏱ 持续${escapeHtml(dur)}</div>` : ''}
              ${total ? `<div class="record-line">次数 ${total} 次</div>` : ''}
              ${note ? `<div class="record-note">${escapeHtml(note)}</div>` : ''}
              <div class="record-actions">
                <button type="button" class="btn sm danger" data-del-cluster="${escapeHtml(c.id)}">删除</button>
              </div>
            </div>`
        }).join('') : '<div class="card muted">暂无发作记录</div>'}
      ` : ''}

      ${sub === 'regimens' ? `
        <button type="button" class="btn mb-8" data-nav="#/regimen-form">+ 新增调药</button>
        ${regimens.length ? regimens.map((r) => `
          <div class="record-card">
            <div class="record-head" data-nav="#/regimen-form?id=${encodeURIComponent(r.id)}">
              <span>${escapeHtml((r.effectiveAt || '').slice(0, 16))}</span>
              <span class="source-tag">调药</span>
            </div>
            <div class="record-line">💊 用药列表</div>
            ${(r.meds || []).map((m) => `
              <div class="med-line">
                <span>${escapeHtml(m.name)}</span>
                <span class="muted">${escapeHtml(reports.formatMedDose(m))}</span>
              </div>
            `).join('')}
            ${r.note ? `<div class="record-note">${escapeHtml(r.note)}</div>` : ''}
            <div class="record-actions">
              <button type="button" class="btn sm danger" data-del-regimen="${escapeHtml(r.id)}">删除</button>
            </div>
          </div>
        `).join('') : '<div class="card muted">暂无调药记录</div>'}
      ` : ''}

      ${sub === 'meds' ? `
        <button type="button" class="btn mb-8" data-nav="#/meds-daily">今日用药打卡</button>
        ${doseDates.length ? doseDates.map((date) => {
          const rec = map[date] || {}
          const items = rec.items || []
          const taken = items.filter((i) => i.takenAt || i.taken).length
          return `
            <div class="record-card" data-nav="#/meds-daily?date=${encodeURIComponent(date)}">
              <div class="record-head">
                <span>${escapeHtml(date)}</span>
                <span class="source-tag">${taken ? '已服药' : '未服药'} ${taken}/${items.length}</span>
              </div>
              ${items.map((it) => `
                <div class="med-line">
                  <span>${escapeHtml(periodLabel(it.period))} ${escapeHtml(it.name)}</span>
                  <span>${escapeHtml((it.dose || '') + (it.unit || ''))}${it.takenAt || it.taken ? '' : ' · 未服'}</span>
                </div>
              `).join('')}
            </div>`
        }).join('') : '<div class="card muted">暂无服药记录</div>'}
      ` : ''}

      ${sub === 'other' ? `
        <button type="button" class="btn mb-8" data-nav="#/other-form">+ 新增其他记录</button>
        ${otherNotes.length ? otherNotes.map((note) => `
          <div class="record-card">
            <div class="record-head" data-nav="#/other-form?id=${encodeURIComponent(note.id)}">
              <span>${escapeHtml(note.datetime)}</span>
              <span class="source-tag">其他</span>
            </div>
            <div class="record-line">${escapeHtml(note.title || '未命名记录')}</div>
            ${note.body ? `<div class="record-note">${escapeHtml(note.body)}</div>` : ''}
            <div class="record-actions">
              <button type="button" class="btn sm danger" data-del-other="${escapeHtml(note.id)}">删除</button>
            </div>
          </div>
        `).join('') : '<div class="card muted">暂无其他记录</div>'}
      ` : ''}

      <button type="button" class="fab" data-nav="${SUB_ADD[sub]}" aria-label="新增${SUB_LABELS[sub]}">+</button>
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
    root.querySelectorAll('[data-del-other]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation()
        const ok = await confirmDialog({ title: '删除其他记录？', danger: true })
        if (!ok) return
        storage.deleteOtherNote(btn.dataset.delOther)
        toast('已删除')
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      })
    })
  })
  return html
}

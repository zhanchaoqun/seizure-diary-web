let toastTimer = null

export function toast(msg, ms = 1800) {
  let el = document.getElementById('ssd-toast')
  if (!el) {
    el = document.createElement('div')
    el.id = 'ssd-toast'
    el.className = 'toast'
    document.body.appendChild(el)
  }
  el.textContent = msg
  el.style.display = 'block'
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { el.style.display = 'none' }, ms)
}

export function confirmDialog({ title, content, confirmText = '确定', cancelText = '取消', danger = false }) {
  return new Promise((resolve) => {
    const mask = document.createElement('div')
    mask.className = 'modal-mask'
    mask.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <h3>${escapeHtml(title || '')}</h3>
        <p>${escapeHtml(content || '')}</p>
        <div class="btn-row">
          <button type="button" class="btn ghost" data-act="cancel">${escapeHtml(cancelText)}</button>
          <button type="button" class="btn ${danger ? 'danger' : ''}" data-act="ok">${escapeHtml(confirmText)}</button>
        </div>
      </div>`
    const close = (v) => { mask.remove(); resolve(v) }
    mask.addEventListener('click', (e) => {
      if (e.target === mask) close(false)
      const act = e.target.closest('[data-act]')
      if (!act) return
      close(act.dataset.act === 'ok')
    })
    document.body.appendChild(mask)
  })
}

export function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function topbar(title, { back = false, backHash = '#/' } = {}) {
  return `
    <div class="topbar">
      ${back ? `<button type="button" class="back" data-nav="${backHash}">‹ 返回</button>` : ''}
      <h1>${escapeHtml(title)}</h1>
    </div>`
}

export function setActiveTab(name) {
  document.querySelectorAll('#bottom-nav a').forEach((a) => {
    a.classList.toggle('active', a.dataset.tab === name)
  })
  const nav = document.getElementById('bottom-nav')
  if (nav) nav.style.display = name ? '' : 'none'
}

export function bindNav(root) {
  root.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault()
      location.hash = el.getAttribute('data-nav')
    })
  })
}

export function chipHtml(labels, selected, { multi = false, field = '' } = {}) {
  const sel = Array.isArray(selected) ? selected : (selected ? [selected] : [])
  return `<div class="chip-wrap" data-chip-field="${escapeHtml(field)}" data-multi="${multi ? '1' : '0'}">
    ${labels.map((label) => {
      const active = sel.indexOf(label) >= 0
      return `<button type="button" class="chip ${active ? 'active' : ''}" data-chip="${escapeHtml(label)}">${escapeHtml(label)}</button>`
    }).join('')}
  </div>`
}

export function diagnosedDays(isoDate) {
  if (!isoDate) return 0
  const raw = String(isoDate).slice(0, 10)
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return 0
  const start = new Date(+m[1], +m[2] - 1, +m[3])
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.max(0, Math.round((today - start) / 86400000))
}

export function patientCardHtml(settings, { hasSeizureToday = false } = {}) {
  const name = (settings && settings.patientName) || '芽宝'
  const letter = String(name).charAt(0) || 'H'
  const gender = (settings && settings.gender) || ''
  const ageText = (settings && settings.ageText) || ''
  const meta = [gender, ageText].filter(Boolean).join(' · ')
  const days = diagnosedDays(settings && settings.diagnosedAt)
  const badges = []
  if (days) badges.push(`<span class="badge">已确诊 ${days} 天</span>`)
  if (hasSeizureToday) badges.push('<span class="badge badge-warn">今天有发作</span>')
  return `
    <div class="patient-card">
      <div class="avatar">${escapeHtml(letter)}</div>
      <div>
        <div class="patient-name">${escapeHtml(name)}</div>
        ${meta ? `<div class="patient-meta">${escapeHtml(meta)}</div>` : ''}
        ${badges.length ? `<div class="badge-row">${badges.join('')}</div>` : ''}
      </div>
    </div>`
}

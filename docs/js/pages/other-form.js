import * as storage from '../storage.js'
import * as dateUtil from '../date.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'

export function renderOtherForm(query = {}) {
  const existing = query.id ? storage.getOtherNoteById(query.id) : null
  const now = dateUtil.nowDateTime()
  const state = {
    id: existing?.id || '',
    date: (existing?.datetime || now).slice(0, 10),
    time: (existing?.datetime || now).slice(11, 16),
    title: existing?.title || '',
    body: existing?.body || ''
  }

  const html = `
    ${topbar(existing ? '编辑其他记录' : '其他记录', { back: true, backHash: '#/' })}
    <div class="page" data-page="other-form">
      <div class="card">
        <div class="card-title">时间</div>
        <div class="field-inline">
          <div class="field">
            <label>日期 *</label>
            <input type="date" id="other-date" value="${escapeHtml(state.date)}" required />
          </div>
          <div class="field">
            <label>时刻 *</label>
            <input type="time" id="other-time" value="${escapeHtml(state.time)}" required />
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-title">问题</div>
        <div class="field">
          <label>标题</label>
          <input type="text" id="other-title" value="${escapeHtml(state.title)}" placeholder="可选，如 发烧、呕吐" />
        </div>
        <div class="field">
          <textarea id="other-body" placeholder="记下当时的情况、处理或医嘱">${escapeHtml(state.body)}</textarea>
        </div>
      </div>
      <button type="button" class="btn" id="save-other">保存</button>
      ${existing ? '<button type="button" class="btn danger mt-8" id="delete-other">删除记录</button>' : ''}
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
    root.querySelector('#save-other')?.addEventListener('click', () => {
      const date = root.querySelector('#other-date')?.value || ''
      const time = root.querySelector('#other-time')?.value || ''
      if (!date || !time) { toast('请填写日期和时刻'); return }
      storage.upsertOtherNote({
        id: state.id || storage.uid('note'),
        datetime: `${date} ${time}`,
        title: (root.querySelector('#other-title')?.value || '').trim(),
        body: (root.querySelector('#other-body')?.value || '').trim(),
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      })
      toast('已保存')
      setTimeout(() => { location.hash = '#/record?sub=other' }, 300)
    })
    root.querySelector('#delete-other')?.addEventListener('click', async () => {
      if (!state.id) return
      const ok = await confirmDialog({ title: '删除这条记录？', danger: true })
      if (!ok) return
      storage.deleteOtherNote(state.id)
      location.hash = '#/record?sub=other'
    })
  })

  return html
}

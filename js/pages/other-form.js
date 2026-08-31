import * as storage from '../storage.js'
import * as dateUtil from '../date.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'

export function renderOtherForm(query = {}) {
  const existing = query.id ? storage.getOtherNoteById(query.id) : null
  const now = new Date()
  let date = existing ? dateUtil.toPickerDate(existing.dateTime) : dateUtil.formatDate(now)
  let time = existing ? dateUtil.toPickerTime(existing.dateTime) : (dateUtil.pad(now.getHours()) + ':' + dateUtil.pad(now.getMinutes()))
  let title = existing ? (existing.title || '') : ''
  let content = existing ? (existing.body || existing.content || '') : ''

  const html = `
    ${topbar(existing ? '编辑其他记录' : '其他记录', { back: true, backHash: '#/' })}
    <div class="page" data-page="other-form">
      <div class="card">
        <div class="card-title">时间</div>
        <div class="field">
          <label>日期 <span class="req">*</span></label>
          <input type="date" id="other-date" value="${escapeHtml(date)}" required />
        </div>
        <div class="field">
          <label>时刻 <span class="req">*</span></label>
          <input type="time" id="other-time" value="${escapeHtml(time)}" required />
        </div>
      </div>
      <div class="card">
        <div class="card-title">问题</div>
        <div class="field">
          <label>标题</label>
          <input type="text" id="other-title" value="${escapeHtml(title)}" placeholder="可选，如 发烧、呕吐" />
        </div>
        <div class="field">
          <label>内容</label>
          <textarea id="other-body" placeholder="记下当时的情况、处理或医嘱">${escapeHtml(content)}</textarea>
        </div>
      </div>
      <button type="button" class="btn" id="save-other">保存</button>
      ${existing ? `<button type="button" class="btn danger mt-8" id="del-other">删除</button>` : ''}
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
    root.querySelector('#save-other')?.addEventListener('click', () => {
      date = root.querySelector('#other-date')?.value || ''
      time = root.querySelector('#other-time')?.value || ''
      title = (root.querySelector('#other-title')?.value || '').trim()
      content = (root.querySelector('#other-body')?.value || '').trim()
      if (!date || !time) { toast('请填写日期和时刻'); return }
      if (!title && !content) { toast('请填写标题或内容'); return }
      const rec = {
        id: existing ? existing.id : storage.uid('ot'),
        dateTime: dateUtil.combineDateTime(date, time),
        title,
        body: content,
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
      storage.upsertOtherNote(rec)
      toast('已保存')
      setTimeout(() => { location.hash = '#/' }, 300)
    })
    root.querySelector('#del-other')?.addEventListener('click', async () => {
      if (!existing) return
      const ok = await confirmDialog({ title: '删除这条记录？', danger: true })
      if (!ok) return
      storage.deleteOtherNote(existing.id)
      toast('已删除')
      location.hash = '#/'
    })
  })
  return html
}

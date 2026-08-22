import * as storage from '../storage.js'
import { applySeedData } from '../seed.js'
import * as importers from '../importers.js'
import sampleMd from '../../sample/diary-sample.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'

export function renderMine() {
  const s = storage.getSettings()
  let patientName = s.patientName || '芽宝'
  let yearHint = s.yearHint || 2025

  const html = `
    ${topbar('我的')}
    <div class="page" data-page="mine">
      <div class="card">
        <div class="card-title">患者设置</div>
        <div class="field">
          <label>姓名</label>
          <input type="text" id="patientName" value="${escapeHtml(patientName)}" />
        </div>
        <div class="field">
          <label>日记年份提示（Markdown 无年份时）</label>
          <input type="number" id="yearHint" value="${escapeHtml(yearHint)}" />
        </div>
        <button type="button" class="btn" id="save-settings">保存设置</button>
      </div>

      <div class="card">
        <div class="card-title">数据</div>
        <button type="button" class="btn secondary mb-8" id="load-seed">加载演示数据</button>
        <button type="button" class="btn secondary mb-8" id="import-sample-md">导入样例 Markdown 日记</button>
        <button type="button" class="btn secondary mb-8" data-nav="#/import-export">导入 / 导出</button>
        <button type="button" class="btn danger" id="clear-all">清空全部数据</button>
      </div>

      <div class="card">
        <div class="card-title">家庭</div>
        <button type="button" class="btn secondary" data-nav="#/family">家庭成员管理</button>
        <p class="fab-hint">数据仅存本机浏览器；跨设备同步需后续后端。</p>
      </div>

      <div class="card">
        <div class="muted">PWA「发作记录」· 本地存储 · 无账号登录</div>
      </div>
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)
    root.querySelector('#save-settings')?.addEventListener('click', () => {
      patientName = root.querySelector('#patientName').value
      yearHint = parseInt(root.querySelector('#yearHint').value, 10) || 2025
      storage.setSettings({ patientName, yearHint })
      toast('已保存')
    })
    root.querySelector('#load-seed')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '加载演示数据？',
        content: '将覆盖当前发作串次与调药记录'
      })
      if (!ok) return
      const r = applySeedData()
      storage.setMeta('seedApplied', true)
      toast(`已加载${r.clusterCount}串`)
    })
    root.querySelector('#import-sample-md')?.addEventListener('click', async () => {
      const year = parseInt(root.querySelector('#yearHint').value, 10) || storage.getSettings().yearHint || 2025
      const result = importers.importMarkdownDiary(sampleMd, { year })
      const ok = await confirmDialog({
        title: '导入样例日记',
        content: `解析到 ${result.stats.clusterCount} 串次、${result.stats.regimenCount} 条调药。合并到现有数据？`
      })
      if (!ok) return
      storage.replaceAllData({
        clusters: result.clusters,
        regimens: result.regimens,
        merge: true
      })
      toast('导入完成')
    })
    root.querySelector('#clear-all')?.addEventListener('click', async () => {
      const ok = await confirmDialog({
        title: '清空全部数据？',
        content: '不可恢复（IndexedDB 视频需自行清理）',
        danger: true
      })
      if (!ok) return
      storage.clearAll()
      toast('已清空')
      location.hash = '#/mine'
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
  })

  return html
}

import * as storage from '../storage.js'
import * as importers from '../importers.js'
import * as exporters from '../exporters.js'
import { topbar, bindNav, toast, confirmDialog } from '../ui.js'

export function renderImportExport() {
  let merge = true

  const html = `
    ${topbar('导入 / 导出', { back: true, backHash: '#/mine' })}
    <div class="page" data-page="import-export">
      <div class="card">
        <div class="card-title">导出</div>
        <div class="btn-row mb-8">
          <button type="button" class="btn secondary" id="exp-json">JSON</button>
          <button type="button" class="btn secondary" id="exp-csv">串次 CSV</button>
        </div>
        <button type="button" class="btn secondary" id="exp-rg">调药 CSV</button>
        <p class="fab-hint">视频二进制不在导出文件中，仅元数据。</p>
      </div>

      <div class="card">
        <div class="card-title">导入模式</div>
        <div class="tabs">
          <button type="button" class="active" data-merge="1">合并</button>
          <button type="button" data-merge="0">覆盖</button>
        </div>
      </div>

      <div class="card">
        <div class="card-title">JSON</div>
        <input type="file" id="file-json" accept=".json,application/json" />
        <div class="field mt-8"><textarea id="json-text" placeholder="或粘贴 JSON"></textarea></div>
        <button type="button" class="btn" id="imp-json">导入 JSON</button>
      </div>

      <div class="card">
        <div class="card-title">CSV</div>
        <input type="file" id="file-csv" accept=".csv,text/csv" />
        <div class="field mt-8"><textarea id="csv-text" placeholder="或粘贴 CSV"></textarea></div>
        <button type="button" class="btn" id="imp-csv">导入 CSV</button>
      </div>

      <div class="card">
        <div class="card-title">Markdown 日记表</div>
        <input type="file" id="file-md" accept=".md,.txt,text/markdown,text/plain" />
        <div class="field mt-8"><textarea id="md-text" placeholder="或粘贴 Markdown 表格"></textarea></div>
        <button type="button" class="btn" id="imp-md">导入 Markdown</button>
      </div>
    </div>`

  queueMicrotask(() => {
    const root = document.getElementById('app')
    bindNav(root)

    root.querySelectorAll('[data-merge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        merge = btn.dataset.merge === '1'
        root.querySelectorAll('[data-merge]').forEach((b) => b.classList.toggle('active', b === btn))
      })
    })

    const readFile = (input, cb) => {
      const f = input.files && input.files[0]
      if (!f) return
      const reader = new FileReader()
      reader.onload = () => cb(String(reader.result || ''))
      reader.onerror = () => toast('读取失败')
      reader.readAsText(f, 'utf-8')
    }

    root.querySelector('#exp-json')?.addEventListener('click', () => {
      exporters.exportJSONFile(); toast('JSON 已下载')
    })
    root.querySelector('#exp-csv')?.addEventListener('click', () => {
      exporters.exportCSVFile(); toast('CSV 已下载')
    })
    root.querySelector('#exp-rg')?.addEventListener('click', () => {
      exporters.exportRegimensCSVFile(); toast('调药 CSV 已下载')
    })

    root.querySelector('#file-json')?.addEventListener('change', (e) => {
      readFile(e.target, (text) => { root.querySelector('#json-text').value = text })
    })
    root.querySelector('#file-csv')?.addEventListener('change', (e) => {
      readFile(e.target, (text) => { root.querySelector('#csv-text').value = text })
    })
    root.querySelector('#file-md')?.addEventListener('change', (e) => {
      readFile(e.target, (text) => { root.querySelector('#md-text').value = text })
    })

    root.querySelector('#imp-json')?.addEventListener('click', () => {
      const text = root.querySelector('#json-text').value
      if (!text.trim()) { toast('请粘贴 JSON'); return }
      try {
        const data = importers.importJSON(text)
        storage.replaceAllData({
          clusters: data.clusters,
          regimens: data.regimens,
          dailyDoses: data.dailyDoses,
          dailySleep: data.dailySleep,
          otherNotes: data.otherNotes,
          settings: data.settings,
          merge
        })
        toast(`导入${data.clusters.length}串`)
      } catch (e) {
        toast('JSON 解析失败')
      }
    })

    root.querySelector('#imp-csv')?.addEventListener('click', () => {
      const text = root.querySelector('#csv-text').value
      if (!text.trim()) { toast('请粘贴 CSV'); return }
      try {
        const data = importers.importCSV(text)
        storage.replaceAllData({ clusters: data.clusters, merge })
        toast(`导入${data.clusters.length}串`)
      } catch (e) {
        toast('CSV 失败')
      }
    })

    root.querySelector('#imp-md')?.addEventListener('click', async () => {
      const text = root.querySelector('#md-text').value
      if (!text.trim()) { toast('请粘贴 Markdown'); return }
      const year = storage.getSettings().yearHint || 2025
      const result = importers.importMarkdownDiary(text, { year })
      const ok = await confirmDialog({
        title: 'Markdown 解析结果',
        content: `串次 ${result.stats.clusterCount}，调药 ${result.stats.regimenCount}。确认导入（${merge ? '合并' : '覆盖'}）？`
      })
      if (!ok) return
      if (merge) {
        storage.replaceAllData({ clusters: result.clusters, regimens: result.regimens, merge: true })
      } else {
        storage.replaceAllData({ clusters: result.clusters, regimens: result.regimens, dailyDoses: {}, merge: false })
      }
      toast('导入完成')
    })
  })

  return html
}

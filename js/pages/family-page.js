import * as familyUtil from '../family.js'
import * as storage from '../storage.js'
import { topbar, bindNav, escapeHtml, toast, confirmDialog } from '../ui.js'

export function renderFamily() {
  let family = familyUtil.getFamily()
  let isAdmin = familyUtil.isAdmin()
  let currentMemberId = familyUtil.getCurrentMemberId()
  const settings = storage.getSettings()
  let createName = ''
  let createPassword = ''
  let createAdminName = familyUtil.getDisplayName() || settings.patientName || '管理员'
  let joinPassword = ''
  let joinNickname = familyUtil.getDisplayName() || ''
  let newPassword = ''
  let showPassword = false

  function paint() {
    family = familyUtil.getFamily()
    isAdmin = familyUtil.isAdmin()
    currentMemberId = familyUtil.getCurrentMemberId()
    return `
      ${topbar('家庭成员', { back: true, backHash: '#/mine' })}
      <div class="page" data-page="family">
        ${family ? `
          <div class="card">
            <div class="card-title">${escapeHtml(family.name)}</div>
            <p class="muted">加入密码：${showPassword ? escapeHtml(family.joinPassword || '（未设置）') : '••••••'}
              <button type="button" class="btn sm ghost" id="toggle-pw" style="width:auto;display:inline-flex;margin-left:8px">${showPassword ? '隐藏' : '显示'}</button>
            </p>
            <button type="button" class="btn secondary mb-8" id="copy-invite">复制邀请说明</button>
            ${(family.members || []).map((m) => `
              <div class="list-item">
                <div class="main">
                  <div class="title">${escapeHtml(m.name)} ${m.id === currentMemberId ? '<span class="tag">我</span>' : ''}
                    ${m.role === 'admin' ? '<span class="tag">管理员</span>' : ''}
                  </div>
                  <div class="sub">${escapeHtml((m.joinedAt || '').slice(0, 10))}</div>
                </div>
                ${isAdmin && m.id !== currentMemberId && m.role !== 'admin'
                  ? `<button type="button" class="btn sm danger" data-rm-mem="${escapeHtml(m.id)}">移除</button>` : ''}
              </div>
            `).join('')}
          </div>
          ${isAdmin ? `
            <div class="card">
              <div class="card-title">重置加入密码</div>
              <div class="field"><input type="text" id="new-pw" value="${escapeHtml(newPassword)}" placeholder="新密码" /></div>
              <button type="button" class="btn secondary" id="reset-pw">更新密码</button>
            </div>
            <button type="button" class="btn danger" id="dissolve">解散本机家庭</button>
          ` : ''}
          <div class="card mt-12">
            <div class="card-title">以另一身份加入（本机）</div>
            <div class="field"><label>加入密码</label><input type="text" id="join-pw" value="${escapeHtml(joinPassword)}" /></div>
            <div class="field"><label>昵称</label><input type="text" id="join-nick" value="${escapeHtml(joinNickname)}" /></div>
            <button type="button" class="btn" id="join-fam">加入 / 切换</button>
          </div>
        ` : `
          <div class="card">
            <div class="card-title">创建家庭</div>
            <div class="field"><label>家庭名称</label><input type="text" id="create-name" value="${escapeHtml(createName)}" placeholder="我的家庭" /></div>
            <div class="field"><label>加入密码</label><input type="text" id="create-pw" value="${escapeHtml(createPassword)}" /></div>
            <div class="field"><label>管理员昵称</label><input type="text" id="create-admin" value="${escapeHtml(createAdminName)}" /></div>
            <button type="button" class="btn" id="create-fam">创建</button>
            <p class="fab-hint">说明：目前仅本机；跨设备需后续云同步。可先创建，再用密码添加本机测试成员。</p>
          </div>
        `}
      </div>`
  }

  const html = paint()
  queueMicrotask(() => {
    const root = document.getElementById('app')
    const remount = () => { root.innerHTML = paint(); bind() }
    function readCreate() {
      createName = root.querySelector('#create-name')?.value || ''
      createPassword = root.querySelector('#create-pw')?.value || ''
      createAdminName = root.querySelector('#create-admin')?.value || ''
      joinPassword = root.querySelector('#join-pw')?.value || ''
      joinNickname = root.querySelector('#join-nick')?.value || ''
      newPassword = root.querySelector('#new-pw')?.value || ''
    }
    function bind() {
      bindNav(root)
      root.querySelector('#create-fam')?.addEventListener('click', () => {
        readCreate()
        if (!createName.trim()) { toast('请填写家庭名称'); return }
        if (!createPassword.trim()) { toast('请设置加入密码'); return }
        try {
          familyUtil.createFamily({ name: createName, joinPassword: createPassword, adminName: createAdminName })
          toast('已创建'); remount()
        } catch (err) { toast((err.message || '失败').slice(0, 40)) }
      })
      root.querySelector('#join-fam')?.addEventListener('click', () => {
        readCreate()
        if (!joinPassword.trim()) { toast('请输入加入密码'); return }
        if (!joinNickname.trim()) { toast('请填写昵称'); return }
        try {
          const r = familyUtil.joinFamily({ password: joinPassword, nickname: joinNickname })
          toast(r.rejoined ? '已切换身份' : '已加入')
          joinPassword = ''
          remount()
        } catch (err) { toast((err.message || '失败').slice(0, 40)) }
      })
      root.querySelector('#toggle-pw')?.addEventListener('click', () => {
        showPassword = !showPassword; remount()
      })
      root.querySelector('#copy-invite')?.addEventListener('click', async () => {
        const text = familyUtil.buildInviteText()
        try {
          await navigator.clipboard.writeText(text)
          toast('已复制邀请说明')
        } catch (e) {
          toast('复制失败，请手动选择')
        }
      })
      root.querySelector('#reset-pw')?.addEventListener('click', () => {
        readCreate()
        if (!newPassword.trim()) { toast('请输入新密码'); return }
        try {
          familyUtil.resetJoinPassword(newPassword)
          toast('密码已更新'); newPassword = ''; remount()
        } catch (err) { toast((err.message || '失败').slice(0, 40)) }
      })
      root.querySelectorAll('[data-rm-mem]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: '移除成员？', danger: true })
          if (!ok) return
          try {
            familyUtil.removeMember(btn.dataset.rmMem)
            toast('已移除'); remount()
          } catch (err) { toast((err.message || '失败').slice(0, 40)) }
        })
      })
      root.querySelector('#dissolve')?.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '解散本机家庭？',
          content: '仅清除本机家庭组信息，不影响发作/用药数据',
          danger: true
        })
        if (!ok) return
        familyUtil.clearFamily()
        toast('已解散'); remount()
      })
    }
    bind()
  })
  return html
}

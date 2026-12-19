import {useCallback, useEffect, useState} from 'react'
import {
  Check,
  Database,
  ExternalLink,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  WifiOff,
  XCircle,
} from 'lucide-react'

export type DbStory = {
  id: number
  code: string
  building_id: string
  building_name: string
  title: string
  content: string
  source_id: string
  source_title: string
  source_url: string
  lang: 'zh' | 'en'
  is_seed: number
  featured: number
}

export type DbEvent = {
  id: number
  code: string
  title: string
  venue: string
  scheduled_at: string
  duration_minutes: number
  capacity: number
  status: 'draft' | 'open' | 'closed'
  summary: string
  is_seed: number
  registration_count: number
  checked_in_count: number
}

export type DbRegistration = {
  id: number
  event_id: number
  event_title?: string
  ticket_code: string
  display_alias: string
  contact_masked: string
  slot_label: string
  status: 'registered' | 'checked_in' | 'cancelled'
  note: string
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {'Content-Type': 'application/json', ...(init?.headers || {})},
    ...init,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(data.answer || data.detail || `HTTP ${res.status}`)
  }
  return data as T
}

export function FaqStatsBadge({lang = 'zh'}: {lang?: 'zh' | 'en'}) {
  const [state, setState] = useState<'online' | 'offline'>('offline')
  const [count, setCount] = useState<number>(0)
  const [views, setViews] = useState<number>(0)

  useEffect(() => {
    let active = true
    Promise.all([
      req<{counts: {heritage_faqs: number}; anonymous_faq_views: number}>('/api/db/overview'),
      req<unknown[]>(`/api/v1/faqs?lang=${lang}`),
    ])
      .then(([ov, list]) => {
        if (!active) return
        setCount(list.length || ov.counts.heritage_faqs)
        setViews(ov.anonymous_faq_views || 0)
        setState('online')
      })
      .catch(() => {
        if (active) setState('offline')
      })
    return () => {
      active = false
    }
  }, [lang])

  return (
    <span className={`api-status-badge ${state === 'online' ? 'is-online' : 'is-offline'}`}>
      {state === 'online' ? <Database size={13} /> : <WifiOff size={13} />}
      {state === 'online'
        ? lang === 'en'
          ? `SQLite KB · ${count} FAQs · ${views} views`
          : `SQLite 知识库 · ${count} 条公开FAQ · 匿名浏览 ${views}`
        : lang === 'en'
          ? 'Local mode (start backend for SQLite)'
          : '离线本地模式（启动后端可读写 SQLite）'}
    </span>
  )
}

export function StoryArchivePanel({
  buildingId,
  buildingName,
  lang = 'zh',
}: {
  buildingId: string
  buildingName: string
  lang?: 'zh' | 'en'
}) {
  const [stories, setStories] = useState<DbStory[]>([])
  const [online, setOnline] = useState<boolean | null>(null)
  const [msg, setMsg] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [sourceTitle, setSourceTitle] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const list = await req<DbStory[]>(`/api/v1/stories?building_id=${encodeURIComponent(buildingId)}`)
      setStories(list)
      setOnline(true)
      setMsg('')
    } catch {
      setOnline(false)
    }
  }, [buildingId])

  useEffect(() => {
    void load()
  }, [load])

  async function addStory(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim() || !content.trim() || busy) return
    setBusy(true)
    setMsg('')
    try {
      await req<DbStory>('/api/v1/stories', {
        method: 'POST',
        body: JSON.stringify({
          building_id: buildingId,
          building_name: buildingName,
          title: title.trim(),
          content: content.trim(),
          source_title: sourceTitle.trim() || '现场公开踏勘补充（待复核出处）',
          lang,
        }),
      })
      setTitle('')
      setContent('')
      setSourceTitle('')
      setShowForm(false)
      setMsg(lang === 'en' ? 'Saved to SQLite database.' : '已写入后端 SQLite 故事库。')
      await load()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : '保存失败，请检查后端连接或隐私校验规则。')
    } finally {
      setBusy(false)
    }
  }

  async function removeStory(id: number) {
    try {
      await req(`/api/v1/stories/${id}`, {method: 'DELETE'})
      setMsg(lang === 'en' ? 'Deleted.' : '已删除该条补充故事。')
      await load()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : '删除失败')
    }
  }

  return (
    <section className="db-panel db-story-panel">
      <div className="db-panel-head">
        <div>
          <h3>
            <Database size={16} />{' '}
            {lang === 'en' ? 'SQLite Story Archive' : 'SQLite 老街故事档案库'}
          </h3>
          <small>
            {online === true
              ? lang === 'en'
                ? `${stories.length} verified records synced for ${buildingName}`
                : `已连接 SQLite · 当前建筑共 ${stories.length} 条持久化记录`
              : online === false
                ? lang === 'en'
                  ? 'Offline preview — start FastAPI backend to enable CRUD'
                  : '离线本地模式 — 启动后端服务后可持久化增删故事卡片'
                : lang === 'en'
                  ? 'Loading…'
                  : '正在加载 SQLite 记录…'}
          </small>
        </div>
        <div className="db-panel-actions">
          <button type="button" className="db-chip-btn" onClick={() => void load()}>
            <RefreshCw size={14} /> {lang === 'en' ? 'Refresh' : '刷新'}
          </button>
          {online && (
            <button type="button" className="db-primary-sm" onClick={() => setShowForm((v) => !v)}>
              <Plus size={14} /> {lang === 'en' ? 'Add note' : '补充故事'}
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="db-feedback" role="status">
          {msg}
        </div>
      )}

      {showForm && (
        <form className="db-form" onSubmit={addStory}>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            required
            placeholder={lang === 'en' ? 'Story title (public facts only)' : '故事标题（仅公开建筑史实）'}
          />
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={800}
            required
            rows={3}
            placeholder={
              lang === 'en'
                ? 'Public historical note. Do not enter IDs or private data.'
                : '请输入公开史料或街角见闻，严禁填写证件号等隐私信息…'
            }
          />
          <input
            value={sourceTitle}
            onChange={(e) => setSourceTitle(e.target.value)}
            maxLength={120}
            placeholder={lang === 'en' ? 'Source label (optional)' : '出处标注（选填，例如区志/踏勘记录）'}
          />
          <div className="db-form-row">
            <button type="submit" className="db-primary-sm" disabled={busy}>
              {busy ? '保存中…' : lang === 'en' ? 'Save to SQLite' : '保存至 SQLite'}
            </button>
            <button type="button" className="db-chip-btn" onClick={() => setShowForm(false)}>
              {lang === 'en' ? 'Cancel' : '取消'}
            </button>
          </div>
        </form>
      )}

      {online && stories.length > 0 && (
        <div className="db-story-list">
          {stories.map((st) => (
            <article key={st.id} className="db-story-card">
              <div className="db-story-top">
                <span className="db-code">{st.code}</span>
                <strong>{st.title}</strong>
                {st.is_seed === 0 && (
                  <button
                    type="button"
                    className="db-icon-btn"
                    aria-label="删除故事"
                    onClick={() => void removeStory(st.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              <p>{st.content}</p>
              <div className="db-story-foot">
                {st.source_url ? (
                  <a href={st.source_url} target="_blank" rel="noreferrer">
                    <ExternalLink size={12} /> {st.source_title}
                  </a>
                ) : (
                  <span>出处：{st.source_title}</span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

export async function createQuickDemoRegistration(): Promise<string> {
  const events = await req<DbEvent[]>('/api/v1/events?status=open')
  if (!events.length) {
    throw new Error('暂无开放中的演示活动')
  }
  const target = events[0]
  const suffix = String(Math.floor(100 + Math.random() * 900))
  const reg = await req<DbRegistration>('/api/v1/registrations', {
    method: 'POST',
    body: JSON.stringify({
      event_id: target.id,
      display_alias: `演示访客 ${suffix}`,
      contact_masked: `demo${suffix}@example.invalid`,
      slot_label: '演示快捷场次',
      note: '来自「演示指南」一键填入的脱敏样例',
    }),
  })
  return `已向「${target.title}」写入脱敏报名：${reg.display_alias}（票号 ${reg.ticket_code}）。`
}

export function CloudEventsPanel({refreshKey = 0}: {refreshKey?: number}) {
  const [events, setEvents] = useState<DbEvent[]>([])
  const [regs, setRegs] = useState<DbRegistration[]>([])
  const [online, setOnline] = useState<boolean | null>(null)
  const [msg, setMsg] = useState('')
  const [alias, setAlias] = useState('')
  const [contact, setContact] = useState('')
  const [selectedEventId, setSelectedEventId] = useState<number>(0)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [evList, regList] = await Promise.all([
        req<DbEvent[]>('/api/v1/events'),
        req<DbRegistration[]>('/api/v1/registrations'),
      ])
      setEvents(evList)
      setRegs(regList)
      setSelectedEventId((prev) => (evList.some((e) => e.id === prev) ? prev : evList[0]?.id || 0))
      setOnline(true)
    } catch {
      setOnline(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load, refreshKey])

  async function submitReg(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedEventId || !alias.trim() || busy) return
    setBusy(true)
    setMsg('')
    try {
      const row = await req<DbRegistration>('/api/v1/registrations', {
        method: 'POST',
        body: JSON.stringify({
          event_id: selectedEventId,
          display_alias: alias.trim(),
          contact_masked: contact.trim() || '匿名演示',
          slot_label: 'SQLite 演示场次',
          note: '脱敏演示记录',
        }),
      })
      setAlias('')
      setContact('')
      setMsg(`已写入 SQLite 报名记录 · 票号 ${row.ticket_code}（掩码：${row.contact_masked}）`)
      await load()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : '报名写入失败')
    } finally {
      setBusy(false)
    }
  }

  async function updateRegStatus(id: number, status: 'checked_in' | 'cancelled') {
    try {
      await req(`/api/v1/registrations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({status}),
      })
      setMsg(status === 'checked_in' ? '已更新为「已签到」。' : '已标记为「已取消」。')
      await load()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : '状态更新失败')
    }
  }

  async function deleteReg(id: number) {
    try {
      await req(`/api/v1/registrations/${id}`, {method: 'DELETE'})
      setMsg('已从 SQLite 删除该条脱敏报名样例。')
      await load()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : '删除失败')
    }
  }

  async function quickFill() {
    try {
      const m = await createQuickDemoRegistration()
      setMsg(m)
      await load()
    } catch (err) {
      setMsg(err instanceof Error ? err.message : '写入失败')
    }
  }

  return (
    <section className="db-panel db-events-panel">
      <div className="db-panel-head">
        <div>
          <h3>
            <Database size={16} /> SQLite 活动排期与脱敏报名库
          </h3>
          <small>
            {online === true
              ? `SQLite 已连接 · 活动 ${events.length} 场 / 脱敏报名 ${regs.length} 条`
              : online === false
                ? '离线本地模式 — 启动后端 FastAPI 服务后可体验完整 CRUD'
                : '正在连接 SQLite 数据库…'}
          </small>
        </div>
        <div className="db-panel-actions">
          <button type="button" className="db-chip-btn" onClick={() => void load()}>
            <RefreshCw size={14} /> 刷新
          </button>
          {online && (
            <button type="button" className="db-primary-sm" onClick={() => void quickFill()}>
              <Plus size={14} /> 一键脱敏报名
            </button>
          )}
        </div>
      </div>

      <div className="db-privacy-strip">
        <ShieldCheck size={14} />
        <span>仅持久化脱敏演示别名与掩码联系信息；服务端自动拦截身份证/护照等隐私字段。</span>
      </div>

      {msg && (
        <div className="db-feedback" role="status">
          {msg}
        </div>
      )}

      {online && (
        <div className="db-events-grid">
          <div>
            <h4>公开文化活动（{events.length}）</h4>
            <div className="db-event-list">
              {events.map((ev) => (
                <div key={ev.id} className="db-event-card">
                  <div className="db-event-top">
                    <strong>{ev.title}</strong>
                    <span className={`db-status st-${ev.status}`}>
                      {ev.status === 'open' ? '开放报名' : ev.status === 'draft' ? '筹备草稿' : '已结场'}
                    </span>
                  </div>
                  <p>
                    {ev.venue} · {ev.scheduled_at.slice(0, 16).replace('T', ' ')} · 已报 {ev.registration_count}/
                    {ev.capacity}（签到 {ev.checked_in_count}）
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h4>新增脱敏演示报名</h4>
            <form className="db-form" onSubmit={submitReg}>
              <select
                aria-label="选择活动"
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(Number(e.target.value))}
              >
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}（{ev.status === 'open' ? '可报名' : ev.status}）
                  </option>
                ))}
              </select>
              <input
                aria-label="脱敏别名"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                required
                maxLength={40}
                placeholder="脱敏称呼，例如：演示访客 E"
              />
              <input
                aria-label="掩码联系信息"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                maxLength={80}
                placeholder="选填（服务端自动掩码，如 guest@example.invalid）"
              />
              <button type="submit" className="db-primary-sm" disabled={busy}>
                {busy ? '提交中…' : '提交脱敏报名'}
              </button>
            </form>
          </div>
        </div>
      )}

      {online && regs.length > 0 && (
        <div className="db-table-wrap">
          <table className="db-table">
            <thead>
              <tr>
                <th>票号</th>
                <th>活动</th>
                <th>脱敏称呼</th>
                <th>掩码联系</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {regs.map((r) => (
                <tr key={r.id}>
                  <td><code>{r.ticket_code}</code></td>
                  <td>{r.event_title}</td>
                  <td>{r.display_alias}</td>
                  <td>{r.contact_masked}</td>
                  <td>
                    <span className={`db-status st-${r.status}`}>
                      {r.status === 'checked_in' ? '已签到' : r.status === 'cancelled' ? '已取消' : '已报名'}
                    </span>
                  </td>
                  <td className="db-row-ops">
                    {r.status !== 'checked_in' && r.status !== 'cancelled' && (
                      <button
                        type="button"
                        className="db-mini-btn"
                        onClick={() => void updateRegStatus(r.id, 'checked_in')}
                      >
                        <Check size={12} /> 签到
                      </button>
                    )}
                    {r.status !== 'cancelled' && (
                      <button
                        type="button"
                        className="db-mini-btn"
                        onClick={() => void updateRegStatus(r.id, 'cancelled')}
                      >
                        <XCircle size={12} /> 取消
                      </button>
                    )}
                    <button
                      type="button"
                      className="db-mini-btn is-danger"
                      aria-label="删除报名"
                      onClick={() => void deleteReg(r.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

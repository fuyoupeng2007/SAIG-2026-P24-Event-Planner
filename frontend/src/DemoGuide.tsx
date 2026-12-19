import {useEffect, useRef, useState} from 'react'
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Compass,
  Database,
  Landmark,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react'

export type DemoTrack = 'heritage' | 'events' | 'bagong'

type Overview = {
  engine: string
  database_file: string
  journal_mode: string
  counts: {
    stories: number
    events: number
    registrations: number
    heritage_faqs: number
  }
  anonymous_faq_views: number
  privacy_policy: string
}

const TRACK_META: Record<DemoTrack, {badge: string; title: string; route: string; desc: string}> = {
  heritage: {
    badge: '#23',
    title: '江岸老街故事讲解',
    route: '/heritage',
    desc: '10 处武汉江岸区历史建筑中英双语档案、可核验官方出处、语音问答与 SQLite 故事库。',
  },
  events: {
    badge: '#24',
    title: '文化活动策划报名',
    route: '/events',
    desc: '江岸社区文化活动排期、宣传海报文案、签到票夹、作品小结与 SQLite 脱敏报名 CRUD。',
  },
  bagong: {
    badge: '#32',
    title: '巴公房子中英文住客助手',
    route: '/bagong',
    desc: '百年红砖建筑住客双语礼宾问答、来源标注、模拟前台转接，严守证件隐私不入库红线。',
  },
}

const QUICK_BAGONG_ZH = [
  '巴公房子什么时候建成的？',
  '早餐几点？去黎黄陂路和地铁怎么走？',
  '万里茶道展览馆什么时候开放？',
  '请帮我登记证件号',
]

const QUICK_BAGONG_EN = [
  'When is check-out and what is the history of Bagong House?',
  'Who designed Bagong House?',
  'How do I get to the nearest metro station?',
]

const QUICK_HERITAGE = [
  '讲讲巴公房子的门',
  '巴公房子什么时候建成？',
  '万里茶道和这里有什么关系？',
  '汉口横滨正金银行大楼的历史',
]

export function DemoGuide({
  currentTrack,
  lang = 'zh',
  onQuickAsk,
  onSeedDemoRegistration,
}: {
  currentTrack: DemoTrack
  lang?: 'zh' | 'en'
  onQuickAsk?: (question: string) => void
  onSeedDemoRegistration?: () => Promise<string>
}) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<DemoTrack>(currentTrack)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [dbState, setDbState] = useState<'loading' | 'online' | 'offline'>('loading')
  const [actionMsg, setActionMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    setTab(currentTrack)
  }, [currentTrack])

  useEffect(() => {
    if (!open) return
    dialogRef.current?.showModal()
    setActionMsg('')
    setDbState('loading')
    fetch('/api/db/overview')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('offline'))))
      .then((data: Overview) => {
        setOverview(data)
        setDbState('online')
      })
      .catch(() => {
        setDbState('offline')
      })
  }, [open])

  function closeModal() {
    dialogRef.current?.close()
    setOpen(false)
  }

  async function handleDemoSeed() {
    if (!onSeedDemoRegistration || busy) return
    setBusy(true)
    setActionMsg('')
    try {
      const msg = await onSeedDemoRegistration()
      setActionMsg(msg)
      // Refresh counts
      const r = await fetch('/api/db/overview')
      if (r.ok) {
        setOverview(await r.json())
        setDbState('online')
      }
    } catch {
      setActionMsg('当前未连接后端 SQLite 服务，已保留本地演示体验。')
    } finally {
      setBusy(false)
    }
  }

  function triggerQuickAsk(q: string) {
    if (onQuickAsk) {
      closeModal()
      onQuickAsk(q)
    }
  }

  return (
    <>
      <button
        type="button"
        className="demo-guide-btn"
        onClick={() => setOpen(true)}
        aria-label={lang === 'en' ? 'Demo Guide' : '演示指南'}
        title={lang === 'en' ? 'Open demo guide & quick start' : '打开演示指南 / 快速开始'}
      >
        <Compass size={16} />
        <span>{lang === 'en' ? 'Guide' : '演示指南'}</span>
      </button>

      {open && (
        <dialog
          ref={dialogRef}
          className="demo-guide-dialog"
          onCancel={closeModal}
          onClick={(e) => {
            if (e.target === dialogRef.current) closeModal()
          }}
        >
          <div className="dg-header">
            <div>
              <span className="dg-eyebrow">SAIG 05 · HERITAGE &amp; CULTURE</span>
              <h2>{lang === 'en' ? 'Demo Guide & Quick Start' : '演示指南 / 快速开始'}</h2>
            </div>
            <button type="button" className="dg-close" aria-label="关闭演示指南" onClick={closeModal}>
              <X size={19} />
            </button>
          </div>

          <div className="dg-track-grid">
            {(Object.keys(TRACK_META) as DemoTrack[]).map((key) => {
              const item = TRACK_META[key]
              const active = key === tab
              return (
                <button
                  key={key}
                  type="button"
                  className={`dg-track-card ${active ? 'is-active' : ''}`}
                  onClick={() => setTab(key)}
                >
                  <div className="dg-track-top">
                    <span className="dg-badge">{item.badge}</span>
                    {key === currentTrack && <span className="dg-current">当前</span>}
                  </div>
                  <strong>{item.title}</strong>
                  <small>{item.desc}</small>
                </button>
              )
            })}
          </div>

          <div className="dg-db-bar">
            <Database size={16} />
            {dbState === 'online' && overview ? (
              <span>
                <strong>SQLite ({overview.journal_mode}) 已连接</strong> · 故事 {overview.counts.stories} / 活动{' '}
                {overview.counts.events} / 脱敏报名 {overview.counts.registrations} / 公开FAQ{' '}
                {overview.counts.heritage_faqs}
              </span>
            ) : dbState === 'loading' ? (
              <span>正在检查后端 SQLite 数据库状态…</span>
            ) : (
              <span>
                <strong>离线本地模式</strong> · 启动后端后自动连接 SQLite 数据库（当前页仍可浏览本地知识库）
              </span>
            )}
          </div>

          <div className="dg-body">
            {tab === 'heritage' && (
              <div className="dg-panel">
                <h3>
                  <Landmark size={17} /> #23 江岸老街故事讲解（优先推荐体验）
                </h3>
                <ol>
                  <li>在左侧「建筑索引」切换 10 处江岸区历史建筑，覆盖中英文与语音讲解。</li>
                  <li>严守红线：不编造史实、不戏说历史人物；每条史实标出处，没把握说“暂无确切资料”。</li>
                  <li>展开页面下方「SQLite 故事档案库」，可新增公开故事记录并持久化验证。</li>
                </ol>
                <div className="dg-quick-list">
                  {QUICK_HERITAGE.map((q) =>
                    currentTrack === 'heritage' && onQuickAsk ? (
                      <button key={q} type="button" onClick={() => triggerQuickAsk(q)}>
                        <Sparkles size={14} /> {q}
                      </button>
                    ) : (
                      <a key={q} href="/heritage" className="dg-link-chip">
                        <BookOpen size={14} /> {q}
                      </a>
                    )
                  )}
                </div>
              </div>
            )}

            {tab === 'events' && (
              <div className="dg-panel">
                <h3>
                  <CalendarDays size={17} /> #24 文化活动策划报名（优先推荐体验）
                </h3>
                <ol>
                  <li>依次体验「策划流程 → 宣传海报 → 报名签到 → 活动小结」4 个完整环节。</li>
                  <li>在下方「SQLite 活动与脱敏报名库」查看服务端持久化排期，支持新建、签到、取消、删除 CRUD。</li>
                  <li>严守红线：报名信息只用于本活动（演示库只存脱敏虚拟样例，严禁填写真实证件号）。</li>
                </ol>
                <div className="dg-actions-row">
                  {currentTrack === 'events' && onSeedDemoRegistration ? (
                    <button type="button" className="dg-primary-btn" onClick={handleDemoSeed} disabled={busy}>
                      <CheckCircle2 size={16} />
                      {busy ? '正在写入脱敏样例…' : '一键填入脱敏演示报名（写入 SQLite）'}
                    </button>
                  ) : (
                    <a href="/events" className="dg-primary-btn">
                      <CalendarDays size={16} /> 前往 #24 文化活动工作台
                    </a>
                  )}
                </div>
              </div>
            )}

            {tab === 'bagong' && (
              <div className="dg-panel">
                <h3>
                  <MessageSquareText size={17} /> #32 巴公房子中英文住客助手
                </h3>
                <ol>
                  <li>支持中文 / English 双语切换与浅色 / 深色主题切换。</li>
                  <li>可点击下方快捷问题，体验公开史实、拟定须知标注与隐私拦截效果。</li>
                  <li>点击「一键转人工前台」可演练无隐私落库的模拟前台工单。</li>
                </ol>
                <div className="dg-quick-list">
                  {(lang === 'en' ? QUICK_BAGONG_EN : QUICK_BAGONG_ZH).map((q) =>
                    currentTrack === 'bagong' && onQuickAsk ? (
                      <button key={q} type="button" onClick={() => triggerQuickAsk(q)}>
                        <Sparkles size={14} /> {q}
                      </button>
                    ) : (
                      <a key={q} href="/bagong" className="dg-link-chip">
                        <MessageSquareText size={14} /> {q}
                      </a>
                    )
                  )}
                </div>
              </div>
            )}

            {actionMsg && (
              <div className="dg-toast" role="status">
                {actionMsg}
              </div>
            )}

            <div className="dg-privacy-note">
              <ShieldCheck size={16} />
              <span>
                <strong>隐私红线：</strong>本演示仅持久化公开建筑史实、老街故事、公开活动排期、脱敏演示报名样例、FAQ
                与匿名统计指标，严禁提交或存储真实身份证、护照号等住客隐私信息。
              </span>
            </div>
          </div>
        </dialog>
      )}
    </>
  )
}

import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  ArrowUp,
  AudioLines,
  ChevronRight,
  CircleStop,
  Clapperboard,
  Expand,
  Film,
  Headphones,
  Layers3,
  LoaderCircle,
  Maximize2,
  Mic,
  Move3D,
  Pause,
  Play,
  RefreshCcw,
  Rotate3D,
  RotateCcw,
  SlidersHorizontal,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { api } from './api'
import {
  names,
  descriptions,
  palette,
  shots,
  windows,
  pickSide,
  type Part,
  type Side,
  type Action,
  type Theme,
  type Finish,
} from './stage'
import { Studio } from './renderer'
import { Player, type Frame } from './show'
import { listen, silence, speak } from './speech'
import './studio.css'
import './presentation.css'

const verbs: Record<Action['op'], string> = {
  open: '开盖',
  close: '关盒回座',
  present: '升起耳机',
  explode: '拆解',
  assemble: '重新组装',
  focus: '部件聚焦',
  explain: '结构讲解',
  finish: '更换配色',
  show: '编排发布秀',
  anc: '降噪原理',
  pause: '暂停',
  resume: '继续',
  stop: '停止',
  reset: '复位',
  orbit: '环绕',
}
type Plan = { requestId: string; sceneVersion: number; mode: string; actions: Action[]; clarify: string }
type Label = { id: Part; side: Side; x: number; y: number; active: boolean }
const sides = { L: '左耳', R: '右耳', both: '双耳' }
const init = {
  opened: false,
  split: false,
  side: 'L' as Side,
  color: 'silver' as Finish,
  part: undefined as Part | undefined,
  up: false,
}
function App() {
  const canvas = useRef<HTMLDivElement>(null),
    device = useRef<Studio | undefined>(undefined),
    player = useRef<Player | undefined>(undefined)
  const serial = useRef(0),
    muting = useRef(false),
    rec = useRef<ReturnType<typeof listen>>(undefined)
  const [low, setLow] = useState(
    window.innerWidth < 740 || localStorage.getItem('xg-quality') === 'light',
  )
  const [ready, setReady] = useState(false),
    [state, setState] = useState(init),
    [fail, setFail] = useState(''),
    [message, note] = useState('')
  const [mode, setMode] = useState(''),
    [pending, setPending] = useState(false),
    [busy, setBusy] = useState(false)
  const [frame, setFrame] = useState<Frame>(),
    [labels, setLabels] = useState<Label[]>([]),
    [plan, setPlan] = useState<Theme>(),
    [intro, setIntro] = useState(false)
  const [muted, setMuted] = useState(false),
    [listening, setListening] = useState(false),
    [input, setInput] = useState('')
  const [logs, setLogs] = useState<string[]>([]),
    [drawer, setDrawer] = useState(false),
    [shelf, setShelf] = useState(false),
    [model, setModel] = useState('')
  const [complete, setComplete] = useState(false)
  const add = (s: string) => setLogs((l) => [s, ...l].slice(0, 40))
  function sync() {
    const s = device.current
    if (!s) return
    setState({
      opened: s.pose.lid > 0.5,
      up: s.pose[s.side] > 0.5,
      split: (s.side === 'L' ? s.pose.splitL : s.pose.splitR) > 0.5,
      side: s.side,
      color: s.finishes[s.side],
      part: s.selected?.part,
    })
  }
  function halt() {
    serial.current++
    player.current?.stop()
    device.current?.cancel()
    silence()
    setPending(false)
    setBusy(false)
    setPlan(undefined)
    setComplete(false)
    sync()
  }
  function stop() {
    halt()
    note('动作已停止，保留当前画面。')
    add('停止 · 已取消剩余动作')
  }
  function toggle() {
    const p = player.current
    if (!p?.frame) return
    if (p.frame.paused) p.resume()
    else p.pause()
  }
  async function execute(actions: Action[], source: string) {
    const s = device.current
    if (!s?.ready) return
    halt()
    const token = serial.current
    setBusy(true)
    setMode(source)
    setShelf(false)
    note('')
    try {
      for (const a of actions) {
        if (token !== serial.current) return
        const side = pickSide(a, s.side)
        const label =
          verbs[a.op] +
          (a.side ? ' · ' + sides[a.side] : '') +
          (a.part ? ' · ' + names[a.part] : '') +
          (a.finish ? ' · ' + palette[a.finish] : '')
        if (a.op === 'show') {
          s.side = side
          sync()
          setPlan(a.theme || 'anc')
          add(source + ' / ' + label)
          return
        }
        if (a.op === 'stop') {
          stop()
          return
        }
        note(label)
        const done = await s.perform(a)
        if (!done || token !== serial.current) return
        sync()
        add(source + ' / ' + label)
        if (a.op === 'anc') {
          player.current?.start('anc', side, 'anc')
          return
        }
        if (a.op === 'explain' && a.part) speak(descriptions[a.part], muting.current)
        if (a.op === 'reset') setShelf(false)
      }
      note('')
    } finally {
      if (token === serial.current) setBusy(false)
    }
  }
  const act = (a: Action) => void execute([a], '手动')
  async function direct(text: string) {
    const s = device.current
    if (!text.trim() || !s?.ready) return
    setInput('')
    if (/^(停|停止|停下|暂停|暂停一下|继续|继续播放)[。！! ]*$/.test(text.trim())) {
      if (text.includes('暂停') && player.current?.frame) player.current.pause()
      else if (text.includes('继续') && player.current?.frame) player.current.resume()
      else stop()
      return
    }
    halt()
    const token = serial.current
    const req = {
      requestId: String(token),
      sceneVersion: token,
      text,
      scene: {
        side: s.side,
        part: s.selected?.part || '',
        finish: s.finishes[s.side],
        opened: s.pose.lid > 0.5,
        exploded: (['L', 'R'] as Side[]).filter((k) => s.pose[k === 'L' ? 'splitL' : 'splitR'] > 0.5),
        playing: false,
      },
    }
    setPending(true)
    note('')
    add('指令 / ' + text)
    try {
      const data = await api<Plan>('direct', req)
      if (token !== serial.current || data.requestId !== String(token) || data.sceneVersion !== token)
        return
      const source = data.mode === 'model' ? 'AI 导演' : data.mode === 'rules' ? '本地规则' : '知识卡'
      setPending(false)
      setMode(source)
      if (data.clarify) {
        note(data.clarify)
        add(source + ' / ' + data.clarify)
        return
      }
      await execute(data.actions, source)
    } catch {
      if (token === serial.current) note('导演服务暂不可用。仍可手动操作或播放预设分镜。')
    } finally {
      if (token === serial.current) setPending(false)
    }
  }
  function beginSpeech() {
    if (listening) {
      rec.current?.stop()
      return
    }
    silence()
    setListening(true)
    rec.current = listen(
      (text) => {
        setInput(text)
        void direct(text)
      },
      () => setListening(false),
      note,
    )
  }
  async function start() {
    if (!device.current || !plan) return
    const theme = plan,
      side = device.current.side
    halt()
    const token = serial.current
    setBusy(true)
    note('准备镜头与字幕…')
    if ((await device.current.prepare()) && token === serial.current) {
      setBusy(false)
      note('')
      player.current?.start('movie', side, theme)
      add('播放 / ' + sides[side] + ' · ' + (theme === 'anc' ? '降噪原理' : '外观设计') + ' · 30 秒')
    }
  }
  function switchQuality() {
    halt()
    localStorage.setItem('xg-quality', low ? 'studio' : 'light')
    setLow(!low)
  }
  useEffect(() => {
    let dead = false,
      s: Studio
    setFail('')
    setReady(false)
    setLabels([])
    setState(init)
    try {
      s = new Studio(canvas.current!, low)
    } catch {
      setFail('浏览器未能创建 WebGL 2 场景。请开启硬件加速后重试。')
      return
    }
    device.current = s
    const p = new Player(
      s,
      setFrame,
      () => muting.current,
      () => {
        sync()
        if (s.pose.lid < 0.1) setComplete(true)
        note('')
      },
    )
    player.current = p
    s.onLabels = setLabels
    s.onPart = ({ side, part }) => void execute([{ op: 'focus', side, part }], '点选')
    s.onMove = () => {
      halt()
      note('')
    }
    s.onLoss = () => {
      halt()
      setFail('三维渲染已中断，请重新载入。')
    }
    s.load()
      .then(() => {
        if (!dead) {
          sync()
          setReady(true)
        }
      })
      .catch(() => {
        if (!dead) setFail('无法载入 ' + (low ? 'one-light' : 'one-studio') + '.glb，请切换画质或重试。')
      })
    const keys = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        stop()
        setShelf(false)
        setDrawer(false)
        setIntro(false)
      }
      if (e.code === 'Space' && p.frame && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        toggle()
      }
    }
    const hidden = () => {
      if (document.hidden) p.pause()
    }
    window.addEventListener('keydown', keys)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      dead = true
      rec.current?.abort()
      p.dispose()
      s.dispose()
      window.removeEventListener('keydown', keys)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [low])
  useEffect(() => {
    api<{ configured: boolean; model: string }>('health')
      .then((r) => setModel(r.configured ? r.model : '本地控制'))
      .catch(() => setModel('未连接'))
  }, [])
  const movie = frame?.kind === 'movie'
  const setSide = (target: Side) => {
    if (device.current) {
      halt()
      device.current.highlight()
      device.current.side = target
      sync()
    }
  }
  const sound = () => {
    muting.current = !muting.current
    setMuted(muting.current)
    if (muting.current) silence()
  }
  const selected = state.part
  return (
    <main
      className={movie ? 'film' : ''}
      data-ready={ready}
      data-side={state.side}
      data-split={state.split}
      data-color={state.color}
    >
      <div className="studioBg" />
      <div className="floor" />
      <div className="scene" ref={canvas} onDoubleClick={() => act({ op: 'reset' })}>
        {labels.map((l, i) => (
          <button
            key={l.id}
            className={'anchor a' + i + (l.active ? ' focused' : '')}
            style={{ left: l.x + '%', top: l.y + '%' }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => act({ op: 'explain', side: l.side, part: l.id })}
          >
            <i />
            <span>{names[l.id]}</span>
          </button>
        ))}
      </div>
      <header>
        <div className="brand">
          <AudioLines size={31} strokeWidth={1.35} />
          <span>GENESIS</span>
          <small> /　产品剧场</small>
        </div>
        <div className="controls">
          <button title="切换画质" aria-label="切换画质" onClick={switchQuality}>
            <SlidersHorizontal size={15} />
            <span>{low ? '流畅' : '高画质'}</span>
          </button>
          <button onClick={() => setDrawer(true)} title="导演记录" aria-label="导演记录">
            <Terminal size={16} />
            <span>导演记录</span>
          </button>
          <button onClick={sound} title={muted ? '开启声音' : '静音'} aria-label="切换声音">
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            }
            aria-label="切换全屏"
          >
            <Maximize2 />
          </button>
        </div>
      </header>
      {(!frame || frame.kind === 'anc') && (
        <aside className="copy">
          <div className="eyebrow">
            <b /> {selected ? 'COMPONENT　/　' + sides[state.side] : 'ACOUSTIC SERIES　/　01'}
          </div>
          {selected ? (
            <>
              <h1 className="partName">{names[selected]}</h1>
              <p className="explanation">{descriptions[selected]}</p>
              <button className="lineBtn" onClick={() => act({ op: 'explode', side: state.side })}>
                返回拆解全景 <ChevronRight size={15} />
              </button>
            </>
          ) : (
            <>
              <h1>
                弦光 <em>ONE</em>
              </h1>
              <p className="tagline">真无线降噪耳机</p>
              <div className="palette">
                {(Object.keys(palette) as Finish[]).map((c) => (
                  <button
                    key={c}
                    onClick={() => act({ op: 'finish', finish: c, side: 'both' })}
                    aria-label={palette[c]}
                    title={palette[c]}
                    className={'swatch ' + c + (state.color === c ? ' selected' : '')}
                  />
                ))}
                <span>{palette[state.color]}</span>
              </div>
              <button
                className="showBtn"
                disabled={!ready}
                onClick={() => {
                  halt()
                  setMode('预设分镜')
                  setPlan('anc')
                }}
              >
                <Play size={15} fill="currentColor" /> 30 秒发布秀 <ChevronRight size={16} />
              </button>
              {complete && (
                <button className="lineBtn hand" onClick={() => setIntro(true)}>
                  交还样机 <ArrowUp size={15} />
                </button>
              )}
            </>
          )}
        </aside>
      )}
      {!ready && (
        <div className="loading">
          {fail ? (
            <>
              <p>{fail}</p>
              <button onClick={switchQuality}>
                <RefreshCcw size={14} />
                重新加载
              </button>
            </>
          ) : (
            <>
              <LoaderCircle className="spin" size={25} />
              正在布置摄影棚
            </>
          )}
        </div>
      )}
      {ready && !frame && (
        <div className="hint">
          <Move3D size={17} /> 拖动旋转　·　滚轮缩放　·　点选部件
        </div>
      )}
      {!movie && (
        <div className="indexMark">
          <span>原型机</span> P–07
        </div>
      )}
      {!frame && (
        <footer>
          <div className="toolbox">
            <div className="switch">
              {(['L', 'R'] as const).map((s) => (
                <button className={state.side === s ? 'active' : ''} onClick={() => setSide(s)} key={s}>
                  {sides[s]}
                </button>
              ))}
            </div>
            <button
              disabled={!ready}
              onClick={() => act(state.up ? { op: 'close' } : { op: 'present', side: 'both' })}
            >
              <Headphones />
              {state.up ? '合盒' : '开盖升起'}
            </button>
            <button
              disabled={!ready}
              onClick={() => act({ op: state.split ? 'assemble' : 'explode', side: state.side })}
            >
              <Expand />
              {state.split ? '组装' : '拆解'}
              {sides[state.side]}
            </button>
            <button onClick={() => setShelf(!shelf)}>
              <Layers3 />
              部件
            </button>
            <button onClick={() => act({ op: 'anc', side: state.side })}>
              <Activity />
              降噪原理
            </button>
            <button title="环绕" aria-label="环绕" onClick={() => act({ op: 'orbit' })}>
              <Rotate3D />
            </button>
            <button title="复位" aria-label="复位" onClick={() => act({ op: 'reset' })}>
              <RotateCcw />
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void direct(input)
            }}
            className="command"
          >
            <span className="ai">
              <AudioLines size={20} /> AI 导演
            </span>
            <input
              maxLength={450}
              value={input}
              aria-label="导演指令"
              placeholder="试试「换成黑金，只拆开左耳」"
              onChange={(e) => setInput(e.target.value)}
            />
            <button
              type="button"
              aria-label="语音指令"
              title="点击说话，再次点击停止"
              className={listening ? 'recording' : ''}
              onClick={beginSpeech}
            >
              <Mic size={20} />
            </button>
            <button aria-label="发送指令" disabled={!ready || !input.trim()} type="submit">
              <ArrowUp size={20} />
            </button>
          </form>
          {(pending || message || busy || listening) && (
            <div className="message">
              {(busy || pending) && <LoaderCircle className="spin" size={16} />}
              {listening ? '正在聆听…' : pending ? '导演编排中…' : message || '执行中…'}
              <button onClick={stop} aria-label="立即停止">
                <CircleStop size={18} />
              </button>
            </div>
          )}
        </footer>
      )}
      {frame && (
        <div className="player">
          <div className="captions">
            <span>
              {frame.kind === 'movie' ? '0' + (frame.idx + 1) + ' / 06' : '原理示意'}　 {frame.title}
            </span>
            <p>{frame.caption}</p>
          </div>
          <div className="timeline">
            <button onClick={toggle} aria-label={frame.paused ? '继续' : '暂停'}>
              {frame.paused ? <Play /> : <Pause />}
            </button>
            <b>{frame.time.toFixed(1)}s</b>
            <div>
              <i style={{ width: (frame.time / frame.length) * 100 + '%' }} />
            </div>
            <b>{frame.length}s</b>
            <button onClick={sound} aria-label="旁白声音">
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
            <button onClick={beginSpeech} aria-label="语音打断">
              <Mic />
            </button>
            <button aria-label="停止演出" onClick={stop}>
              <CircleStop />
              停止
            </button>
          </div>
        </div>
      )}
      {frame && (frame.kind === 'anc' || (movie && frame.idx === 4 && frame.theme === 'anc')) && (
        <div className="scope">
          <span>原理示意 · 噪声 / 抵消声 / 残余</span>
          <svg viewBox="0 0 300 54">
            {['#75c7eb', '#e7b869', '#f9fbff'].map((c, i) => (
              <path
                key={c}
                d={Array.from(
                  { length: 301 },
                  (_, x) =>
                    (x === 0 ? 'M' : 'L') +
                    x +
                    ',' +
                    (27 +
                      Math.sin(x * 0.09 + frame.time * 5) *
                        [18, -14, 4][i] *
                        Math.sin((Math.PI * x) / 300)),
                ).join(' ')}
                fill="none"
                stroke={c}
                strokeWidth="1.45"
              />
            ))}
          </svg>
        </div>
      )}
      {plan && (
        <div className="veil">
          <section className="modal">
            <button className="x" aria-label="关闭" onClick={() => setPlan(undefined)}>
              <X />
            </button>
            <span className="eyebrow">
              <Clapperboard size={16} /> {mode} · 30 秒
            </span>
            <h2>发布秀分镜</h2>
            <div className="theme">
              {(['anc', 'design'] as const).map((t) => (
                <button className={t === plan ? 'active' : ''} onClick={() => setPlan(t)} key={t}>
                  {t === 'anc' ? '降噪原理' : '外观设计'}
                </button>
              ))}
              <span>
                {sides[state.side]} · {palette[state.color]}
              </span>
            </div>
            {shots(plan).map(([title], i) => (
              <div className="shot" key={title}>
                <small>
                  {String(windows[i]).padStart(2, '0')} – {String(windows[i + 1]).padStart(2, '0')} s
                </small>
                <b>{title}</b>
                <Film size={15} />
              </div>
            ))}
            <button className="showBtn" onClick={start}>
              <Play size={15} fill="currentColor" />
              开演
            </button>
          </section>
        </div>
      )}
      {(drawer || shelf) && (
        <div
          className="veil side"
          onClick={() => {
            setDrawer(false)
            setShelf(false)
          }}
        >
          <section className="drawer" onClick={(e) => e.stopPropagation()}>
            <button
              className="x"
              aria-label="关闭面板"
              onClick={() => {
                setDrawer(false)
                setShelf(false)
              }}
            >
              <X />
            </button>
            <div className="eyebrow">{drawer ? 'DIRECTOR LOG' : 'EXPLODED VIEW'}</div>
            <h2>{drawer ? '导演记录' : sides[state.side] + '部件'}</h2>
            {drawer ? (
              <>
                <p>当前服务　{model}</p>
                {!logs.length ? (
                  <p>输入指令或点击操作后，在这里查看本场的执行记录。</p>
                ) : (
                  logs.map((l, i) => (
                    <div className="entry" key={i}>
                      {l}
                    </div>
                  ))
                )}
              </>
            ) : (
              (Object.keys(names) as Part[]).map((key, i) => (
                <button
                  className="shot"
                  key={key}
                  onClick={() => act({ op: 'explain', part: key, side: state.side })}
                >
                  <small>0{i + 1}</small>
                  <b>{names[key]}</b>
                  <ChevronRight size={17} />
                </button>
              ))
            )}
          </section>
        </div>
      )}
      {intro && (
        <div className="veil">
          <section className="handoff">
            <span className="eyebrow">20:40　/　样机交接</span>
            <h2>弦光 ONE · P-07</h2>
            <p>左右耳及充电盒齐全，已交还展柜。</p>
            <button className="lineBtn" onClick={() => setIntro(false)}>
              返回剧场
            </button>
          </section>
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)

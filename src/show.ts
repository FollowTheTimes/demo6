import { type Part, type Side, type Theme, movie, shots, shotAt } from './stage'
import { Studio } from './renderer'
import { speak, silence } from './speech'
export type Play = 'movie' | 'anc'
export type Frame = {
  kind: Play
  paused: boolean
  time: number
  length: number
  title: string
  caption: string
  idx: number
  theme: Theme
}
export const ancParts: Part[] = ['MicOuter', 'DSP', 'Driver', 'MicInner']
const ancSteps = [
  ['外侧拾音麦克风', '外侧麦克风，先拾取环境里的噪声。'],
  ['信号处理芯片', '处理芯片，计算需要补偿的信号。'],
  ['发声单元', '发声单元，播放用来抵消噪声的声波。'],
  ['耳内反馈麦克风', '内侧麦克风，继续检测耳道中的残余噪声。'],
]
export class Player {
  frame: Frame | undefined
  private request = 0
  private since = 0
  private side: Side = 'L'
  private lastMark = -1
  private lastUpdate = 0
  private audio?: AudioContext
  constructor(
    private scene: Studio,
    private output: (f?: Frame) => void,
    private muted: () => boolean,
    private finish: () => void,
  ) {}
  start(kind: Play, side: Side, theme: Theme) {
    this.stop()
    this.scene.side = this.side = side
    this.frame = {
      time: 0,
      paused: false,
      kind,
      theme,
      title: '',
      caption: '',
      length: kind === 'movie' ? 30 : 16,
      idx: -1,
    }
    this.since = performance.now()
    this.lastMark = -1
    this.lastUpdate = 0
    this.request = requestAnimationFrame(this.tick)
  }
  private tick = (now: number) => {
    const f = this.frame
    if (!f || f.paused) return
    f.time = Math.min(f.length, Math.max(0, (now - this.since) / 1000))
    const film = f.kind === 'movie'
    const i = film ? shotAt(f.time) : Math.min(3, Math.floor(f.time / 4))
    const mark = film
      ? i === 4 && f.theme === 'anc'
        ? Math.min(3, Math.floor((f.time - 19) / 1.5))
        : -1
      : i
    if (mark !== this.lastMark) {
      this.scene.highlight(ancParts[mark])
      this.lastMark = mark
    }
    if (i !== f.idx) {
      f.idx = i
      const [title, caption] = film ? shots(f.theme)[i] : ancSteps[i]
      f.title = title
      f.caption = caption
      speak(caption, this.muted())
      if (film && (i === 1 || i === 5)) this.chime(i === 1 ? 690 : 390)
    }
    if (film) {
      this.scene.light(f.time)
      this.scene.set(movie(f.time, this.side, f.theme))
    }
    if (now - this.lastUpdate > 65 || f.time === f.length || this.lastUpdate === 0) {
      this.output({ ...f })
      this.lastUpdate = now
    }
    if (f.time >= f.length) {
      this.stop()
      this.finish()
      return
    }
    this.request = requestAnimationFrame(this.tick)
  }
  private chime(freq: number) {
    if (this.muted() || !window.AudioContext) return
    try {
      this.audio ??= new AudioContext()
      const ctx = this.audio,
        o = ctx.createOscillator(),
        gain = ctx.createGain()
      o.frequency.setValueAtTime(freq, ctx.currentTime)
      gain.gain.setValueAtTime(0.045, ctx.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.48)
      o.connect(gain).connect(ctx.destination)
      o.start()
      o.stop(ctx.currentTime + 0.5)
    } catch {
      /* Subtitles remain available. */
    }
  }
  pause() {
    if (!this.frame || this.frame.paused) return
    this.frame.paused = true
    cancelAnimationFrame(this.request)
    window.speechSynthesis?.pause()
    this.output({ ...this.frame })
  }
  resume() {
    if (!this.frame?.paused) return
    this.frame.paused = false
    this.since = performance.now() - this.frame.time * 1000
    window.speechSynthesis?.resume()
    this.output({ ...this.frame })
    this.request = requestAnimationFrame(this.tick)
  }
  stop() {
    silence()
    cancelAnimationFrame(this.request)
    if (!this.frame) return
    this.frame = undefined
    this.scene.light(30)
    this.scene.highlight()
    this.output()
  }
  dispose() {
    this.stop()
    void this.audio?.close()
  }
}

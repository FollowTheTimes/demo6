export const names = {
  Shell: '声学外壳',
  MicOuter: '外侧拾音麦克风',
  Board: '主电路板',
  DSP: '信号处理芯片',
  Battery: '电池模组',
  Driver: '发声单元',
  MicInner: '耳内反馈麦克风',
  Tip: '硅胶耳塞',
}
export const descriptions = {
  Shell: '弧面外壳为声学腔体提供边界。金属侧片与短柄在佩戴面外侧相接。',
  MicOuter: '外侧麦克风先拾取周围的环境声，为前馈降噪提供输入。',
  Board: '主电路板连接拾音、信号处理和电源模块，传递音频与控制信号。',
  DSP: '处理芯片根据麦克风信号估算耳内噪声，计算用于抵消部分噪声的补偿信号。',
  Battery: '电池为拾音、运算和发声供电。这里展示的是概念结构，不代表实测续航。',
  Driver: '发声单元把电信号转为声波，同时播放音乐与计算得到的抵消声。',
  MicInner: '内侧麦克风检测耳道里的残余噪声，帮助处理芯片持续调整补偿信号。',
  Tip: '柔软的耳塞贴合耳道，形成声学密封，有助于减少从缝隙传入的声音。',
}
export const palette = { silver: '月白银', gold: '曜石黑金', blue: '深海蓝' }
export type Finish = keyof typeof palette
export type Part = keyof typeof names
export type Side = 'L' | 'R'
export type Theme = 'anc' | 'design'
export type Action = {
  op:
    | 'open'
    | 'close'
    | 'present'
    | 'explode'
    | 'assemble'
    | 'finish'
    | 'focus'
    | 'explain'
    | 'anc'
    | 'show'
    | 'stop'
    | 'pause'
    | 'resume'
    | 'reset'
    | 'orbit'
  side?: Side | 'both'
  part?: Part
  finish?: Finish
  theme?: Theme
}
export type Pose = {
  lid: number
  L: number
  R: number
  splitL: number
  splitR: number
  yaw: number
  pitch: number
  distance: number
  tx: number
  ty: number
  tz: number
}
export const home = (): Pose => ({
  lid: 0,
  L: 0,
  R: 0,
  splitL: 0,
  splitR: 0,
  yaw: 0.52,
  pitch: 0.32,
  distance: 8.9,
  tx: 0,
  ty: -0.04,
  tz: 0,
})
export const clamp = (t: number) => Math.max(0, Math.min(1, t))
export const ease = (t: number) => {
  const k = clamp(t)
  return k * k * (3 - 2 * k)
}
export function lerpPose(start: Pose, end: Pose, t: number) {
  const out = { ...start }
  for (const key of Object.keys(out) as (keyof Pose)[])
    out[key] = start[key] + (end[key] - start[key]) * ease(t)
  return out
}
export const windows = [0, 4, 9, 13, 19, 25, 30]
export const shots = (theme: Theme) => [
  ['轮廓显影', '弦光 ONE'],
  ['双耳离座', '从这一刻，听见细节。'],
  ['材质微距', '金属沿着光线，勾勒声音的弧度。'],
  theme === 'anc'
    ? ['精密拆解', '每个部件，各有分工。']
    : ['立体侧片', '从耳机的侧面，看见细密的金属切线。'],
  theme === 'anc'
    ? ['自适应降噪', '感知噪声，生成抵消声，再检测残余。']
    : ['佩戴面', '柔软耳塞与弧形腔体相接，贴合耳廓。'],
  ['归位定格', '弦光 ONE · P-07'],
]
export function shotAt(time: number) {
  return Math.max(0, Math.min(5, windows.filter((x) => x <= time).length - 1))
}
export function movie(time: number, side: Side, theme: Theme): Pose {
  const t = Math.max(0, Math.min(time, 30)),
    sign = side === 'R' ? 1 : -1
  const ramp = (a: number, b: number) => ease((t - a) / (b - a))
  const lift = ramp(5.6, 8.5) - ramp(26.6, 28.3)
  const burst = theme === 'anc' ? ramp(13.4, 18) - ramp(25, 26.6) : 0
  const orbit = ramp(8.6, 12.9) - ramp(12.9, 16)
  const closeup = ramp(8.7, 10.4) - ramp(12.5, 14.4)
  const design = theme === 'design' ? ramp(13.1, 15) - ramp(24.1, 26.6) : 0
  const focus = ramp(5.1, 8.6) - ramp(26, 28.4)
  const opening = 1 - ramp(0, 4)
  return {
    ...home(),
    lid: ramp(4, 5.8) - ramp(28.3, 29.65),
    L: lift,
    R: lift,
    splitL: side === 'L' ? burst : 0,
    splitR: side === 'R' ? burst : 0,
    yaw:
      0.48 +
      opening * 0.94 -
      0.76 * focus +
      1.32 * orbit +
      0.35 * burst +
      design * (t < 19 ? 1.5 : -0.9) * sign,
    pitch: 0.32 + 0.16 * opening - 0.13 * focus + 0.12 * orbit,
    distance: 9.2 + opening * 2 + 3.2 * focus - 7.8 * closeup + 0.1 * burst - 6.3 * design,
    tx: sign * (closeup + design) * 1.15,
    ty: -0.1 + 1.28 * focus + 1.98 * (closeup + design) + 2.36 * burst,
    tz: 0.52 * (closeup + design) + 0.4 * burst,
  }
}
export const pickSide = (action: Action, last: Side): Side =>
  action.side === 'R' || action.side === 'L' ? action.side : last
export function steps(pose: Pose, act: Action, last: Side): { pose: Pose; ms: number }[] {
  let p = { ...pose }
  const batch: { pose: Pose; ms: number }[] = []
  const push = (change: Partial<Pose>, ms: number) => {
    if (Object.entries(change).some(([k, v]) => Math.abs(p[k as keyof Pose] - v) > 0.0001)) {
      p = { ...p, ...change }
      batch.push({ pose: p, ms })
    }
  }
  const side = pickSide(act, last)
  const both = act.side === 'both'
  const useL = both || side === 'L',
    useR = both || side === 'R'
  const open = () => {
    if (p.lid < 1) push({ lid: 1, ty: 0.35, tx: 0, tz: 0, yaw: 0.34, pitch: 0.42, distance: 10.4 }, 820)
  }
  if (act.op === 'open') {
    open()
    return batch
  }
  if (act.op === 'close' || act.op === 'reset') {
    push({ splitL: 0, splitR: 0, ty: 1.1, tx: 0, tz: 0, yaw: 0.36, pitch: 0.32, distance: 12.4 }, 700)
    push({ L: 0, R: 0 }, 650)
    push(home(), 750)
  } else if (act.op === 'assemble') {
    const a = useL ? 0 : p.splitL,
      b = useR ? 0 : p.splitR
    push(
      {
        splitL: a,
        splitR: b,
        tx: 0,
        ty: a || b ? 3.54 : 1.18,
        tz: 0,
        distance: 12.4,
        yaw: 0.28,
        pitch: 0.26,
      },
      850,
    )
  } else if (['present', 'explode', 'focus', 'explain', 'anc'].includes(act.op)) {
    open()
    if ((useL && p.L < 1) || (useR && p.R < 1)) {
      push(
        {
          L: useL ? 1 : p.L,
          R: useR ? 1 : p.R,
          yaw: 0.32,
          pitch: 0.24,
          tx: 0,
          ty: 1.18,
          tz: 0,
          distance: 12.35,
        },
        950,
      )
    }
    if (act.op !== 'present') {
      const left = useL ? 1 : p.splitL,
        right = useR ? 1 : p.splitR
      push(
        {
          splitL: left,
          splitR: right,
          tx: 0,
          ty: left && right ? 4.2 : 3.54,
          tz: 0.65,
          distance: left && right ? 13.6 : 11.25,
          yaw: 0.095,
          pitch: 0.14,
        },
        1100,
      )
    }
  } else if (act.op === 'orbit') {
    push({ yaw: p.yaw + Math.PI * 2 }, 3900)
  }
  return batch
}

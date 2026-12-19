import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import {
  ease,
  home,
  lerpPose,
  names,
  steps,
  pickSide,
  type Finish,
  type Part,
  type Side,
  type Pose,
  type Action,
} from './stage'

const surfaces: Record<Finish, [number, number, number]> = {
  silver: [0xe4e4e5, 0xced8df, 0x989ca7],
  gold: [0x232428, 0xe6b979, 0x49443e],
  blue: [0x173e60, 0x7fbcd5, 0x224361],
}
const parts = Object.keys(names) as Part[]
const sides: Side[] = ['L', 'R']
const offsets: Record<Part, number[]> = {
  Shell: [-2.63, 0.04, 0],
  MicOuter: [-1.98, 0.58, 0.08],
  Board: [-1.12, 0.04, 0],
  DSP: [-0.56, 0.55, 0.16],
  Battery: [0.01, -0.11, 0],
  Driver: [1.01, 0.06, 0.11],
  MicInner: [1.7, 0.59, 0.23],
  Tip: [2.83, 0.08, 0.24],
}

type ShowLabel = { id: Part; side: Side; x: number; y: number; active: boolean }
type Subject = { side: Side; part: Part }
export class Studio {
  readonly renderer: T.WebGLRenderer
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(31, 1, 0.06, 70)
  private env: T.WebGLRenderTarget
  private root?: T.Group
  private hinge!: T.Object3D
  private buds = {} as Record<Side, T.Object3D>
  private nodes: Record<string, T.Object3D> = {}
  private mats = new Map<T.MeshStandardMaterial, { name: string; color: T.Color }>()
  private shadows: T.Mesh[] = []
  private ray = new T.Raycaster()
  private fill = new T.DirectionalLight(0xadc9ff, 0.62)
  private rim = new T.DirectionalLight(0xffd5a8, 3.7)
  private key = new T.DirectionalLight(0xfff5e7, 1.6)
  private isolated?: Subject
  private groups: { target: T.Object3D; side?: Side; materials: T.MeshStandardMaterial[] }[] = []
  private frame = 0
  private handle = 0
  private tween?: { start: number; time: number; from: Pose; to: Pose; resolve: (ok: boolean) => void }
  private tint?: { start: number; targets: [T.MeshStandardMaterial, T.Color, T.Color][] }
  private lastLabels = ''
  private moved = false
  private lastPointer?: { x: number; y: number }
  private watcher: ResizeObserver
  private plane: HTMLElement
  private low: boolean
  private disposed = false
  ready = false
  pose = home()
  side: Side = 'L'
  finishes: Record<Side | 'Case', Finish> = { L: 'silver', R: 'silver', Case: 'silver' }
  selected?: Subject
  onLabels: (labels: ShowLabel[]) => void = () => {}
  onPart: (p: Subject) => void = () => {}
  onMove: () => void = () => {}
  onLoss: () => void = () => {}
  constructor(el: HTMLElement, low: boolean) {
    this.plane = el
    this.low = low
    const r = (this.renderer = new T.WebGLRenderer({
      alpha: true,
      antialias: !low,
      powerPreference: 'high-performance',
    }))
    r.setPixelRatio(Math.min(window.devicePixelRatio, low ? 1 : 1.65))
    r.toneMapping = T.ACESFilmicToneMapping
    r.toneMappingExposure = 1.05
    r.outputColorSpace = T.SRGBColorSpace
    r.setClearColor(0, 0)
    r.domElement.setAttribute('aria-label', '弦光 ONE 实时三维场景')
    el.appendChild(r.domElement)
    const pmrem = new T.PMREMGenerator(r)
    const room = new RoomEnvironment()
    this.env = pmrem.fromScene(room, 0.025)
    this.scene.environment = this.env.texture
    this.scene.environmentIntensity = 0.68
    this.scene.environmentRotation.y = -0.52
    room.dispose()
    pmrem.dispose()
    this.key.position.set(-6, 8, 4)
    this.fill.position.set(-6, 3, 2)
    this.rim.position.set(-2, 4, -5)
    this.scene.add(this.key, this.fill, this.rim)
    // Custom contact shadows remain transparent on the studio backdrop.
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const ctx = canvas.getContext('2d')!,
      grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    grad.addColorStop(0, 'rgba(0,0,0,0.96)')
    grad.addColorStop(0.49, 'rgba(0,0,0,0.71)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 256, 256)
    const map = new T.CanvasTexture(canvas)
    for (const size of [1, 1.4]) {
      const plane = new T.Mesh(
        new T.PlaneGeometry(6.1 * size, 3.05 * size),
        new T.MeshBasicMaterial({
          map,
          transparent: true,
          opacity: size === 1 ? 0.95 : 0.5,
          depthWrite: false,
        }),
      )
      plane.rotation.x = -Math.PI / 2
      plane.position.y = -1.201
      this.shadows.push(plane)
      this.scene.add(plane)
    }
    this.watcher = new ResizeObserver(() => this.resize())
    this.watcher.observe(el)
    this.resize()
    this.bind()
  }
  async load() {
    const loader = new GLTFLoader()
    const data = await loader.loadAsync(this.low ? '/one-light.glb' : '/one-studio.glb')
    if (this.disposed) return
    this.root = data.scene
    const get = (key: string) => {
      const obj = this.root!.getObjectByName(key)
      if (!obj) throw Error('缺少三维部件 ' + key)
      return obj
    }
    this.hinge = get('Case_Hinge')
    for (const side of sides) {
      this.buds[side] = get('Bud_' + side)
      for (const part of parts) {
        const obj = get(side + '_' + part)
        this.nodes[side + part] = obj
        obj.traverse((c) => {
          c.userData.objectId = { side, part }
        })
      }
    }
    this.root.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        const mat = obj.material as T.MeshStandardMaterial
        if (mat.name.match(/^(Case|L|R)_/))
          this.mats.set(mat, { name: mat.name, color: mat.color.clone() })
      }
    })
    for (const [target, side] of [
      [get('Case_Base'), undefined],
      [this.hinge, undefined],
      [this.buds.L, 'L'],
      [this.buds.R, 'R'],
    ] as const) {
      const materials = new Set<T.MeshStandardMaterial>()
      target.traverse((o) => {
        if (o instanceof T.Mesh) materials.add(o.material)
      })
      this.groups.push({ target, side, materials: [...materials].filter((m) => this.mats.has(m)) })
    }
    this.scene.add(this.root)
    this.inscription(get('Case_Base'), 'P – 0 7', 0.64, 0.143, [0, -0.5, 1.234], -0.136)
    for (const s of sides)
      this.inscription(
        this.buds[s].getObjectByName(s + '_Shell')!,
        s,
        0.09,
        0.073,
        [(s === 'L' ? -1 : 1) * 0.292, -0.475, 0.265],
        0,
      )
    this.ready = true
    this.set(home())
    this.renderer.compile(this.scene, this.camera)
    this.render()
  }
  private inscription(
    parent: T.Object3D,
    text: string,
    width: number,
    height: number,
    position: [number, number, number],
    angle: number,
  ) {
    const image = document.createElement('canvas')
    image.width = 512
    image.height = 128
    const ctx = image.getContext('2d')!
    ctx.fillStyle = '#71727a'
    ctx.font = '500 78px Arial'
    ctx.textAlign = 'center'
    ctx.fillText(text, 256, 94)
    const map = new T.CanvasTexture(image)
    map.colorSpace = T.SRGBColorSpace
    const mesh = new T.Mesh(
      new T.PlaneGeometry(width, height),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.88 }),
    )
    mesh.position.set(...position)
    mesh.rotation.x = angle
    parent.add(mesh)
  }
  private bind() {
    const canvas = this.renderer.domElement
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.onLoss()
    })
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.ready) return
      this.lastPointer = { x: e.clientX, y: e.clientY }
      this.moved = false
      canvas.setPointerCapture(e.pointerId)
    })
    canvas.addEventListener('pointermove', (e) => {
      if (!this.lastPointer) return
      const x = e.clientX - this.lastPointer.x,
        y = e.clientY - this.lastPointer.y
      if (!this.moved && Math.abs(x) + Math.abs(y) < 3) return
      if (!this.moved) this.onMove()
      this.moved = true
      this.lastPointer = { x: e.clientX, y: e.clientY }
      this.set({
        ...this.pose,
        yaw: this.pose.yaw - x * 0.009,
        pitch: T.MathUtils.clamp(this.pose.pitch + y * 0.006, -0.65, 1.25),
      })
    })
    canvas.addEventListener('pointercancel', () => {
      this.lastPointer = undefined
    })
    canvas.addEventListener('pointerup', (e) => {
      this.lastPointer = undefined
      if (this.moved || !this.root) return
      const rect = canvas.getBoundingClientRect()
      this.ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          1 - ((e.clientY - rect.top) / rect.height) * 2,
        ),
        this.camera,
      )
      const hit = this.ray.intersectObject(this.root, true).find((i) => i.object.visible)
      if (hit?.object.userData.objectId) this.onPart(hit.object.userData.objectId)
    })
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        this.onMove()
        this.set({
          ...this.pose,
          distance: T.MathUtils.clamp(this.pose.distance * Math.exp(e.deltaY * 0.001), 2, 24),
        })
      },
      { passive: false },
    )
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.plane
    if (!w || !h) return
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h, false)
    this.set(this.pose)
  }
  set(p: Pose) {
    this.pose = p
    if (!this.ready) return
    this.hinge.rotation.x = -1.92 * p.lid
    const separation = Math.max(p.splitL, p.splitR)
    for (const g of this.groups) {
      const local = g.side === 'L' ? p.splitL : g.side === 'R' ? p.splitR : 0
      const alpha = 1 - ease((separation - local - 0.28) / 0.52)
      g.target.visible = alpha > 0.01
      for (const m of g.materials) {
        const fade = alpha < 0.999
        if (m.transparent !== fade) {
          m.transparent = fade
          m.needsUpdate = true
        }
        m.opacity = alpha
      }
    }
    this.shadows.forEach((p) => (p.visible = separation < 0.75))
    for (const s of sides) {
      const sign = s === 'L' ? -1 : 1
      const bud = this.buds[s],
        out = p[s],
        split = p[s === 'L' ? 'splitL' : 'splitR']
      const together = p.splitL * p.splitR
      const apart = split * sign
      bud.position.set(
        sign * (0.91 + out * 0.26) - apart * 1.17,
        0.285 + out * 2.83 + split * 0.33 + together * (s === 'R' ? 1.55 : -0.18),
        0.04 + out * 0.51 + split * 0.35,
      )
      bud.rotation.set(
        -0.64 + out * 0.57 + split * 0.04,
        sign * (0.67 - out * 0.25) - apart * 0.42 + 0.23 * split,
        sign * (0.14 + out * 0.13) - apart * 0.27,
      )
      parts.forEach((part, i) => {
        const node = this.nodes[s + part],
          off = offsets[part]
        const f = ease(split * 1.29 - i * 0.04)
        node.position.set(off[0] * f, off[1] * f, off[2] * f)
        node.rotation.set(
          0,
          (part === 'Board' || part === 'Battery' || part === 'Driver' ? -0.54 : 0) * f,
          0,
        )
      })
    }
    const composition = 1.22 + separation * 0.24
    const fit = this.camera.aspect < composition ? composition / this.camera.aspect : 1
    const d = p.distance * fit
    const b = Math.cos(p.pitch) * d
    this.camera.position.set(
      p.tx + Math.sin(p.yaw) * b,
      p.ty + Math.sin(p.pitch) * d,
      p.tz + Math.cos(p.yaw) * b,
    )
    this.camera.lookAt(p.tx, p.ty, p.tz)
    this.camera.updateMatrixWorld()
    this.root!.updateMatrixWorld(true)
    this.render()
  }
  private pos(side: Side, part: Part) {
    return new T.Box3().setFromObject(this.nodes[side + part]).getCenter(new T.Vector3())
  }
  private render() {
    if (!this.ready || this.disposed) return
    this.renderer.render(this.scene, this.camera)
    const labels: ShowLabel[] = []
    const s = this.selected?.side || this.side
    if (this.pose[s === 'L' ? 'splitL' : 'splitR'] > 0.8) {
      const shown: Part[] = this.selected ? [this.selected.part] : ['Shell', 'DSP', 'Driver', 'MicInner']
      for (const id of shown) {
        const a = this.pos(s, id).project(this.camera)
        if (Math.abs(a.x) < 0.93 && Math.abs(a.y) < 0.88 && a.z < 1)
          labels.push({
            id,
            side: s,
            x: (1 + a.x) * 50,
            y: (1 - a.y) * 50,
            active: this.selected?.part === id,
          })
      }
    }
    const hash = JSON.stringify(
      labels.map((l) => [l.id, Math.round(l.x * 4), Math.round(l.y * 4), l.active]),
    )
    if (hash !== this.lastLabels) {
      this.lastLabels = hash
      this.onLabels(labels)
    }
  }
  private tick = (time: number) => {
    this.frame = 0
    const tr = this.tween,
      color = this.tint
    if (color) {
      const t = (time - color.start) / 580
      color.targets.forEach(([m, start, to]) => m.color.copy(start).lerp(to, ease(t)))
      if (t >= 1) this.tint = undefined
    }
    if (tr) {
      const t = (time - tr.start) / tr.time
      this.set(lerpPose(tr.from, tr.to, t))
      if (t >= 1) {
        this.tween = undefined
        tr.resolve(true)
      }
    } else if (color) this.render()
    if ((this.tween || this.tint) && !this.frame) this.frame = requestAnimationFrame(this.tick)
  }
  private animate(to: Pose, time: number) {
    return new Promise<boolean>((resolve) => {
      this.tween?.resolve(false)
      this.tween = { from: { ...this.pose }, to, time, start: performance.now(), resolve }
      if (!this.frame) this.frame = requestAnimationFrame(this.tick)
    })
  }
  light(t: number) {
    this.key.intensity = t < 4 ? 0.15 + ease(t / 3.4) * 1.45 : 1.6
    this.rim.intensity = t < 4 ? 4.5 : 3.7
    this.scene.environmentIntensity = t < 4 ? 0.12 + 0.56 * ease(t / 3.7) : 0.68
    this.scene.environmentRotation.y = -0.52 + (t < 4 ? 1 - ease(t / 4) : 0)
  }
  cancel() {
    this.handle++
    this.tween?.resolve(false)
    this.tween = undefined
    this.light(30)
    this.render()
  }
  setFinish(color: Finish, side: Side | 'both' = 'both') {
    if (side === 'both') this.finishes = { L: color, R: color, Case: color }
    else this.finishes[side] = color
    const targets: [T.MeshStandardMaterial, T.Color, T.Color][] = []
    for (const [mat, { name }] of this.mats) {
      const [owner, key] = name.split('_')
      const f = this.finishes[owner as Side | 'Case']
      targets.push([
        mat,
        mat.color.clone(),
        new T.Color(surfaces[f][['coat', 'accent', 'lining'].indexOf(key)]),
      ])
    }
    this.tint = { targets, start: performance.now() }
    if (!this.frame) this.frame = requestAnimationFrame(this.tick)
  }
  highlight(part?: Part) {
    if (this.isolated) {
      Object.values(this.nodes).forEach((item) => (item.visible = true))
      this.isolated = undefined
    }
    this.selected = part ? { part, side: this.side } : undefined
    // Highlight by a thin world-space bounding ring, never recolor the board or rubber.
    this.plane.dataset.focus = part || ''
    this.render()
  }
  async perform(a: Action) {
    const token = ++this.handle
    if (a.op === 'finish') {
      this.setFinish(a.finish || 'silver', a.side || 'both')
      return true
    }
    if (a.op === 'reset') {
      this.side = 'L'
      this.setFinish('silver')
    }
    if (a.side === 'L' || a.side === 'R') this.side = pickSide(a, this.side)
    this.highlight()
    for (const step of steps(this.pose, a, this.side)) {
      if (!(await this.animate(step.pose, step.ms)) || token !== this.handle) return false
    }
    if ((a.op === 'focus' || a.op === 'explain') && a.part) {
      const pos = this.pos(this.side, a.part)
      this.highlight(a.part)
      this.isolated = this.selected
      for (const [key, node] of Object.entries(this.nodes)) node.visible = key === this.side + a.part
      const near = ['MicInner', 'MicOuter', 'DSP'].includes(a.part)
      return await this.animate(
        {
          ...this.pose,
          tx: pos.x,
          ty: pos.y,
          tz: pos.z,
          distance: near ? 1.36 : a.part === 'Shell' ? 4.5 : 2.65,
          yaw: 0.55,
          pitch: 0.27,
        },
        780,
      )
    }
    return token === this.handle
  }
  async prepare() {
    this.cancel()
    this.highlight()
    return this.animate(home(), 950)
  }
  dispose() {
    this.disposed = true
    this.cancel()
    this.watcher.disconnect()
    cancelAnimationFrame(this.frame)
    this.scene.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose()
        obj.material.map?.dispose()
        obj.material.dispose()
      }
    })
    this.env.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}

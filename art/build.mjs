// Original parametric product model. Run with Node 22+ from the application root.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { writeFile } from 'node:fs/promises'

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((data) => {
      this.result = data
      this.onloadend?.()
    })
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((data) => {
      this.result = 'data:application/octet-stream;base64,' + Buffer.from(data).toString('base64')
      this.onloadend?.()
    })
  }
}
const PI = Math.PI
let n = 64
const material = (name, color, metalness, roughness) =>
  Object.assign(new T.MeshStandardMaterial({ color, metalness, roughness }), { name })
const finish = (side) => ({
  coat: material(side + '_coat', 0xe9e6e1, 0.31, 0.24),
  accent: material(side + '_accent', 0xbabcd2, 0.94, 0.22),
  lining: material(side + '_lining', 0x999ba0, 0.34, 0.33),
})
const ink = material('Graphite', 0x141820, 0.42, 0.35)
const grille = material('Acoustic mesh', 0x070b10, 0.15, 0.6)
const copper = material('Copper', 0xd6965d, 0.93, 0.26)
const alloy = material('Anodised aluminium', 0xabb4bf, 0.91, 0.2)
const mboard = material('PCB', 0x13504b, 0.55, 0.34)
const rubber = material('Silicone', 0x84868a, 0.02, 0.52)
const light = material('PowerLED', 0xdffff5, 0.1, 0.17)
light.emissive.setHex(0xc8fff1)
light.emissiveIntensity = 2.4

function part(parent, name, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.name = name
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const obj = new T.Mesh(geo, mat)
  parent.add(obj)
  obj.position.set(x, y, z)
  return obj
}
function ell(p, m, w, h, d, x, y, z) {
  const a = mesh(p, new T.SphereGeometry(1, n / 2, (n / 3) | 0), m, x, y, z)
  a.scale.set(w, h, d)
  return a
}
function box(p, m, w, h, d, r, x = 0, y = 0, z = 0) {
  return mesh(p, new RoundedBoxGeometry(w, h, d, n > 50 ? 4 : 2, r), m, x, y, z)
}
function disc(p, m, r, d, x, y, z) {
  const c = mesh(p, new T.CylinderGeometry(r, r, d, n / 2), m, x, y, z)
  c.rotation.x = PI / 2
  return c
}
function hoop(p, m, r, t, x, y, z) {
  return mesh(p, new T.TorusGeometry(r, t, n > 50 ? 10 : 6, n / 2), m, x, y, z)
}
// Each horizontal section is a superellipse. Radius is controlled independently along height.
function skin(p, m, rings, w = 2.18, d = 1.24, e = 0.76) {
  const pos = [],
    faces = []
  const signed = (v) => Math.sign(v) * Math.pow(Math.abs(v), e)
  for (const [y, s] of rings) {
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 2 * PI
      pos.push(w * s * signed(Math.cos(t)), y, d * s * signed(Math.sin(t)))
    }
  }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * n + i,
        b = a + n,
        c = j * n + ((i + 1) % n)
      faces.push(a, b, c, b, c + n, c)
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  return mesh(p, geo, m)
}
function makeCase(root) {
  const f = finish('Case'),
    base = part(root, 'Case_Base')
  skin(base, f.coat, [
    [-1.2, 0.001],
    [-1.2, 0.63],
    [-1.19, 0.73],
    [-1.15, 0.79],
    [-1.08, 0.85],
    [-0.96, 0.91],
    [-0.8, 0.955],
    [-0.6, 0.98],
    [-0.38, 0.994],
    [-0.1, 1],
    [0.1, 1],
    [0.125, 0.998],
    [0.138, 0.993],
    [0.14, 0.986],
    [0.14, 0.001],
  ])
  skin(base, f.accent, [
    [0.125, 0.995],
    [0.135, 0.999],
    [0.16, 0.998],
    [0.169, 0.99],
    [0.169, 0.945],
  ])
  skin(base, ink, [
    [0.149, 0.99],
    [0.169, 0.991],
    [0.183, 0.982],
    [0.184, 0.91],
    [0.184, 0.001],
  ])
  skin(base, f.lining, [
    [0.17, 0.945],
    [0.181, 0.943],
    [0.2, 0.934],
    [0.215, 0.915],
    [0.215, 0.001],
  ])
  for (const sign of [-1, 1]) {
    const x = 0.91 * sign
    ell(base, ink, 0.7, 0.038, 0.83, x, 0.222, 0.012)
    ell(base, grille, 0.61, 0.048, 0.72, x, 0.232, 0.019)
    const seal = hoop(base, f.accent, 0.718, 0.018, x, 0.235, 0.01)
    seal.rotation.x = PI / 2
    seal.scale.set(0.965, 1.13, 1)
    for (const dx of [-0.08, 0.08]) disc(base, copper, 0.037, 0.04, x + dx, 0.29, 0.38).rotation.x = 0
  }
  // Narrow inset status window and a tiny physical indicator.
  box(base, f.accent, 0.56, 0.074, 0.035, 0.025, 0, -0.19, 1.232)
  box(base, ink, 0.48, 0.045, 0.038, 0.021, 0, -0.19, 1.242)
  box(base, light, 0.22, 0.018, 0.02, 0.009, 0, -0.188, 1.264)
  box(base, ink, 0.45, 0.123, 0.14, 0.05, 0, -0.74, -1.125)
  box(base, alloy, 0.32, 0.021, 0.095, 0.01, 0, -0.74, -1.17)
  const hinge = part(root, 'Case_Hinge', 0, 0.2, -1.2)
  const lid = part(hinge, 'Case_Lid', 0, -0.2, 1.2)
  skin(lid, f.coat, [
    [0.192, 0.001],
    [0.192, 0.975],
    [0.194, 0.992],
    [0.212, 1],
    [0.29, 1.002],
    [0.4, 0.995],
    [0.53, 0.98],
    [0.67, 0.946],
    [0.79, 0.89],
    [0.88, 0.81],
    [0.946, 0.69],
    [0.99, 0.54],
    [1.016, 0.37],
    [1.031, 0.18],
    [1.036, 0.001],
  ])
  skin(lid, f.accent, [
    [0.183, 0.96],
    [0.188, 0.992],
    [0.199, 0.998],
    [0.212, 0.998],
  ])
  skin(lid, f.lining, [
    [0.166, 0.001],
    [0.167, 0.905],
    [0.177, 0.926],
    [0.196, 0.932],
  ])
  for (const sign of [-1, 1]) {
    const cup = ell(lid, f.lining, 0.69, 0.09, 0.795, sign * 0.91, 0.16, 0)
    cup.scale.y = 0.075
    const edge = hoop(lid, f.accent, 0.71, 0.009, sign * 0.91, 0.158, 0)
    edge.rotation.x = PI / 2
    edge.scale.set(0.974, 1.12, 1)
  }
  box(base, f.accent, 1.35, 0.17, 0.2, 0.055, 0, 0.145, -1.195)
  // A small tactile inlaid waveform on the crown.
  ;[0.105, 0.225, 0.346, 0.177, 0.277, 0.14, 0.075].forEach((d, i) => {
    box(lid, f.accent, 0.027, 0.009, d, 0.004, (i - 3) * 0.067, 1.036 - 0.001 * Math.abs(i - 3), 0)
  })
}
function makeBud(root, side, sign) {
  const bud = part(root, 'Bud_' + side),
    f = finish(side)
  const comp = (name) => part(bud, side + '_' + name)
  const shell = comp('Shell')
  ell(shell, f.coat, 0.53, 0.5, 0.383, 0, 0, 0)
  const stem = part(shell, side + '_Stem', sign * 0.248, -0.31, 0.065)
  stem.rotation.z = sign * 0.15
  box(stem, f.coat, 0.347, 0.97, 0.346, 0.159, 0, -0.15, 0.006)
  box(stem, f.accent, 0.321, 0.127, 0.312, 0.058, 0, -0.565, 0.006)
  box(stem, grille, 0.264, 0.033, 0.26, 0.016, 0, -0.628, 0.006)
  box(stem, f.accent, 0.2, 0.58, 0.056, 0.028, 0, -0.188, 0.165)
  box(stem, ink, 0.098, 0.042, 0.025, 0.018, 0, -0.365, 0.192)
  box(stem, f.lining, 0.036, 0.15, 0.014, 0.006, 0, -0.126, 0.195)
  const cap = part(shell, side + '_Face', 0, 0.04, 0.238)
  cap.rotation.z = sign * 0.32
  ell(cap, f.accent, 0.424, 0.367, 0.174, 0, 0, 0)
  ell(cap, f.lining, 0.385, 0.327, 0.161, 0, 0, 0.032)
  ell(cap, f.coat, 0.355, 0.302, 0.139, 0, 0, 0.061)
  const ring = hoop(cap, f.accent, 0.34, 0.012, 0, 0, 0.115)
  ring.scale.set(1.064, 0.9, 1)
  ;[0.07, 0.145, 0.203, 0.09, 0.15, 0.07, 0.04].forEach((h, i) =>
    box(cap, f.accent, 0.018, h, 0.013, 0.005, (i - 3) * 0.042, 0, 0.2 - 0.003 * Math.abs(i - 3)),
  )
  const out = comp('MicOuter')
  box(out, ink, 0.208, 0.066, 0.08, 0.032, 0, 0.29, 0.362)
  for (let i = -2; i <= 2; i++) disc(out, alloy, 0.009, 0.014, i * 0.032, 0.29, 0.403)
  const board = comp('Board')
  disc(board, mboard, 0.363, 0.052, 0, 0, 0.08)
  hoop(board, copper, 0.34, 0.009, 0, 0, 0.109)
  for (let i = 0; i < 18; i++) {
    const t = (2 * PI * i) / 18
    box(
      board,
      i % 3 ? alloy : ink,
      0.043,
      0.053,
      0.023,
      0.004,
      0.27 * Math.cos(t),
      0.27 * Math.sin(t),
      0.111,
    ).rotation.z = t
    if (i % 2)
      box(
        board,
        copper,
        0.105,
        0.009,
        0.008,
        0.003,
        0.199 * Math.cos(t),
        0.199 * Math.sin(t),
        0.115,
      ).rotation.z = t
  }
  const chip = comp('DSP')
  box(chip, ink, 0.297, 0.267, 0.071, 0.019, 0, 0, 0.16)
  box(chip, alloy, 0.212, 0.186, 0.01, 0.005, 0, 0, 0.198)
  for (let i = -3; i <= 3; i++)
    for (const s of [-1, 1]) box(chip, copper, 0.019, 0.044, 0.017, 0.002, i * 0.036, 0.151 * s, 0.141)
  const battery = comp('Battery')
  disc(battery, alloy, 0.335, 0.169, 0, 0, -0.063)
  hoop(battery, ink, 0.314, 0.014, 0, 0, 0.022)
  disc(battery, copper, 0.187, 0.019, 0, 0, 0.024)
  box(battery, alloy, 0.359, 0.055, 0.021, 0.007, 0.09, 0, 0.04)
  const driver = comp('Driver')
  disc(driver, ink, 0.318, 0.141, 0, 0, -0.238)
  for (let i = 0; i < 6; i++) hoop(driver, copper, 0.275 - i * 0.019, 0.011, 0, 0, -0.16)
  ell(driver, alloy, 0.157, 0.157, 0.05, 0, 0, -0.16)
  const inside = comp('MicInner')
  disc(inside, alloy, 0.112, 0.075, -sign * 0.143, 0.05, -0.329)
  disc(inside, grille, 0.079, 0.085, -sign * 0.143, 0.05, -0.33)
  hoop(inside, copper, 0.088, 0.0026, -sign * 0.143, 0.05, -0.291)
  for (let i = -3; i <= 3; i++)
    for (let j = -3; j <= 3; j++) {
      if (i * i + j * j < 12)
        disc(inside, rubber, 0.0045, 0.002, -sign * 0.143 + i * 0.019, 0.05 + j * 0.019, -0.2865)
    }
  for (let i = -1; i <= 1; i++)
    box(inside, copper, 0.025, 0.04, 0.033, 0.004, i * 0.049 - sign * 0.143, -0.061, -0.308)
  const tip = comp('Tip')
  const nozzle = part(tip, side + '_Nozzle', -sign * 0.314, 0.048, -0.225)
  nozzle.rotation.y = sign * 0.91
  disc(nozzle, ink, 0.221, 0.31, 0, 0, -0.093)
  ell(nozzle, rubber, 0.315, 0.317, 0.213, 0, 0, -0.315)
  disc(nozzle, grille, 0.145, 0.09, 0, 0, -0.497)
  hoop(nozzle, rubber, 0.159, 0.047, 0, 0, -0.506)
  hoop(nozzle, ink, 0.103, 0.01, 0, 0, -0.54)
  bud.position.set(sign * 0.91, 0.285, 0.04)
  bud.rotation.set(-0.64, sign * 0.67, sign * 0.14)
}
// Preserve selectable assemblies but batch their static details by material.
function batch(group) {
  group.updateWorldMatrix(true, true)
  const inverse = group.matrixWorld.clone().invert()
  const byMaterial = new Map()
  group.traverse((child) => {
    if (!child.isMesh) return
    const geometry = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()
    geometry.deleteAttribute('uv')
    geometry.applyMatrix4(inverse.clone().multiply(child.matrixWorld))
    if (!byMaterial.has(child.material)) byMaterial.set(child.material, [])
    byMaterial.get(child.material).push(geometry)
  })
  group.clear()
  for (const [mat, geos] of byMaterial) {
    const geo = mergeVertices(mergeGeometries(geos), 1e-6)
    const ids = geo.getIndex().array,
      triangles = []
    for (let i = 0; i < ids.length; i += 3) {
      const a = ids[i],
        b = ids[i + 1],
        c = ids[i + 2]
      if (a !== b && b !== c && a !== c) triangles.push(a, b, c)
    }
    geo.setIndex(triangles)
    mesh(group, geo, mat)
  }
}
for (const [quality, segments] of [
  ['studio', 96],
  ['light', 40],
]) {
  n = segments
  const root = new T.Group()
  root.name = 'XG_ONE_P07'
  makeCase(root)
  makeBud(root, 'L', -1)
  makeBud(root, 'R', 1)
  for (const id of ['Case_Base', 'Case_Lid']) batch(root.getObjectByName(id))
  for (const s of ['L', 'R']) for (const g of root.getObjectByName('Bud_' + s).children) batch(g)
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, trs: true })
  await writeFile('public/one-' + quality + '.glb', new Uint8Array(glb))
  console.log(quality, glb.byteLength)
}

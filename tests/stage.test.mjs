import test from 'node:test'
import assert from 'node:assert/strict'
import { home, steps, lerpPose, movie, shotAt, windows, shots } from '../src/stage.ts'

test('闭盒场景直达左耳部件，先开盖再离座后拆解', () => {
  const batch = steps(home(), { op: 'focus', side: 'L', part: 'MicInner' }, 'R')
  assert.equal(batch.length, 3)
  assert.equal(batch[0].pose.lid, 1)
  assert.equal(batch[0].pose.L, 0)
  assert.equal(batch[1].pose.L, 1)
  assert.equal(batch[1].pose.splitL, 0)
  assert.equal(batch[2].pose.splitL, 1)
  for (const s of batch) assert.equal(s.pose.R + s.pose.splitR, 0)
})
test('双耳悬停后只拆右耳，另一只的离座状态不改变', () => {
  const p = steps(home(), { op: 'present', side: 'both' }, 'L').at(-1).pose
  const result = steps(p, { op: 'explode', side: 'R' }, 'L').at(-1).pose
  assert.equal(result.splitL, 0)
  assert.equal(result.L, 1)
  assert.equal(result.splitR, 1)
})
test('20轮拆解、装配和复位无累积漂移', () => {
  let p = home()
  for (let i = 0; i < 20; i++) {
    for (const op of ['explode', 'assemble', 'close']) {
      const batch = steps(p, { op, side: 'both' }, 'L')
      for (const s of batch) p = s.pose
    }
    assert.deepEqual(p, home())
  }
})
test('双分镜时间轴边界一致，暂停可复用同一帧', () => {
  for (const theme of ['anc', 'design']) {
    assert.equal(shots(theme).length, 6)
    for (const [idx, a] of windows.slice(0, -1).entries()) assert.equal(shotAt(a), idx)
    assert.equal(shotAt(-1), 0)
    assert.equal(shotAt(31), 5)
    assert.deepEqual(movie(9, 'L', theme), movie(9, 'L', theme))
    assert.equal(movie(30, 'R', theme).lid, 0)
    assert.equal(movie(20, 'R', theme).splitR, theme === 'anc' ? 1 : 0)
    for (let i = 0; i <= 1800; i++)
      assert.ok(Object.values(movie(i / 60, 'R', theme)).every(Number.isFinite))
  }
})
test('超范围过渡不会过冲', () => {
  const b = { ...home(), lid: 1 }
  assert.deepEqual(lerpPose(home(), b, 3), b)
  assert.deepEqual(lerpPose(home(), b, -0.1), home())
})

import { expect, test } from '@playwright/test'

test('实时模型驱动左右耳、语境追问、手动接管与取消旧请求', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  const main = page.locator('main'),
    command = page.getByLabel('导演指令')
  await expect(main).toHaveAttribute('data-ready', 'true')
  const tell = async (s: string) => {
    await command.fill(s)
    await command.press('Enter')
  }
  await page.screenshot({ path: 'test-results/idle.png' })
  await page.getByRole('button', { name: '开盖升起', exact: true }).click()
  await expect(page.getByRole('button', { name: '合盒', exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/open.png' })
  await tell('换成黑金，只拆左耳，右边别动')
  await expect(main).toHaveAttribute('data-split', 'true')
  await expect(main).toHaveAttribute('data-side', 'L')
  await expect(main).toHaveAttribute('data-color', 'gold')
  await page.screenshot({ path: 'test-results/exploded.png' })
  await tell('聚焦刚才那只耳机的内麦')
  await expect(page.locator('.partName')).toContainText('耳内反馈麦克风')
  await expect(page.locator('.message')).toBeHidden()
  await page.screenshot({ path: 'test-results/microphone.png' })
  await tell('它是做什么的？')
  await expect(page.locator('.message')).toBeHidden()
  await expect(page.locator('.explanation')).toContainText('残余噪声')
  await page.getByLabel('导演记录').click()
  await expect(page.locator('.drawer')).toContainText('AI 导演')
  await page.getByLabel('关闭面板').click()
  await page.getByRole('button', { name: '复位', exact: true }).click()
  await expect(main).toHaveAttribute('data-split', 'false')
  await page.route('**/api/direct', async (route) => {
    await new Promise((r) => setTimeout(r, 1250))
    const data = route.request().postDataJSON()
    await route.fulfill({ json: { ...data, mode: 'model', actions: [{ op: 'explode', side: 'R' }] } })
  })
  await tell('拆右耳')
  await page.getByLabel('立即停止').click()
  await page.waitForTimeout(1800)
  await expect(main).toHaveAttribute('data-split', 'false')
  await page.getByRole('button', { name: '右耳', exact: true }).click()
  await page.getByRole('button', { name: '部件', exact: true }).click()
  await page.getByText('电池模组', { exact: true }).click()
  await expect(page.locator('.partName')).toContainText('电池')
  await expect(main).toHaveAttribute('data-side', 'R')
  expect(errors).toEqual([])
})

test('发布秀可暂停、中途停止、复位，拒绝麦克风后仍能操作', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '30 秒发布秀' }).click()
  await page.getByRole('button', { name: '开演', exact: true }).click()
  await expect(page.locator('.player')).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: '继续', exact: true })).toBeVisible()
  const frozen = await page.locator('.timeline b').first().innerText()
  await page.waitForTimeout(500)
  expect(await page.locator('.timeline b').first().innerText()).toBe(frozen)
  await page.keyboard.press('Space')
  await page.waitForTimeout(350)
  await page.keyboard.press('Escape')
  await expect(page.locator('.player')).toBeHidden()
  await page.getByLabel('语音指令').click()
  await page.getByLabel('深海蓝').click()
  await expect(page.locator('main')).toHaveAttribute('data-color', 'blue')
})

test('1080p 三次连播 · 降噪与外观两种主题的 30 秒时长', async ({ page }) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.goto('/')
  await expect(page.locator('main')).toHaveAttribute('data-ready', 'true')
  await page.getByLabel('切换声音').click()
  for (const theme of ['降噪原理', '外观设计', '降噪原理']) {
    await page.getByRole('button', { name: '30 秒发布秀' }).click()
    await page.locator('.theme').getByText(theme).click()
    const measurements = page.evaluate(
      () =>
        new Promise<{ seconds: number; fps: number; longest: number }>((resolve) => {
          let start = 0,
            last = 0,
            frames = 0,
            gap = 0
          function sample(now: number) {
            if (document.querySelector('.player')) {
              if (!start) {
                start = now
                last = now
              }
              gap = Math.max(gap, now - last)
              last = now
              frames++
            } else if (start) {
              resolve({
                seconds: (now - start) / 1000,
                fps: (frames * 1000) / (now - start),
                longest: gap,
              })
              return
            }
            requestAnimationFrame(sample)
          }
          requestAnimationFrame(sample)
        }),
    )
    await page.getByRole('button', { name: '开演', exact: true }).click()
    await expect(
      page.getByText(theme === '降噪原理' ? '04 / 06　 精密拆解' : '04 / 06　 立体侧片', {
        exact: false,
      }),
    ).toBeVisible({ timeout: 30000 })
    const m = await measurements
    console.log(theme, JSON.stringify(m))
    expect(Math.abs(m.seconds - 30)).toBeLessThan(0.5)
    await expect(page.getByText('交还样机', { exact: true })).toBeVisible()
  }
  await page.getByText('交还样机', { exact: true }).click()
  await expect(page.locator('.handoff')).toContainText('P-07')
})

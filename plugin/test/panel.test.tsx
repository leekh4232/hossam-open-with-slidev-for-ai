// 패널이 MCP 서버를 어떻게 부르고 무엇을 그리는지 시험함. 서버는 흉내 냄: claude plugin test .
import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'slidev-for-ai', component: 'Pane', requestId: 'slides',
  props: { title: '슬라이드', isFocused: false, bodyColumns: 50, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const
const A = '/work/보고서/매출.md', B = '/work/README.md'

/** 서버와 엔진을 흉내 내고, 받은 도구 호출을 모음 */
function fake(on: any, { app = true, taken = false, building = Promise.resolve() } = {}) {
  const calls: any[] = []
  let open: any[] = []
  const ok = (v: unknown) => ({ value: { content: [{ type: 'text', text: JSON.stringify(v) }], isError: false } })
  const no = (text: string) => ({ value: { content: [{ type: 'text', text }], isError: true } })
  on('command.register', () => ({ value: { command: 'slidev-panel' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: '/work' }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('mcp.connect', () => ({ value: { isConnected: true, server: 'plugin:slidev-for-ai:slidev' } }))
  on('mcp.call', async (_: any, e: any) => {
    calls.push(e)
    const args = e.args ?? {}
    if (e.server === 'Claude_Browser') return app ? ok({}) : no('no browser')
    if (e.tool === 'slidev_list') return ok({ folder: '/work', open, partial: false, plugin: { version: '0.3.0', update: '자동 업데이트 켜짐' }, decks: [{ file: A, theme: 'bricks', deck: true }, { file: B, theme: '', deck: false }] })
    if (e.tool === 'slidev_open') { open = [{ file: args.file, url: 'http://localhost:3130/', ready: true }]; return ok({ file: args.file, url: 'http://localhost:3130/', port: 3130 }) }
    if (e.tool === 'slidev_help') return { value: { content: [{ type: 'text', text: '사용법 페이지를 열었습니다' }], isError: false } }
    if (e.tool === 'slidev_stop') { open = []; return ok({ stopped: args.file }) }
    await building
    if (taken && !args.overwrite) return no('확인한 뒤 overwrite: true 로 부르세요.')
    return ok({ created: [args.file.replace('.md', `.${args.format}`)] })
  })
  return calls
}
const start = async ($: any) => {
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'slidev-panel', args: '' })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`목록 · 열기 · 중지 (${surface})`, async ($, on) => {
    const calls = fake(on)
    await start($)
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /매출\.md/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /README/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /버전 0\.3\.0 · 자동 업데이트 켜짐/ })).toBeDefined()
    await ui.press({ key: `open:${A}` })
    expect(calls.some(c => c.server === 'Claude_Browser' && c.args.url === 'http://localhost:3130/')).toBe(true)
    expect(await ui.find({ type: 'Text', text: /1개 열림/ })).toBeDefined()
    await ui.press({ key: `stop:${A}` })
    expect(await ui.find({ type: 'Text', text: /0개 열림/ })).toBeDefined()
    await ui.unmount()
  })
}

test('찾기에는 슬라이드가 아닌 md 도 나옴', async ($, on) => {
  fake(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.input({ key: 'find', text: 'readme', kind: 'change' })
  expect(await ui.find({ type: 'Text', text: /README/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /매출\.md/ })).toBeUndefined()
  await ui.unmount()
})

test('앱 안의 브라우저가 없으면 기본 브라우저로 엶', async ($, on) => {
  const calls = fake(on, { app: false })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  await ui.press({ key: `open:${A}` })
  expect(calls.some(c => c.tool === 'slidev_open' && c.args.browser === true)).toBe(true)
  await ui.unmount()
})

test('도움말은 사용법 페이지를 엶', async ($, on) => {
  const calls = fake(on)
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'help' })
  expect(calls.some(c => c.tool === 'slidev_help')).toBe(true)
  expect(await ui.find({ type: 'Text', text: /사용법 페이지를 열었습니다/ })).toBeDefined()
  await ui.unmount()
})

test('내보내는 동안에도 그 파일의 첫 단추가 남음', async ($, on) => {
  let finish = () => {}
  fake(on, { building: new Promise<void>(done => { finish = done }) })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const exporting = ui.select({ key: `export:0:${A}`, value: 'html' })
  while (!(await ui.find({ type: 'Button', text: /HTML 만드는 중/ }))) await new Promise(r => setTimeout(r, 5))
  expect((await ui.find({ type: 'Button', text: /HTML 만드는 중/ }))?.key).toBe(`open:${A}`)
  finish()
  await exporting
  expect(await ui.find({ type: 'Text', text: /저장됨/ })).toBeDefined()
  await ui.unmount()
})

test('덮어쓰기는 물어본 뒤에만 함', async ($, on) => {
  const calls = fake(on, { taken: true })
  await start($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.select({ key: `export:0:${A}`, value: 'html' })
  expect(await ui.find({ type: 'Text', text: /덮어쓸까요/ })).toBeDefined()
  expect(calls.some(c => c.args?.overwrite === true)).toBe(false)
  await ui.press({ key: 'overwrite' })
  expect(await ui.find({ type: 'Text', text: /저장됨/ })).toBeDefined()
  expect(calls.some(c => c.args?.overwrite === true)).toBe(true)
  await ui.unmount()
})

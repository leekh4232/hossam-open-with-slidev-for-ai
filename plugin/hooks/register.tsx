// 슬라이드 패널. 버튼은 이 플러그인의 MCP 서버(server/mcp.js)를 바로 부르므로 Claude 의 차례를 쓰지 않음
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Deck, View } from '../types'

const PANE = 'slides'
const COMMAND = 'slidev-panel'
const SHOWN = 30   // 한 번에 그리는 파일 수. 나머지는 이름으로 찾음
const FORMATS = ['html', 'pdf', 'pptx', 'png', 'md']
const EMPTY: View = { folder: '', decks: [], open: [], partial: false, query: '', busy: {}, jobs: 0, note: '', confirm: null, plugin: { version: '', update: '' } }
const view = atom({ plugin: 'slidev-for-ai', key: 'view' } as const, EMPTY, { shape: 'view-3' })

const base = (file: string) => (file.split(/[\\/]/).pop() ?? file).normalize('NFC')   // macOS 는 한글을 자모로 나눠 줄 수 있음
const set = ($: EngineInterface, part: Partial<View>) => update($, view, v => ({ ...v, ...part }))

/** MCP 도구를 부르고 글을 돌려줌. 도구가 실패하면 그 안내문으로 던짐 */
async function call($: EngineInterface, tool: string, args: Record<string, unknown>): Promise<string> {
  const server = await $.mcp.connect('slidev')
  if (!server.isConnected) throw new Error(`Hossam Open with Slidev 서버에 연결하지 못했습니다: ${server.message}`)
  const { content, isError } = await $.mcp.call(server.server, tool, args)
  const text = content[0]?.type === 'text' ? content[0].text : ''   // 둘째부터는 업데이트 알림. 패널은 맨 아래 줄에 상태를 따로 보임
  if (isError) throw new Error(text)
  return text
}
const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

async function refresh($: EngineInterface) {
  const { folder, open, decks, partial, plugin = EMPTY.plugin } = JSON.parse(await call($, 'slidev_list', { folder: await $.session.root() }))
  await set($, { folder, open, decks, partial, plugin })
}

/** 파일 하나의 일을 하고 결과를 패널 아래 줄에 적음 */
async function work($: EngineInterface, file: string, doing: string, job: () => Promise<string>) {
  // 누른 단추가 사라지면 선택이 옆의 '내보내기'로 밀려 목록이 저절로 펼쳐지므로, 일하는 동안에도 남는 단추로 먼저 옮김
  try { await $.ui.focus({ requestId: PANE, key: `open:${file}` }) } catch { /* 옮기지 못해도 일은 함 */ }
  await update($, view, v => ({ ...v, busy: { ...v.busy, [file]: doing }, jobs: v.jobs + 1, note: '', confirm: null }))
  let note: string
  try { note = await job() } catch (e) { note = messageOf(e) }
  await update($, view, v => {
    const { [file]: _, ...busy } = v.busy
    return { ...v, busy, note: v.confirm ? v.note : note }
  })
  await refresh($).catch(e => set($, { note: messageOf(e) }))
}

/** 앱 안의 브라우저에 띄우고, 그 브라우저가 없으면(터미널) 기본 브라우저로 엶 */
async function show($: EngineInterface, file: string, url: string) {
  try {
    const { isError } = await $.mcp.call('Claude_Browser', 'preview_start', { url })
    if (!isError) return
  } catch { /* 앱 안의 브라우저가 없음 */ }
  await call($, 'slidev_open', { file, browser: true })
}

const open = ($: EngineInterface, file: string) => work($, file, '여는 중', async () => {
  const { url } = JSON.parse(await call($, 'slidev_open', { file }))
  await show($, file, url)
  return `${base(file)} 열림: ${url}`
})
const stop = ($: EngineInterface, file: string) => work($, file, '중지하는 중', async () => {
  await call($, 'slidev_stop', { file })
  return `${base(file)} 중지됨`
})
const exportTo = ($: EngineInterface, file: string, format: string, overwrite = false) =>
  work($, file, `${format.toUpperCase()} 만드는 중`, async () => {
    try {
      return `저장됨: ${JSON.parse(await call($, 'slidev_build', { file, format, overwrite })).created.join(', ')}`
    } catch (e) {
      if (!messageOf(e).includes('overwrite: true')) throw e
      await set($, { confirm: { file, format } })
      return ''
    }
  })

async function feedback($: EngineInterface) {
  let note = '기본 브라우저에 「불편한 점 보내기」 페이지를 열었습니다.'
  try { await call($, 'slidev_feedback', {}) } catch (e) { note = messageOf(e) }
  await set($, { note })
}

async function help($: EngineInterface) {
  await set($, { note: await call($, 'slidev_help', {}).catch(messageOf) })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMAND, description: '슬라이드 패널 열기: md 파일마다 열기 · 내보내기 · 중지 버튼' })
    return next(e)
  })

  on('command.run', { command: COMMAND }, async $ => {
    await $.ui.open({ id: PANE, title: '슬라이드' })
    try { await refresh($) } catch (e) { return { text: messageOf(e) } }
    return { text: '슬라이드 패널을 열었습니다.' }
  })

  // Claude 가 덱을 만들거나 띄웠을 수 있으므로, 패널이 열려 있으면 차례가 끝날 때 목록을 다시 읽음
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (e.agentId === undefined && (await $.ui.panes()).some(p => p.id === PANE)) void refresh($).catch(() => {})
    return done
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Input, Select, Text } = $.ui.resolve(e)
    const v = await read($, view)
    const where = (d: Deck) => [d.file.slice(v.folder.length + 1).split(/[\\/]/).slice(0, -1).join('/').normalize('NFC'), d.theme && `${d.theme} 테마`].filter(Boolean).join(', ')
    const opened = (d: Deck) => v.open.find(o => o.file === d.file)
    const word = v.query.trim().normalize('NFC').toLowerCase()
    // 찾을 때는 슬라이드로 보이지 않는 md 도 나옴. 열린 것을 위에 둠
    const found = v.decks.filter(d => (word ? base(d.file).toLowerCase().includes(word) : d.deck || opened(d)))
      .sort((a, b) => Number(Boolean(opened(b))) - Number(Boolean(opened(a))))

    if (e.props.placement === 'widget') return <Text>슬라이드 {v.open.length}개 열림</Text>

    return (
      <Box flexDirection="column" gap={1}>
        <Box justifyContent="space-between">
          <Text dimColor>{v.open.length}개 열림</Text>
          <Button key="refresh" onPress={() => void refresh($).catch(err => set($, { note: messageOf(err) }))}>새로 고침</Button>
        </Box>
        <Input key="find" placeholder="파일 이름으로 찾기" value={v.query} onInput={query => void set($, { query })} onSubmit={query => void set($, { query })} />
        {found.length === 0 && <Text dimColor>{word ? '이름이 맞는 md 파일이 없습니다.' : '이 폴더에 슬라이드가 없습니다. 다른 md 파일은 이름으로 찾을 수 있습니다.'}</Text>}
        {found.slice(0, SHOWN).map(d => {
          const live = opened(d), busy = v.busy[d.file]
          return (
            <Box key={d.file} flexDirection="column">
              <Text weight="semibold" wrap="truncate-middle">{base(d.file)}</Text>
              {where(d) !== '' && <Text dimColor size="footnote" wrap="truncate-middle">{where(d)}</Text>}
              {live && <Text color="success" size="footnote">{live.ready ? live.url : '여는 중'}</Text>}
              {busy !== undefined ? <Box><Button key={`open:${d.file}`} dimColor onPress={() => {}}>{`${busy}…`}</Button></Box> : (
                <Box gap={1}>
                  <Button key={`open:${d.file}`} onPress={() => void open($, d.file)}>{live ? '보기' : '열기'}</Button>
                  {live && <Button key={`stop:${d.file}`} onPress={() => void stop($, d.file)}>중지</Button>}
                  {/* 키가 바뀌어야 고른 형식이 지워지고 '내보내기'로 돌아옴 */}
                  <Select key={`export:${v.jobs}:${d.file}`} value="" options={[{ value: '', label: '내보내기' }, ...FORMATS.map(f => ({ value: f, label: f.toUpperCase() }))]}
                    onSelect={f => { if (f) void exportTo($, d.file, f) }} />
                </Box>
              )}
            </Box>
          )
        })}
        {found.length > SHOWN && <Text dimColor>{found.length - SHOWN}개가 더 있습니다. 이름으로 찾으세요.</Text>}
        {v.partial && <Text dimColor>폴더가 커서 일부만 찾았습니다.</Text>}
        {v.confirm && (
          <Box flexDirection="column">
            <Text>{base(v.confirm.file)} 옆에 Slidev로 만들지 않은 {v.confirm.format.toUpperCase()} 결과가 이미 있습니다. 덮어쓸까요?</Text>
            <Box gap={1}>
              <Button key="overwrite" onPress={() => v.confirm && void exportTo($, v.confirm.file, v.confirm.format, true)}>덮어쓰기</Button>
              <Button key="keep" onPress={() => void set($, { confirm: null })}>취소</Button>
            </Box>
          </Box>
        )}
        {v.note !== '' && <Text>{v.note}</Text>}
        <Box gap={1}>
          <Button key="help" onPress={() => void help($)}>도움말</Button>
          <Button key="feedback" onPress={() => void feedback($)}>불편한 점 보내기</Button>
        </Box>
        {v.plugin.version !== '' && <Text dimColor size="footnote">{[`버전 ${v.plugin.version}`, v.plugin.update].filter(Boolean).join(' · ')}</Text>}
      </Box>
    )
  })
}

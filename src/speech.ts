type RecEvent = { results: { [i: number]: { [j: number]: { transcript: string } } } }
type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start: () => void
  stop: () => void
  abort: () => void
  onresult: (e: RecEvent) => void
  onend: () => void
  onerror: (e: { error: string }) => void
}
type RecWindow = Window & {
  SpeechRecognition?: new () => Recognition
  webkitSpeechRecognition?: new () => Recognition
}

export function listen(
  receive: (text: string) => void,
  end: () => void,
  error: (reason: string) => void,
) {
  const w = window as RecWindow
  const Rec = w.SpeechRecognition || w.webkitSpeechRecognition
  if (!Rec) {
    error('当前浏览器不支持语音识别，可直接键入指令。')
    end()
    return
  }
  const rec = new Rec()
  rec.lang = 'zh-CN'
  rec.continuous = false
  rec.interimResults = false
  rec.onresult = (e) => receive(e.results[0][0].transcript)
  rec.onend = end
  rec.onerror = (e) => {
    if (e.error !== 'aborted')
      error(
        e.error === 'not-allowed' ? '麦克风未授权，请使用文字。' : '未收到有效语音，可切换文字输入。',
      )
    end()
  }
  try {
    rec.start()
    return rec
  } catch {
    error('麦克风暂不可用，请使用文字。')
    end()
  }
}
export function silence() {
  window.speechSynthesis?.cancel()
}
export function speak(text: string, muted: boolean, profile = 0) {
  if (muted || !window.speechSynthesis) return
  silence()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'zh-CN'
  const voices = speechSynthesis.getVoices().filter((v) => /^zh/i.test(v.lang))
  if (voices.length) utterance.voice = voices[profile % voices.length]
  utterance.rate = [1.06, 1.13, 0.94, 1.02, 1.08, 1.16][profile] || 1
  utterance.pitch = [0.93, 1.13, 0.77, 1, 1.06, 1.19][profile] || 1
  speechSynthesis.speak(utterance)
}

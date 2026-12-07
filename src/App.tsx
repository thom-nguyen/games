import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  Input,
  Separator,
  Spinner,
  Stack,
  Text,
  Textarea,
} from '@chakra-ui/react'
import {
  createHostedGame,
  createOwnerToken,
  finishRun,
  getGameShareUrl,
  getHostedGame,
  getPresenterData,
  hashOwnerToken,
  importScoreFiles,
  makeScoreReceipt,
  readOwnerToken,
  resetPresenterData,
  storeOwnerToken,
  startRun,
} from './backend'
import {
  exportGameHtml,
  findAnswer,
  starterGame,
  validateGame,
  type Answer,
  type Category,
  type GuessRecord,
  type KrillaurenGame,
  type PresenterRun,
  type Question,
} from './model'

type Route =
  | { kind: 'home' }
  | { kind: 'builder' }
  | { kind: 'play'; code: string }
  | { kind: 'presenter'; code: string }

type Feedback = { correct: boolean; answer: string | null; points: number }

function routeFromPath(path: string): Route {
  if (path === '/create') return { kind: 'builder' }
  const match = path.match(/^\/(?:krillauren|krillion)\/([a-f0-9]+)(\/presenter)?\/?$/i)
  if (match) return match[2] ? { kind: 'presenter', code: match[1] } : { kind: 'play', code: match[1] }
  return { kind: 'home' }
}

function download(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function safeSlug(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'krillauren'
}

function App() {
  const [route, setRoute] = useState<Route>(() => routeFromPath(window.location.pathname))
  const [game, setGame] = useState<KrillaurenGame>(starterGame)
  const [hostedGame, setHostedGame] = useState<KrillaurenGame | null>(null)
  const [loading, setLoading] = useState(false)
  const [pageError, setPageError] = useState('')

  const navigate = useCallback((path: string) => {
    window.history.pushState({}, '', path)
    setRoute(routeFromPath(new URL(path, window.location.origin).pathname))
    setPageError('')
  }, [])

  useEffect(() => {
    const onPopState = () => {
      setRoute(routeFromPath(window.location.pathname))
      setPageError('')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    if (route.kind !== 'play' && route.kind !== 'presenter') {
      setHostedGame(null)
      return
    }
    let active = true
    setLoading(true)
    setPageError('')
    const load = async () => {
      try {
        const result = await getHostedGame(route.code)
        if (!result || !active) throw new Error('This game link has expired or does not exist.')
        validateGame(result.game)
        setHostedGame(result.game)
        if (route.kind === 'presenter') {
          const presenter = await getPresenterData(route.code)
          if (active) setPresenterData(presenter.runs)
        }
      } catch (error) {
        if (active) setPageError(error instanceof Error ? error.message : 'Could not load this game.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [route])

  const [presenterData, setPresenterData] = useState<PresenterRun[]>([])

  const startHostedGame = async () => {
    try {
      validateGame(game)
      setLoading(true)
      const ownerToken = createOwnerToken()
      const { code, url } = await createHostedGame(game, await hashOwnerToken(ownerToken))
      storeOwnerToken(code, ownerToken)
      navigate(url)
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'Could not host this game.')
    } finally {
      setLoading(false)
    }
  }

  const refreshPresenter = async (code: string) => {
    setLoading(true)
    try {
      const result = await getPresenterData(code)
      setPresenterData(result.runs)
      setPageError('')
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'Could not refresh presenter data.')
    } finally {
      setLoading(false)
    }
  }

  const resetPresenter = async (code: string) => {
    const ownerToken = readOwnerToken(code)
    if (!ownerToken) return setPageError('Presenter access is only available in the browser that created this game.')
    if (!window.confirm('Reset this presenter board? All scores and guesses will be permanently deleted.')) return
    setLoading(true)
    try {
      await resetPresenterData(code, await hashOwnerToken(ownerToken))
      setPresenterData([])
      setPageError('')
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'Could not reset presenter data.')
    } finally {
      setLoading(false)
    }
  }

  const importPresenterScores = async (code: string, files: File[]) => {
    const imported = await importScoreFiles(code, files)
    const result = await getPresenterData(code)
    setPresenterData(result.runs)
    return imported
  }

  return (
    <Box minH="100vh" className="site-shell">
      <Flex as="header" className="topbar" align="center" justify="space-between">
        <button className="wordmark" onClick={() => navigate('/')}>GAMES<span> / LOUDSTREETS</span></button>
        <Flex gap={{ base: 2, sm: 4 }} align="center">
          <Text className="topbar-note" hideBelow="sm">PLAY SOMETHING GOOD</Text>
          <Button size="sm" variant="outline" onClick={() => { setGame(starterGame); navigate('/create') }}>Make a game <span aria-hidden>↗</span></Button>
        </Flex>
      </Flex>

      <Box as="main" className="page-content">
        {pageError && (
          <Box role="alert" className="notice error-notice">
            <Text>{pageError}</Text>
            <Button size="xs" variant="ghost" onClick={() => setPageError('')}>Dismiss</Button>
          </Box>
        )}
        {loading && route.kind !== 'builder' && route.kind !== 'home' && (
          <Flex className="loading-state" align="center" justify="center" gap="3">
            <Spinner size="sm" color="green.300" />
            <Text>Loading your game…</Text>
          </Flex>
        )}
        {route.kind === 'home' && <HomePage onCreate={() => { setGame(starterGame); navigate('/create') }} />}
        {route.kind === 'builder' && (
          <Builder
            game={game}
            onChange={setGame}
            onBack={() => navigate('/')}
            onHost={startHostedGame}
            busy={loading}
          />
        )}
        {route.kind === 'play' && !loading && hostedGame && (
          <GamePlayer key={route.code} game={hostedGame} code={route.code} onPresenter={() => navigate(getGameShareUrl(route.code, true))} />
        )}
        {route.kind === 'presenter' && !loading && hostedGame && (
          <Presenter
            game={hostedGame}
            code={route.code}
            runs={presenterData}
            onRefresh={() => void refreshPresenter(route.code)}
            onReset={() => void resetPresenter(route.code)}
            onImport={(files) => importPresenterScores(route.code, files)}
            onBack={() => navigate(`/krillauren/${route.code}`)}
            busy={loading}
          />
        )}
      </Box>

      <Flex as="footer" className="footer" align="center" justify="space-between">
        <Text>LOUDSTREETS GAMES</Text>
        <Text>LOCAL BROWSER STORAGE · SCORES ARE NOT SYNCED</Text>
      </Flex>
    </Box>
  )
}

function HomePage({ onCreate }: { onCreate: () => void }) {
  return (
    <Stack className="home-page" gap="10">
      <Box className="hero-block">
        <Badge className="eyebrow" variant="outline">THE ARCADE IS OPEN</Badge>
        <Heading className="hero-title">A little games<br /><span>go a long way.</span></Heading>
        <Text className="hero-copy">Small, shareable games for the people around you. Make one, send a link, see how everyone did.</Text>
        <Button size="lg" className="primary-button" onClick={onCreate}>Make your first game <span aria-hidden>↗</span></Button>
        <Text className="hero-index">001 / FIRST UP: KRILLAUREN</Text>
      </Box>

      <Box>
        <Flex className="section-heading" align="end" justify="space-between">
          <Box><Text className="eyebrow">PICK A GAME</Text><Heading size="lg">Available now</Heading></Box>
          <Text className="muted">01 GAME IN THE ARCADE</Text>
        </Flex>
        <button className="game-card" onClick={onCreate}>
          <div className="game-card-art" aria-hidden><span>k</span><i>✳</i><b>+</b></div>
          <div className="game-card-copy">
            <div className="card-kicker">MAKE IT YOURS · QUIZ</div>
            <div className="game-card-title">Krillauren</div>
            <p>Write questions, set the stakes, and see who knows the deep cuts.</p>
            <span className="card-action">BUILD A KRILLAUREN <span aria-hidden>↗</span></span>
          </div>
          <span className="card-number">01</span>
        </button>
      </Box>
      <Box className="hosting-note">
        <Text className="eyebrow">GOOD TO KNOW</Text>
        <Text>Shareable game links carry the game itself. Each browser keeps its own scores; export and import score files to bring them together.</Text>
      </Box>
    </Stack>
  )
}

function Builder({
  game,
  onChange,
  onBack,
  onHost,
  busy,
}: {
  game: KrillaurenGame
  onChange: (game: KrillaurenGame) => void
  onBack: () => void
  onHost: () => void
  busy: boolean
}) {
  const [message, setMessage] = useState('')
  const updateQuestion = (index: number, patch: Partial<Question>) => {
    const questions = game.questions.map((question, current) => current === index ? { ...question, ...patch } : question)
    onChange({ ...game, questions })
  }
  const updateAnswer = (questionIndex: number, answerIndex: number, patch: Partial<Answer>) => {
    const questions = game.questions.map((question, currentQuestion) => currentQuestion !== questionIndex ? question : {
      ...question,
      answers: question.answers.map((answer, currentAnswer) => currentAnswer === answerIndex ? { ...answer, ...patch } : answer),
    })
    onChange({ ...game, questions })
  }
  const updateCategory = (index: number, patch: Partial<Category>) => {
    onChange({ ...game, categories: game.categories.map((category, current) => current === index ? { ...category, ...patch } : category) })
  }
  const exportJson = () => {
    try {
      validateGame(game)
      download(JSON.stringify(game, null, 2), `${safeSlug(game.title)}.json`, 'application/json')
      setMessage('Game pack downloaded.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not export this game.')
    }
  }
  const exportHtml = () => {
    try {
      validateGame(game)
      download(exportGameHtml(game), `${safeSlug(game.title)}.html`, 'text/html')
      setMessage('Portable HTML game downloaded.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not export this game.')
    }
  }
  const importJson = async (file?: File) => {
    if (!file) return
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Choose a game pack smaller than 5 MB.')
      const parsed = JSON.parse(await file.text()) as KrillaurenGame
      validateGame(parsed)
      onChange(parsed)
      setMessage(`Imported “${parsed.title}”.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'This JSON file is not a valid Krillauren game.')
    }
  }
  const addQuestion = () => onChange({
    ...game,
    questions: [...game.questions, { prompt: '', answers: [{ text: '', aliases: [], categoryId: game.categories[0]?.id ?? '' }] }],
  })

  return (
    <Stack className="builder-page" gap="7">
      <Flex className="builder-head" align="center" justify="space-between" gap="4">
        <Box><button className="back-link" onClick={onBack}>← ARCADE</button><Heading className="builder-title">The Krillauren<br />workshop</Heading></Box>
        <Badge className="step-badge" variant="outline">CREATE / 01</Badge>
      </Flex>
      <Box className="builder-intro">
        <Text>Build a fast-answer quiz. Your answers decide the score: assign each one a tier, then share your game or download a copy.</Text>
      </Box>

      {message && <Box role="status" className="notice"><Text>{message}</Text><Button size="xs" variant="ghost" onClick={() => setMessage('')}>Dismiss</Button></Box>}

      <section className="editor-section">
        <SectionTitle number="01" title="Set the scene" hint="Give your game a name and a little context." />
        <div className="editor-grid">
          <label className="field-label">Game title
            <Input value={game.title} maxLength={120} onChange={(event) => onChange({ ...game, title: event.target.value })} />
          </label>
          <label className="field-label">Description
            <Textarea value={game.description} maxLength={300} rows={3} resize="vertical" onChange={(event) => onChange({ ...game, description: event.target.value })} />
          </label>
          <label className="field-label short-field">Seconds per question
            <Input type="number" min={5} max={180} value={game.seconds} onChange={(event) => onChange({ ...game, seconds: Math.max(5, Number(event.target.value) || 5) })} />
          </label>
        </div>
      </section>

      <section className="editor-section">
        <SectionTitle number="02" title="Scoring tiers" hint="Give rarer answers bigger points." />
        <Stack gap="2">
          {game.categories.map((category, index) => (
            <Flex key={category.id} className="tier-row" gap="3" align="center">
              <span className="tier-ordinal">{String(index + 1).padStart(2, '0')}</span>
              <Input aria-label={`Tier ${index + 1} name`} value={category.name} onChange={(event) => updateCategory(index, { name: event.target.value })} />
              <Input aria-label={`Tier ${index + 1} points`} type="number" min={0} value={category.points} onChange={(event) => updateCategory(index, { points: Math.max(0, Number(event.target.value) || 0) })} className="points-input" />
              <Button aria-label={`Remove ${category.name}`} size="sm" variant="ghost" onClick={() => {
                if (game.categories.length <= 1) return setMessage('Keep at least one scoring tier.')
                const nextCategories = game.categories.filter((_, current) => current !== index)
                const fallback = nextCategories[0].id
                onChange({
                  ...game,
                  categories: nextCategories,
                  questions: game.questions.map((question) => ({
                    ...question,
                    answers: question.answers.map((answer) => answer.categoryId === category.id ? { ...answer, categoryId: fallback } : answer),
                  })),
                })
              }}>×</Button>
            </Flex>
          ))}
          <Button className="secondary-button add-row" variant="outline" onClick={() => {
            const id = crypto.randomUUID()
            onChange({ ...game, categories: [...game.categories, { id, name: 'New tier', points: 20 }] })
          }}>+ Add a tier</Button>
        </Stack>
      </section>

      <section className="editor-section">
        <Flex className="section-title-row" align="end" justify="space-between" gap="3">
          <SectionTitle number="03" title="Write the questions" hint="Every accepted answer can have its own score." />
          <Button className="secondary-button" variant="outline" onClick={addQuestion}>+ Add question</Button>
        </Flex>
        <Stack gap="5">
          {game.questions.map((question, questionIndex) => (
            <Box key={questionIndex} className="question-card">
              <Flex align="center" justify="space-between" mb="3">
                <Text className="eyebrow">QUESTION {String(questionIndex + 1).padStart(2, '0')}</Text>
                <Button aria-label={`Remove question ${questionIndex + 1}`} size="xs" variant="ghost" onClick={() => {
                  if (game.questions.length <= 1) return setMessage('Keep at least one question.')
                  onChange({ ...game, questions: game.questions.filter((_, current) => current !== questionIndex) })
                }}>Remove</Button>
              </Flex>
              <Textarea aria-label={`Question ${questionIndex + 1} prompt`} value={question.prompt} maxLength={300} rows={2} resize="vertical" placeholder="Ask something interesting…" onChange={(event) => updateQuestion(questionIndex, { prompt: event.target.value })} />
              <div className="answer-list">
                {question.answers.map((answer, answerIndex) => (
                  <div key={answerIndex} className="answer-edit-row">
                    <Input aria-label={`Question ${questionIndex + 1} answer ${answerIndex + 1}`} value={answer.text} maxLength={150} placeholder="Accepted answer" onChange={(event) => updateAnswer(questionIndex, answerIndex, { text: event.target.value })} />
                    <Input aria-label="Alternative spellings" value={answer.aliases.join(', ')} placeholder="Aliases (optional)" onChange={(event) => updateAnswer(questionIndex, answerIndex, { aliases: event.target.value.split(',').map((alias) => alias.trim()).filter(Boolean) })} />
                    <select aria-label="Answer point tier" value={answer.categoryId} onChange={(event) => updateAnswer(questionIndex, answerIndex, { categoryId: event.target.value })}>
                      {game.categories.map((category) => <option key={category.id} value={category.id}>{category.name} · {category.points} pts</option>)}
                    </select>
                    <Button aria-label="Remove answer" size="sm" variant="ghost" onClick={() => {
                      if (question.answers.length <= 1) return setMessage('Keep at least one accepted answer per question.')
                      updateQuestion(questionIndex, { answers: question.answers.filter((_, current) => current !== answerIndex) })
                    }}>×</Button>
                  </div>
                ))}
                <Button size="sm" variant="ghost" className="add-answer" onClick={() => updateQuestion(questionIndex, {
                  answers: [...question.answers, { text: '', aliases: [], categoryId: game.categories[0]?.id ?? '' }],
                })}>+ Add an answer</Button>
              </div>
            </Box>
          ))}
        </Stack>
      </section>

      <Box className="publish-panel">
        <Box><Text className="eyebrow">READY WHEN YOU ARE</Text><Heading size="md">Put it out into the world.</Heading><Text className="publish-copy">Create a 30-day share link. Game data travels in the link; scores stay in each browser until imported.</Text></Box>
        <Stack gap="2" className="publish-actions">
          <Button className="primary-button" onClick={() => { setMessage(''); void onHost() }} disabled={busy} loading={busy}>Create share link <span aria-hidden>↗</span></Button>
          <Text className="microcopy">The full game is encoded into the URL. No account or game server is used.</Text>
          <Separator borderColor="whiteAlpha.300" />
          <Flex gap="2" wrap="wrap">
            <Button size="sm" variant="outline" onClick={exportHtml}>Export standalone HTML</Button>
            <Button size="sm" variant="outline" onClick={exportJson}>Download JSON</Button>
            <label className="import-button">Import JSON<input type="file" accept="application/json,.json" onChange={(event) => { void importJson(event.target.files?.[0]); event.target.value = '' }} /></label>
          </Flex>
        </Stack>
      </Box>
    </Stack>
  )
}

function SectionTitle({ number, title, hint }: { number: string; title: string; hint: string }) {
  return (
    <div className="section-title">
      <Text className="section-number">{number}</Text>
      <div><Heading size="md">{title}</Heading><Text className="muted">{hint}</Text></div>
    </div>
  )
}

function GamePlayer({ game, code, onPresenter }: { game: KrillaurenGame; code: string; onPresenter: () => void }) {
  const [username, setUsername] = useState('')
  const [started, setStarted] = useState(false)
  const [questionIndex, setQuestionIndex] = useState(0)
  const [guess, setGuess] = useState('')
  const [score, setScore] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(game.seconds)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [records, setRecords] = useState<GuessRecord[]>([])
  const [complete, setComplete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [starting, setStarting] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveAttempt, setSaveAttempt] = useState(0)
  const [saveError, setSaveError] = useState('')
  const [startError, setStartError] = useState('')
  const [runId, setRunId] = useState('')
  const [runToken, setRunToken] = useState('')
  const [startedAt, setStartedAt] = useState('')
  const [completedAt, setCompletedAt] = useState('')
  const [linkMessage, setLinkMessage] = useState('')
  const question = game.questions[questionIndex]
  const answerQuestion = useCallback((value: string) => {
    if (feedback || complete) return
    const answer = findAnswer(question, value)
    const points = answer ? game.categories.find((category) => category.id === answer.categoryId)?.points ?? 0 : 0
    const record = { question: question.prompt, guess: value || '(no answer)', answer: answer?.text ?? null, points }
    setRecords((previous) => [...previous, record])
    setScore((previous) => previous + points)
    setFeedback({ correct: Boolean(answer), answer: answer?.text ?? null, points })
  }, [complete, feedback, game.categories, question])

  useEffect(() => {
    if (!started || feedback || complete || secondsLeft <= 0) return
    const timer = window.setTimeout(() => {
      if (secondsLeft === 1) answerQuestion('')
      else setSecondsLeft((remaining) => remaining - 1)
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [answerQuestion, complete, feedback, secondsLeft, started])

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => {
      if (questionIndex + 1 === game.questions.length) {
        setComplete(true)
      } else {
        setQuestionIndex((index) => index + 1)
        setGuess('')
        setSecondsLeft(game.seconds)
        setFeedback(null)
      }
    }, 1300)
    return () => window.clearTimeout(timer)
  }, [feedback, game.questions.length, game.seconds, questionIndex])

  useEffect(() => {
    if (!complete || saved || saving) return
    let active = true
    if (!runId || !runToken) return
    setCompletedAt(new Date().toISOString())
    setSaving(true)
    void finishRun(code, runId, runToken, score, records)
      .then((result) => {
        if (active) {
          setCompletedAt(result.completedAt)
          setSaved(true)
        }
      })
      .catch((error: unknown) => { if (active) setSaveError(error instanceof Error ? error.message : 'Could not save this score.') })
      .finally(() => { if (active) setSaving(false) })
    return () => { active = false }
  }, [code, complete, records, runId, runToken, saveAttempt, saved, score, username])

  const copyGameLink = async () => {
    try {
      await navigator.clipboard.writeText(getGameShareUrl(code))
      setLinkMessage('Full game link copied.')
    } catch {
      setLinkMessage('Clipboard access is unavailable. Copy the full URL from your browser address bar.')
    }
  }

  const begin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!username.trim() || starting) return
    setStarting(true)
    setStartError('')
    const token = createOwnerToken()
    try {
      const tokenHash = await hashOwnerToken(token)
      const result = await startRun(code, username.trim(), tokenHash)
      setUsername(username.trim())
      setRunId(result.runId)
      setStartedAt(result.startedAt)
      setRunToken(tokenHash)
      setStarted(true)
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Could not start this round.')
    } finally {
      setStarting(false)
    }
  }

  if (!started) {
    return (
      <Box className="play-shell">
        <Badge className="eyebrow" variant="outline">A GAME BY YOUR FRIENDS</Badge>
        <Heading className="play-title">{game.title}</Heading>
        <Text className="play-description">{game.description}</Text>
        <Text className="play-meta">{game.questions.length} QUESTIONS <span>·</span> {game.seconds} SECONDS EACH</Text>
        <form className="start-form" onSubmit={begin}>
          <label className="field-label">What should we call you?
            <Input autoComplete="nickname" maxLength={40} required value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Your name" />
          </label>
          <Button type="submit" className="primary-button" disabled={starting} loading={starting}>Start playing <span aria-hidden>↗</span></Button>
        </form>
        {startError && <Text className="error-text">{startError}</Text>}
        <Flex align="center" gap="3" mt="5" wrap="wrap">
          <Button size="sm" variant="outline" onClick={() => void copyGameLink()}>Copy game link</Button>
          <Text className="microcopy">The full share link includes the game data.</Text>
          {linkMessage && <Text role="status" className="microcopy">{linkMessage}</Text>}
        </Flex>
      </Box>
    )
  }

  if (complete) {
    return (
      <Box className="play-shell">
        <Badge className="eyebrow" variant="outline">DIVE COMPLETE · {username.toLocaleUpperCase()}</Badge>
        <Heading className="score-total">{score}<span> pts</span></Heading>
        <Text className="play-description">Nice run. Here’s how you did:</Text>
        <Stack className="result-list" gap="2">
          {records.map((record, index) => (
            <Flex key={index} className="result-row" justify="space-between" gap="4">
              <Box><Text>{record.question}</Text><Text className="muted">You said “{record.guess}”{record.answer ? ` · ${record.answer}` : ''}</Text></Box>
              <Badge colorPalette={record.points ? 'green' : 'gray'}>{record.points} pts</Badge>
            </Flex>
          ))}
        </Stack>
        <Box className="score-save-state" role="status">
          {saving && <Text>Saving your score…</Text>}
          {saved && <Text>Your score is saved to this browser’s presenter board.</Text>}
          {saveError && <Text className="error-text">{saveError}</Text>}
          {saveError && <Button size="sm" variant="outline" onClick={() => { setSaveError(''); setSaveAttempt((attempt) => attempt + 1) }}>Retry saving score</Button>}
        </Box>
        <Flex gap="2" wrap="wrap">
          <Button className="secondary-button" variant="outline" onClick={onPresenter}>Presenter board</Button>
          <Button size="sm" variant="outline" onClick={() => {
            const receipt = makeScoreReceipt(code, {
              id: runId,
              username,
              score,
              guesses: records,
              startedAt,
              completedAt: completedAt || new Date().toISOString(),
            })
            download(JSON.stringify(receipt, null, 2), `${safeSlug(game.title)}-${safeSlug(username)}-score.json`, 'application/json')
          }}>Export score file</Button>
          <Button size="sm" variant="outline" onClick={() => void copyGameLink()}>Copy game link</Button>
        </Flex>
        {linkMessage && <Text role="status" className="microcopy">{linkMessage}</Text>}
      </Box>
    )
  }

  return (
    <Box className="play-shell">
      <Flex className="play-progress" justify="space-between" align="center">
        <Text className="eyebrow">QUESTION {String(questionIndex + 1).padStart(2, '0')} / {String(game.questions.length).padStart(2, '0')}</Text>
        <Badge variant="outline">{score} PTS</Badge>
      </Flex>
      <div className="progress-track"><div style={{ width: `${((questionIndex + 1) / game.questions.length) * 100}%` }} /></div>
      <Heading className="question-prompt">{question.prompt}</Heading>
      <Flex className="timer-row" align="center" gap="3"><div className={`timer-bar ${secondsLeft <= 5 ? 'timer-low' : ''}`}><span style={{ width: `${(secondsLeft / game.seconds) * 100}%` }} /></div><Text>{secondsLeft}s</Text></Flex>
      {!feedback ? (
        <form className="guess-form" onSubmit={(event) => { event.preventDefault(); answerQuestion(guess.trim()) }}>
          <Input autoFocus maxLength={120} value={guess} onChange={(event) => setGuess(event.target.value)} placeholder="Type your best guess…" />
          <Button className="primary-button" type="submit" disabled={!guess.trim()}>Lock it in</Button>
        </form>
      ) : (
        <Box className={`feedback-card ${feedback.correct ? 'correct' : 'incorrect'}`} role="status">
          <Text className="feedback-title">{feedback.correct ? `YES — ${feedback.points} POINTS` : 'NOT THIS TIME'}</Text>
          <Text>{feedback.correct ? feedback.answer : 'Keep moving. The next one is yours.'}</Text>
        </Box>
      )}
      <Text className="muted play-player-name">PLAYING AS {username.toLocaleUpperCase()}</Text>
    </Box>
  )
}

function Presenter({
  game,
  code,
  runs,
  onRefresh,
  onReset,
  onImport,
  onBack,
  busy,
}: {
  game: KrillaurenGame
  code: string
  runs: PresenterRun[]
  onRefresh: () => void
  onReset: () => void
  onImport: (files: File[]) => Promise<number>
  onBack: () => void
  busy: boolean
}) {
  const rankedRuns = useMemo(() => [...runs].sort((a, b) => b.score - a.score || a.startedAt.localeCompare(b.startedAt)), [runs])
  const canReset = Boolean(readOwnerToken(code))
  const completedRuns = rankedRuns.filter((run) => run.completedAt)
  const [expandedRun, setExpandedRun] = useState<string | null>(null)
  const [copyMessage, setCopyMessage] = useState('')
  const [importMessage, setImportMessage] = useState('')
  const copyPresenterLink = async () => {
    try {
      await navigator.clipboard.writeText(getGameShareUrl(code, true))
      setCopyMessage('Presenter link copied.')
    } catch {
      setCopyMessage('Clipboard access is unavailable. Copy the full URL from your browser address bar.')
    }
  }
  const importFiles = async (files: File[]) => {
    try {
      const count = await onImport(files)
      setImportMessage(count ? `Imported ${count} score file${count === 1 ? '' : 's'}.` : 'No new score files to import.')
    } catch (error) {
      setImportMessage(error instanceof Error ? error.message : 'Could not import these score files.')
    }
  }
  return (
    <Stack className="presenter-page" gap="6">
      <Flex align="center" justify="space-between" gap="3">
        <Box><button className="back-link" onClick={onBack}>← BACK TO GAME</button><Text className="eyebrow">LIVE SCOREBOARD</Text><Heading className="presenter-title">{game.title}</Heading></Box>
        <Badge className="step-badge" variant="outline">PRESENTER</Badge>
      </Flex>
      <Flex className="presenter-actions" gap="2" wrap="wrap">
        <Button variant="outline" size="sm" onClick={onRefresh} disabled={busy}>Refresh board</Button>
        <Button variant="outline" size="sm" onClick={() => void copyPresenterLink()}>Copy presenter link</Button>
        <label className="import-button">Import score files<input type="file" accept="application/json,.json" multiple onChange={(event) => { void importFiles(Array.from(event.target.files ?? [])); event.target.value = '' }} /></label>
        <Button colorPalette="red" variant="outline" size="sm" onClick={onReset} disabled={busy || !canReset}>Reset all scores</Button>
      </Flex>
      {copyMessage && <Text role="status" className="muted">{copyMessage}</Text>}
      {importMessage && <Text role="status" className="muted">{importMessage}</Text>}
      <div className="stat-grid">
        <div className="stat-card"><Text className="eyebrow">TIMES PLAYED</Text><Heading>{runs.length}</Heading><Text className="muted">rounds started</Text></div>
        <div className="stat-card"><Text className="eyebrow">TOP SCORE</Text><Heading>{completedRuns[0]?.score ?? 0}</Heading><Text className="muted">{completedRuns[0]?.username ?? 'waiting on first finish'}</Text></div>
        <div className="stat-card"><Text className="eyebrow">UNIQUE PLAYERS</Text><Heading>{new Set(runs.map((run) => run.username.toLocaleLowerCase())).size}</Heading><Text className="muted">by username</Text></div>
      </div>
      <section className="scoreboard">
        <Flex className="scoreboard-heading" justify="space-between" align="end"><Box><Text className="eyebrow">THE BOARD</Text><Heading size="lg">Players & guesses</Heading></Box><Text className="muted">NEWEST SCORES INCLUDED</Text></Flex>
        {rankedRuns.length === 0 ? (
          <Box className="empty-board"><Text>No scores yet. Import score files from other browsers to add their completed runs to this board.</Text></Box>
        ) : (
          <Stack gap="2">
            {rankedRuns.map((run, index) => (
              <Box key={run.id} className="run-card">
                <button className="run-summary" onClick={() => setExpandedRun(expandedRun === run.id ? null : run.id)} aria-expanded={expandedRun === run.id}>
                  <span className="rank-number">{String(index + 1).padStart(2, '0')}</span>
                  <span className="run-player">{run.username}</span>
                  <span className="run-date">{new Date(run.startedAt).toLocaleString()}{run.completedAt ? '' : ' · IN PROGRESS'}</span>
                  <strong className="run-points">{run.completedAt ? run.score : '—'} <small>{run.completedAt ? 'PTS' : 'PLAYING'}</small></strong>
                  <span className="expand-icon">{expandedRun === run.id ? '−' : '+'}</span>
                </button>
                {expandedRun === run.id && (
                  <div className="guess-details">
                    {run.guesses.map((guess, guessIndex) => (
                      <div className="guess-detail" key={guessIndex}>
                        <div><b>{String(guessIndex + 1).padStart(2, '0')}</b><span>{guess.question}</span></div>
                        <div className="guess-response"><span>GUESSED <strong>{guess.guess || '—'}</strong></span><span>{guess.answer ? `ANSWER ${guess.answer}` : 'NO MATCH'}</span><strong>{guess.points} PTS</strong></div>
                      </div>
                    ))}
                    {!run.completedAt && <p className="muted">This round has not been submitted yet.</p>}
                  </div>
                )}
              </Box>
            ))}
          </Stack>
        )}
      </section>
      <Text className="presenter-footnote">Games expire locally 30 days after creation. This board stores scores in this browser only; use score files to transfer runs between browsers. Imported scores are trust-based, not verified by a server. Resetting removes every local and imported run currently on this board.{!canReset && ' Only the game creator in the original browser can reset scores.'}</Text>
    </Stack>
  )
}

export default App

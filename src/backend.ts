import { validateGame, type GuessRecord, type KrillaurenGame, type PresenterRun } from './model'

const gamesStorageKey = 'krillion:games:v1'

type GameEnvelope = {
  game: KrillaurenGame
  createdAt: string
  expiresAt: string
}

type StoredGame = GameEnvelope & {
  ownerTokenHash?: string
}

type StoredRun = PresenterRun & {
  runTokenHash?: string
}

type ScoreReceipt = {
  format: 'krillion-score'
  version: 1
  code: string
  run: PresenterRun
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isGuessList(value: unknown): value is GuessRecord[] {
  return Array.isArray(value) && value.length <= 100 && value.every((guess) => isObject(guess)
    && typeof guess.question === 'string'
    && guess.question.length <= 300
    && typeof guess.guess === 'string'
    && guess.guess.length <= 150
    && (guess.answer === null || typeof guess.answer === 'string')
    && (guess.answer === null || guess.answer.length <= 150)
    && Number.isInteger(guess.points)
    && Number(guess.points) >= 0)
}

function isStoredRun(value: unknown): value is StoredRun {
  return isObject(value)
    && typeof value.id === 'string'
    && typeof value.username === 'string'
    && value.username.length <= 40
    && Number.isInteger(value.score)
    && Number(value.score) >= 0
    && isGuessList(value.guesses)
    && typeof value.startedAt === 'string'
    && Number.isFinite(Date.parse(value.startedAt))
    && (value.completedAt === null || (typeof value.completedAt === 'string' && Number.isFinite(Date.parse(value.completedAt))))
    && (value.runTokenHash === undefined || (typeof value.runTokenHash === 'string' && /^[a-f0-9]{64}$/.test(value.runTokenHash)))
}

function readGames(): Record<string, StoredGame> {
  const stored = localStorage.getItem(gamesStorageKey)
  if (!stored) return {}
  try {
    const value: unknown = JSON.parse(stored)
    if (!isObject(value)) throw new Error()
    const games: Record<string, StoredGame> = {}
    for (const [code, record] of Object.entries(value)) {
      if (!isObject(record) || !isObject(record.game)
        || typeof record.createdAt !== 'string' || typeof record.expiresAt !== 'string'
        || (record.ownerTokenHash !== undefined && typeof record.ownerTokenHash !== 'string')) {
        throw new Error()
      }
      games[code] = {
        game: record.game as unknown as KrillaurenGame,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        ...(typeof record.ownerTokenHash === 'string' ? { ownerTokenHash: record.ownerTokenHash } : {}),
      }
    }
    return games
  } catch {
    throw new Error('Saved games in this browser could not be read. Exported game files are not affected.')
  }
}

function saveGames(games: Record<string, StoredGame>) {
  localStorage.setItem(gamesStorageKey, JSON.stringify(games))
}

function runStorageKey(code: string) {
  return `krillion:runs:${code}`
}

function readRuns(code: string): StoredRun[] {
  const stored = localStorage.getItem(runStorageKey(code))
  if (!stored) return []
  try {
    const value: unknown = JSON.parse(stored)
    if (!Array.isArray(value) || !value.every(isStoredRun)) throw new Error()
    return value
  } catch {
    throw new Error('Saved score data in this browser could not be read.')
  }
}

function saveRuns(code: string, runs: StoredRun[]) {
  localStorage.setItem(runStorageKey(code), JSON.stringify(runs))
}

function envelopeOf(record: GameEnvelope): GameEnvelope {
  return { game: record.game, createdAt: record.createdAt, expiresAt: record.expiresAt }
}

const shortCodeAlphabet = '0123456789abcdefghjkmnpqrstvwxyz'

function shortCodeFromHash(hash: string) {
  const bytes = Uint8Array.from(hash.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16))
  let buffer = 0
  let bits = 0
  let code = ''
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte
    bits += 8
    while (bits >= 5 && code.length < 6) {
      bits -= 5
      code += shortCodeAlphabet[(buffer >>> bits) & 31]
    }
    if (code.length === 6) break
    buffer &= (1 << bits) - 1
  }
  return code
}

async function hashEnvelope(envelope: GameEnvelope) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(envelope)))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function codeMatchesEnvelope(code: string, envelope: GameEnvelope) {
  const hash = await hashEnvelope(envelope)
  if (/^[a-f0-9]{64}$/i.test(code)) return hash === code.toLowerCase()
  return shortCodeFromHash(hash) === code.toLowerCase()
}

function encodeEnvelope(envelope: GameEnvelope) {
  const bytes = new TextEncoder().encode(JSON.stringify(envelope))
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function decodeEnvelope(encoded: string): GameEnvelope {
  try {
    const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0))
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes))
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error()
    const envelope = value as Partial<GameEnvelope>
    if (!envelope.game || typeof envelope.createdAt !== 'string' || typeof envelope.expiresAt !== 'string') throw new Error()
    return envelope as GameEnvelope
  } catch {
    throw new Error('This game link is incomplete or invalid. Ask the creator to copy the full link.')
  }
}

export async function createHostedGame(game: KrillaurenGame, ownerTokenHash: string) {
  validateGame(game)
  const createdAt = new Date()
  const envelope: GameEnvelope = {
    game,
    createdAt: createdAt.toISOString(),
    expiresAt: new Date(createdAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  }
  const code = shortCodeFromHash(await hashEnvelope(envelope))
  const encoded = encodeEnvelope(envelope)
  if (encoded.length > 50_000) {
    throw new Error('This game is too large to fit in a share link. Export it as HTML or JSON instead.')
  }
  const games = readGames()
  if (games[code]) {
    throw new Error('This six-character code is already used in this browser. Create the share link again to get a new code.')
  }
  games[code] = { ...envelope, ownerTokenHash }
  saveGames(games)
  const url = `${window.location.origin}/krillauren/${code}#${encoded}`
  return { code, url, expiresAt: envelope.expiresAt }
}

export function createOwnerToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function hashOwnerToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function getHostedGame(code: string) {
  const games = readGames()
  const shareData = window.location.hash.slice(1)
  if (shareData) {
    const envelope = decodeEnvelope(shareData)
    if (!await codeMatchesEnvelope(code, envelope)) {
      throw new Error('This game link does not match its game code.')
    }
    validateGame(envelope.game)
    if (!Number.isFinite(Date.parse(envelope.expiresAt)) || Date.parse(envelope.expiresAt) <= Date.now()) {
      throw new Error('This game link has expired. Ask the creator to share a new game.')
    }
    const existing = games[code]
    games[code] = { ...envelope, ...(existing?.ownerTokenHash ? { ownerTokenHash: existing.ownerTokenHash } : {}) }
    saveGames(games)
  }
  const record = games[code]
  if (!record) throw new Error('This game is not saved in this browser. Open the full share link, including everything after the #.')
  validateGame(record.game)
  if (!await codeMatchesEnvelope(code, envelopeOf(record))) {
    throw new Error('Saved game data does not match its share code.')
  }
  if (!Number.isFinite(Date.parse(record.expiresAt)) || Date.parse(record.expiresAt) <= Date.now()) {
    delete games[code]
    saveGames(games)
    localStorage.removeItem(runStorageKey(code))
    throw new Error('This game has expired. Games are kept for 30 days.')
  }
  return { game: record.game, expiresAt: record.expiresAt }
}

export function getGameShareUrl(code: string, presenter = false) {
  const record = readGames()[code]
  if (!record) throw new Error('This game is not saved in this browser.')
  if (Date.parse(record.expiresAt) <= Date.now()) throw new Error('This game has expired.')
  const suffix = presenter ? '/presenter' : ''
  return `${window.location.origin}/krillauren/${code}${suffix}#${encodeEnvelope(envelopeOf(record))}`
}

export async function startRun(code: string, username: string, runTokenHash: string) {
  const runs = readRuns(code)
  const runId = crypto.randomUUID()
  const startedAt = new Date().toISOString()
  runs.push({
    id: runId,
    username,
    score: 0,
    guesses: [],
    startedAt,
    completedAt: null,
    runTokenHash,
  })
  saveRuns(code, runs)
  return { runId, startedAt }
}

export async function finishRun(code: string, runId: string, runTokenHash: string, score: number, guesses: GuessRecord[]) {
  const runs = readRuns(code)
  const run = runs.find((candidate) => candidate.id === runId && candidate.runTokenHash === runTokenHash)
  if (!run || run.completedAt) throw new Error('This play could not be saved in this browser.')
  run.score = score
  run.guesses = guesses
  run.completedAt = new Date().toISOString()
  saveRuns(code, runs)
  return { completedAt: run.completedAt }
}

export async function getPresenterData(code: string) {
  const runs = readRuns(code).map((run) => ({
    id: run.id,
    username: run.username,
    score: run.score,
    guesses: run.guesses,
    startedAt: run.startedAt,
    completedAt: run.completedAt,
  }))
  return { totalPlays: runs.length, runs }
}

export async function resetPresenterData(code: string, ownerTokenHash: string) {
  const game = readGames()[code]
  if (!game || !game.ownerTokenHash || game.ownerTokenHash !== ownerTokenHash) {
    throw new Error('Only the game creator in this browser can reset its local scores.')
  }
  const deletedRuns = readRuns(code).length
  localStorage.removeItem(runStorageKey(code))
  return { deletedRuns }
}

export async function importScoreFiles(code: string, files: File[]) {
  const existing = readRuns(code)
  const knownIds = new Set(existing.map((run) => run.id))
  const additions: StoredRun[] = []
  for (const file of files) {
    if (file.size > 100_000) throw new Error(`${file.name} is too large to import.`)
    const text = await file.text()
    let value: unknown
    try {
      value = JSON.parse(text)
    } catch {
      throw new Error(`${file.name} is not valid JSON.`)
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error(`${file.name} is not a Krillauren score file.`)
    }
    const receipt = value as Partial<ScoreReceipt>
    const run = receipt.run
    if (receipt.format !== 'krillion-score' || receipt.version !== 1 || receipt.code !== code
      || !run || typeof run.id !== 'string' || typeof run.username !== 'string' || run.username.length < 1
      || !Number.isInteger(run.score) || run.score < 0 || !isGuessList(run.guesses)
      || typeof run.startedAt !== 'string' || !Number.isFinite(Date.parse(run.startedAt))
      || typeof run.completedAt !== 'string' || !Number.isFinite(Date.parse(run.completedAt))) {
      throw new Error(`${file.name} is not a completed score file for this game.`)
    }
    if (knownIds.has(run.id)) continue
    additions.push({ ...run })
    knownIds.add(run.id)
  }
  saveRuns(code, [...existing, ...additions])
  return additions.length
}

export function makeScoreReceipt(code: string, run: PresenterRun): ScoreReceipt {
  return { format: 'krillion-score', version: 1, code, run }
}

export function storeOwnerToken(code: string, token: string) {
  localStorage.setItem(`krillion-owner:${code}`, token)
}

export function readOwnerToken(code: string) {
  return localStorage.getItem(`krillion-owner:${code}`)
}

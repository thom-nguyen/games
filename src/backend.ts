import type { GuessRecord, KrillionGame, PresenterRun } from './model'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/+$/, '')
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isHostingConfigured = Boolean(supabaseUrl && supabaseKey)

type HostedGameResponse = {
  game: KrillionGame
  expires_at: string
}

type PresenterResponse = {
  total_plays: number
  runs: PresenterRun[]
}

async function rpc<T>(functionName: string, body: Record<string, unknown>): Promise<T> {
  if (!supabaseUrl || !supabaseKey) {
    throw new Error('Game hosting is not configured yet. Add the Supabase URL and public anon key to the deployment settings.')
  }
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${functionName}`, {
    method: 'POST',
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(typeof result?.message === 'string' ? result.message : `Hosting service returned ${response.status}.`)
  }
  return result as T
}

export async function createCode() {
  const entropy = crypto.getRandomValues(new Uint8Array(32))
  const digest = await crypto.subtle.digest('SHA-256', entropy)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function createOwnerToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function hashOwnerToken(token: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function createHostedGame(code: string, game: KrillionGame, ownerTokenHash: string) {
  return rpc<{ expires_at: string }>('create_krillion_game', {
    p_code: code,
    p_game: game,
    p_owner_token_hash: ownerTokenHash,
  })
}

export function getHostedGame(code: string) {
  return rpc<HostedGameResponse | null>('get_krillion_game', { p_code: code })
}

export function startRun(code: string, username: string, runTokenHash: string) {
  return rpc<{ run_id: string }>('start_krillion_run', {
    p_code: code,
    p_username: username,
    p_run_token_hash: runTokenHash,
  })
}

export function finishRun(code: string, runId: string, runTokenHash: string, score: number, guesses: GuessRecord[]) {
  return rpc<{ completed_at: string }>('finish_krillion_run', {
    p_code: code,
    p_run_id: runId,
    p_run_token_hash: runTokenHash,
    p_score: score,
    p_guesses: guesses,
  })
}

export function getPresenterData(code: string) {
  return rpc<PresenterResponse>('get_krillion_presenter', {
    p_code: code,
  })
}

export function resetPresenterData(code: string, ownerTokenHash: string) {
  return rpc<{ deleted_runs: number }>('reset_krillion_scores', {
    p_code: code,
    p_owner_token_hash: ownerTokenHash,
  })
}

export function storeOwnerToken(code: string, token: string) {
  localStorage.setItem(`krillion-owner:${code}`, token)
}

export function readOwnerToken(code: string) {
  return localStorage.getItem(`krillion-owner:${code}`)
}

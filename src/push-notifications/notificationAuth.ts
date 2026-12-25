import { NOTIFICATION_WEBHOOK_CLIENT_SECRET, NOTIFICATION_WEBHOOK_TOKEN_URL } from '../constants'

// Fetch a new token this long before the cached one expires
const EXPIRY_MARGIN_MS = 30_000

let cached: { token: string; expiresAt: number } | undefined

// CREDEBL opens a session for every token it issues and limits how many a user may have, so the token is reused
const getToken = async (): Promise<string> => {
  if (cached && Date.now() < cached.expiresAt) return cached.token

  const response = await fetch(NOTIFICATION_WEBHOOK_TOKEN_URL as string, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientSecret: NOTIFICATION_WEBHOOK_CLIENT_SECRET }),
  })
  if (!response.ok) throw new Error(`Could not get a notification webhook token: ${response.status}`)

  const { data } = (await response.json()) as { data?: { access_token?: string; expires_in?: number } }
  if (!data?.access_token) throw new Error('Notification webhook token response has no access token')

  cached = { token: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 0) * 1000 - EXPIRY_MARGIN_MS }
  return cached.token
}

/**
 * POSTs to the notification webhook, with a bearer token when one is configured
 */
export const postNotification = async (url: string, body: unknown): Promise<Response> => {
  const post = async () => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (NOTIFICATION_WEBHOOK_TOKEN_URL && NOTIFICATION_WEBHOOK_CLIENT_SECRET) {
      headers.Authorization = `Bearer ${await getToken()}`
    }
    return fetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
  }

  const response = await post()
  if (response.status !== 401 || !cached) return response

  // The cached token was revoked before it expired
  cached = undefined
  return post()
}

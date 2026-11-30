import { decrypt, encrypt } from '@/lib/crypto'
import { getRedis } from '@/lib/redis'

export async function storeLegacyInstagramCallback(nonce: string, code: string): Promise<void> {
  await getRedis().set(`instagram-legacy-callback:${nonce}`, encrypt(JSON.stringify(code)), 'EX', 600, 'NX')
}

export async function takeLegacyInstagramCallback(nonce: string): Promise<string | null> {
  const stored = await getRedis().getdel(`instagram-legacy-callback:${nonce}`)
  return stored ? JSON.parse(decrypt(stored)) as string : null
}

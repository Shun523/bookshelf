import type { SupabaseClient } from '@supabase/supabase-js'
import { CLOUD_ENABLED, SUPABASE_ANON_KEY, SUPABASE_URL } from '../config'

let client: SupabaseClient | null = null
let loading: Promise<SupabaseClient | null> | null = null

/** Supabase の設定があるときだけ作る (ないときは null)。ライブラリは必要になってから読む */
export function getSupabase(): Promise<SupabaseClient | null> {
  if (!CLOUD_ENABLED) return Promise.resolve(null)
  if (client) return Promise.resolve(client)
  loading ??= import('@supabase/supabase-js').then(({ createClient }) => {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
    return client
  })
  return loading
}

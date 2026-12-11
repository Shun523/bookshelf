import { create } from 'zustand'
import { getSupabase } from './supabase'
import { startSync, stopSync } from '../sync/engine'
import { createSupabaseRemote } from './supabaseRemote'

interface AuthStore {
  userId: string | null
  email: string | null
  ready: boolean
  set: (p: Partial<AuthStore>) => void
}

export const useAuth = create<AuthStore>((set) => ({ userId: null, email: null, ready: false, set: (p) => set(p) }))

/** ログイン状態を見張り、ログインしたら同期を始める */
export async function initAuth() {
  const sb = await getSupabase()
  if (!sb) {
    useAuth.getState().set({ ready: true })
    return
  }
  const apply = async (userId: string | null, email: string | null) => {
    const prev = useAuth.getState().userId
    useAuth.getState().set({ userId, email, ready: true })
    if (userId && userId !== prev) await startSync(createSupabaseRemote(sb, userId))
    if (!userId && prev) stopSync()
  }
  const { data } = await sb.auth.getSession()
  await apply(data.session?.user.id ?? null, data.session?.user.email ?? null)
  sb.auth.onAuthStateChange((_e, session) => {
    void apply(session?.user.id ?? null, session?.user.email ?? null)
  })
}

export async function signInWithEmail(email: string) {
  const sb = await getSupabase()
  if (!sb) throw new Error('ログインの設定がありません')
  const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } })
  if (error) throw error
}

export async function signInWithGoogle() {
  const sb = await getSupabase()
  if (!sb) throw new Error('ログインの設定がありません')
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } })
  if (error) throw error
}

export async function signOut() {
  const sb = await getSupabase()
  await sb?.auth.signOut()
}

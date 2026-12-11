/** claude.ai の artifact として配っている版か */
export const IS_ARTIFACT: boolean = typeof __ARTIFACT__ !== 'undefined' && __ARTIFACT__

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim()
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim()

/** Supabase の設定があるときだけ、ログイン・同期・共有・検索・他人の感想を出す */
export const CLOUD_ENABLED = !IS_ARTIFACT && !!SUPABASE_URL && !!SUPABASE_ANON_KEY

/** 本の検索は Supabase の中継関数を通す */
export const SEARCH_ENABLED = CLOUD_ENABLED

import type { OtherReview } from '../types'
import { getSupabase } from '../cloud/supabase'
import { CLOUD_ENABLED } from '../config'

/** 他人の公開感想を読む窓口 */
export interface OthersApi {
  count(matchKey: string): Promise<number>
  list(matchKey: string): Promise<OtherReview[]>
  mute(reviewId: string): Promise<void>
  report(reviewId: string, reason: string): Promise<void>
}

export const othersApi: OthersApi | null = CLOUD_ENABLED
  ? {
      async count(matchKey) {
        const sb = await getSupabase()
        if (!sb) return 0
        const { data, error } = await sb.rpc('public_review_count', { p_match_key: matchKey })
        if (error) throw error
        return Number(data ?? 0)
      },
      async list(matchKey) {
        const sb = await getSupabase()
        if (!sb) return []
        const { data, error } = await sb.rpc('public_reviews', { p_match_key: matchKey })
        if (error) throw error
        return ((data as Record<string, unknown>[]) ?? []).map((r) => ({
          reviewId: r.review_id as string,
          displayName: (r.display_name as string) ?? '',
          rating: Number(r.rating ?? 0),
          finishedOn: (r.finished_on as string) ?? null,
          body: (r.body as string) ?? '',
          hasSpoiler: !!r.has_spoiler,
          updatedAt: r.updated_at as string,
          fromSavedShare: !!r.from_saved_share,
        }))
      },
      async mute(reviewId) {
        const sb = await getSupabase()
        const { error } = (await sb?.rpc('mute_review_author', { p_review_id: reviewId })) ?? { error: null }
        if (error) throw error
      },
      async report(reviewId, reason) {
        const sb = await getSupabase()
        const { error } = (await sb?.rpc('report_review', { p_review_id: reviewId, p_reason: reason })) ?? { error: null }
        if (error) throw error
      },
    }
  : null

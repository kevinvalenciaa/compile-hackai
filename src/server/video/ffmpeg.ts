// ============================================================================
// AUDIO MIXING FOR BACKGROUND MUSIC
// ============================================================================

/**
 * Music segment data for export
 */
export interface MusicSegmentForExport {
  id: string
  musicUrl: string
  startMs: number
  endMs: number
  volume: number           // 0-1
  fadeInMs: number
  fadeOutMs: number
  originalAudioDucking: number  // 0-1, how much to reduce original audio
  loop: boolean
}

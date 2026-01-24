'use client'

import { useRef, useEffect, useState, useCallback, useMemo } from 'react'
import { useEditorStore } from '@/shared/stores/editorStore'
import { IS_MOCK_MODE } from '@/config/data'
import { createClient } from '@/database/client'
import { Button } from '@/shared/components/ui/button'
import { Slider } from '@/shared/components/ui/slider'
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Maximize2, Loader2, AlertCircle } from 'lucide-react'

export function Preview() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const {
    clips,
    playheadPosition,
    setPlayheadPosition,
    isPlaying,
    setIsPlaying,
    getClipAtTime,
    getWordAtTime,
    getTotalDuration,
    captionsEnabled,
    captionStyle,
    originalWords,
  } = useEditorStore()

  const [isMuted, setIsMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [clipUrls, setClipUrls] = useState<Map<string, string>>(new Map())
  const [isVideoLoading, setIsVideoLoading] = useState(false)
  const [videoError, setVideoError] = useState<string | null>(null)

  const totalDuration = getTotalDuration()
  const currentWord = getWordAtTime(playheadPosition)

  // Get caption phrase (current word + surrounding context)
  const captionPhrase = useMemo(() => {
    if (!currentWord || originalWords.length === 0) return null

    const currentIndex = originalWords.findIndex(
      w => w.start_ms === currentWord.start_ms && w.end_ms === currentWord.end_ms
    )
    if (currentIndex === -1) return null

    // Get 2 words before and 2 words after for context
    const CONTEXT_WORDS = 2
    const startIdx = Math.max(0, currentIndex - CONTEXT_WORDS)
    const endIdx = Math.min(originalWords.length - 1, currentIndex + CONTEXT_WORDS)

    const phraseWords = originalWords.slice(startIdx, endIdx + 1)
    const currentWordInPhrase = currentIndex - startIdx

    return {
      words: phraseWords.map((w, i) => ({
        text: w.text,
        isCurrent: i === currentWordInPhrase,
      })),
      fullText: phraseWords.map(w => w.text).join(' '),
    }
  }, [currentWord, originalWords])

  // Compute current clip info based on playhead position
  const currentClipInfo = useMemo(() => {
    const clipAtTime = getClipAtTime(playheadPosition)
    if (!clipAtTime) return null

    const url = clipUrls.get(clipAtTime.clip.id)
    if (!url) return null

    // Calculate offset within clip
    let offset = 0
    for (const c of clips) {
      if (c.clip.id === clipAtTime.clip.id) break
      offset += c.clip.duration_ms || 0
    }

    return {
      id: clipAtTime.clip.id,
      url,
      offset,
    }
  }, [playheadPosition, clips, clipUrls, getClipAtTime])

  // Load clip URLs - prioritize local Object URLs for instant playback
  useEffect(() => {
    if (clips.length === 0) return

    // Mock mode - use local file URLs (Object URLs stored in file_path)
    if (IS_MOCK_MODE) {
      const urls = new Map<string, string>()
      for (const clipData of clips) {
        if (clipData.clip.file_path) {
          urls.set(clipData.clip.id, clipData.clip.file_path)
        }
      }
      setClipUrls(urls)
      return
    }

    // Real mode - prioritize localUrl (Object URL) for instant playback
    // Fall back to signed URLs for clips loaded from database
    const loadClipUrls = async () => {
      const supabase = createClient()
      const urls = new Map<string, string>()

      for (const clipData of clips) {
        // Use local Object URL if available (newly uploaded clips)
        if (clipData.localUrl) {
          urls.set(clipData.clip.id, clipData.localUrl)
        } else {
          // Use signed URL for secure access (works even if bucket is private)
          const { data, error } = await supabase.storage
            .from('videos')
            .createSignedUrl(clipData.clip.file_path, 3600) // 1 hour expiry

          if (error) {
            console.error('[Preview] Failed to create signed URL:', error)
            // Fall back to public URL as last resort
            const { data: publicData } = supabase.storage
              .from('videos')
              .getPublicUrl(clipData.clip.file_path)
            if (publicData?.publicUrl) {
              urls.set(clipData.clip.id, publicData.publicUrl)
            }
          } else if (data?.signedUrl) {
            urls.set(clipData.clip.id, data.signedUrl)
          }
        }
      }

      setClipUrls(urls)
    }

    loadClipUrls()
  }, [clips])

  // Sync video time with playhead
  useEffect(() => {
    if (!videoRef.current || !currentClipInfo) return

    const clipTime = (playheadPosition - currentClipInfo.offset) / 1000
    const video = videoRef.current

    if (Math.abs(video.currentTime - clipTime) > 0.1) {
      video.currentTime = Math.max(0, clipTime)
    }
  }, [playheadPosition, currentClipInfo])

  // Handle playback
  useEffect(() => {
    if (!videoRef.current) return

    if (isPlaying) {
      videoRef.current.play().catch(console.error)
    } else {
      videoRef.current.pause()
    }
  }, [isPlaying, currentClipInfo?.url])

  // Update playhead from video time
  const handleTimeUpdate = useCallback(() => {
    if (!videoRef.current || !isPlaying || !currentClipInfo) return

    const videoTime = videoRef.current.currentTime * 1000
    const globalTime = currentClipInfo.offset + videoTime

    // Check if we need to switch to next clip
    if (globalTime >= totalDuration) {
      setIsPlaying(false)
      setPlayheadPosition(0)
      return
    }

    setPlayheadPosition(globalTime)
  }, [isPlaying, currentClipInfo, totalDuration, setIsPlaying, setPlayheadPosition])

  // Handle clip ended
  const handleEnded = useCallback(() => {
    if (!currentClipInfo) return

    // Find next clip
    const currentIndex = clips.findIndex(c => c.clip.id === currentClipInfo.id)
    if (currentIndex < clips.length - 1) {
      // Move to next clip
      let nextOffset = 0
      for (let i = 0; i <= currentIndex; i++) {
        nextOffset += clips[i].clip.duration_ms || 0
      }
      setPlayheadPosition(nextOffset)
    } else {
      // End of all clips
      setIsPlaying(false)
      setPlayheadPosition(0)
    }
  }, [clips, currentClipInfo, setIsPlaying, setPlayheadPosition])

  const formatTime = (ms: number) => {
    const seconds = Math.floor(ms / 1000)
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  const handlePlayPause = () => {
    setIsPlaying(!isPlaying)
  }

  const handleSeek = (value: number[]) => {
    setPlayheadPosition(value[0])
  }

  const handleSkipBack = () => {
    setPlayheadPosition(Math.max(0, playheadPosition - 5000))
  }

  const handleSkipForward = () => {
    setPlayheadPosition(Math.min(totalDuration, playheadPosition + 5000))
  }

  const handleVolumeChange = (value: number[]) => {
    const newVolume = value[0]
    setVolume(newVolume)
    setIsMuted(newVolume === 0)
    if (videoRef.current) {
      videoRef.current.volume = newVolume
    }
  }

  const toggleMute = () => {
    if (videoRef.current) {
      if (isMuted) {
        videoRef.current.volume = volume || 1
        setIsMuted(false)
      } else {
        videoRef.current.volume = 0
        setIsMuted(true)
      }
    }
  }

  const handleFullscreen = () => {
    if (containerRef.current) {
      if (document.fullscreenElement) {
        document.exitFullscreen()
      } else {
        containerRef.current.requestFullscreen()
      }
    }
  }

  const hasClips = clips.length > 0

  return (
    <div className="h-full flex flex-col border-l bg-background" ref={containerRef}>
      {/* Video container */}
      <div className="flex-1 relative flex items-center justify-center bg-sidebar overflow-hidden">
        {hasClips && currentClipInfo?.url ? (
          <>
            <video
              ref={videoRef}
              src={currentClipInfo.url}
              className="max-h-full max-w-full object-contain"
              onTimeUpdate={handleTimeUpdate}
              onEnded={handleEnded}
              onLoadStart={() => {
                setIsVideoLoading(true)
                setVideoError(null)
              }}
              onCanPlay={() => setIsVideoLoading(false)}
              onError={(e) => {
                setIsVideoLoading(false)
                const video = e.currentTarget
                const clipName = getClipAtTime(playheadPosition)?.clip.file_name || 'Unknown'
                const isMovFile = clipName.toLowerCase().endsWith('.mov')
                const errorMessage = video.error?.message || 'Failed to decode media'
                const userMessage = isMovFile 
                  ? `Cannot play "${clipName}" - MOV files uploaded before conversion fix need to be re-uploaded`
                  : errorMessage
                setVideoError(userMessage)
                console.error('[Preview] Video error:', errorMessage, { clipName, isMovFile }, video.error)
              }}
              playsInline
              muted={isMuted}
            />

            {/* Loading indicator */}
            {isVideoLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                <Loader2 className="h-8 w-8 animate-spin text-white" />
              </div>
            )}

            {/* Error message */}
            {videoError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 text-white p-4">
                <AlertCircle className="h-8 w-8 mb-2 text-red-400" />
                <p className="text-sm font-medium">Failed to load video</p>
                <p className="text-xs text-gray-400 mt-1 max-w-[280px] text-center">{videoError}</p>
                {videoError.includes('re-uploaded') && (
                  <p className="text-xs text-blue-400 mt-2 max-w-[280px] text-center">
                    Delete this clip in the Media tab and upload it again
                  </p>
                )}
              </div>
            )}

            {/* Caption overlay with phrase context */}
            {captionsEnabled && captionPhrase && (
              <div
                className="absolute left-0 right-0 flex justify-center pointer-events-none px-4"
                style={{
                  bottom: captionStyle.position === 'bottom' ? '12%' : undefined,
                  top: captionStyle.position === 'top' ? '10%' : undefined,
                }}
              >
                <div
                  className="px-5 py-3 rounded-xl transition-all max-w-[90%]"
                  style={{
                    fontFamily: captionStyle.fontFamily,
                    fontSize: captionStyle.fontSize,
                    fontWeight: captionStyle.fontWeight,
                    backgroundColor: captionStyle.backgroundColor !== 'transparent'
                      ? captionStyle.backgroundColor
                      : 'rgba(0, 0, 0, 0.75)',
                    textShadow: '0 2px 8px rgba(0,0,0,0.9)',
                  }}
                >
                  {captionPhrase.words.map((word, idx) => (
                    <span
                      key={idx}
                      style={{
                        color: word.isCurrent 
                          ? captionStyle.highlightColor || '#3b82f6'
                          : captionStyle.color,
                        fontWeight: word.isCurrent ? 800 : captionStyle.fontWeight,
                        transition: 'color 0.1s, font-weight 0.1s',
                      }}
                    >
                      {word.text}
                      {idx < captionPhrase.words.length - 1 ? ' ' : ''}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="text-muted-foreground text-center p-8">
            <p className="text-lg mb-2">No preview available</p>
            <p className="text-sm opacity-70">Upload clips to preview your video</p>
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="p-4 bg-background/95 backdrop-blur border-t space-y-3">
        {/* Progress bar */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted-foreground tabular-nums w-12">
            {formatTime(playheadPosition)}
          </span>
          <Slider
            value={[playheadPosition]}
            max={totalDuration || 100}
            step={100}
            onValueChange={handleSeek}
            disabled={!hasClips}
            className="flex-1"
          />
          <span className="text-xs text-muted-foreground tabular-nums w-12 text-right">
            {formatTime(totalDuration)}
          </span>
        </div>

        {/* Playback controls */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleSkipBack}
              disabled={!hasClips}
            >
              <SkipBack className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={handlePlayPause}
              disabled={!hasClips}
              className="h-10 w-10"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5 ml-0.5" />
              )}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={handleSkipForward}
              disabled={!hasClips}
            >
              <SkipForward className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={toggleMute}>
              {isMuted ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </Button>
            <Slider
              value={[isMuted ? 0 : volume]}
              max={1}
              step={0.1}
              onValueChange={handleVolumeChange}
              className="w-20"
            />
            <Button variant="ghost" size="icon" onClick={handleFullscreen}>
              <Maximize2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

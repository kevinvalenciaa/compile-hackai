import { create } from 'zustand'
import type {
  StyleProfile,
  StyleAnalysisProgress,
  StyleApplicationOptions,
  ExtendedCaptionStyle,
  ColorGradingProfile,
  TitleOverlayStyle,
  DEFAULT_APPLICATION_OPTIONS,
} from '@/shared/types/style'

type PanelTab = 'library' | 'analyze' | 'preview'

// Clone validation report from the API
export interface CloneValidationReport {
  averageSSIM: number
  perFrameResults: Array<{
    ssim: number
    mse: number
    psnr: number
    colorDeltaE: number
    passed: boolean
  }>
  tuningIterations: number
  converged: boolean
  durationMs: number
}

interface StyleState {
  // Panel state
  isPanelOpen: boolean
  activeTab: PanelTab

  // Profiles
  profiles: StyleProfile[]
  presets: StyleProfile[]
  selectedProfileId: string | null
  hoveredProfileId: string | null
  isLoading: boolean
  error: string | null

  // Analysis state
  isAnalyzing: boolean
  analysisProgress: StyleAnalysisProgress | null
  analysisVideoUrl: string
  analysisFile: File | null

  // Clone mode state
  isCloneMode: boolean
  cloneTargetAccuracy: number
  cloneEnableAutoTuning: boolean
  cloneQuickMode: boolean
  lastCloneValidationReport: CloneValidationReport | null

  // Application state
  isApplying: boolean
  applicationOptions: StyleApplicationOptions

  // Actions
  openPanel: (tab?: PanelTab) => void
  closePanel: () => void
  setActiveTab: (tab: PanelTab) => void
  fetchProfiles: () => Promise<void>
  selectProfile: (id: string | null) => void
  hoverProfile: (id: string | null) => void
  getSelectedProfile: () => StyleProfile | null
  setAnalysisVideoUrl: (url: string) => void
  setAnalysisFile: (file: File | null) => void
  analyzeVideo: (videoUrl: string, name: string) => Promise<StyleProfile | null>
  analyzeVideoFile: (file: File, name: string) => Promise<StyleProfile | null>
  // Clone mode actions
  setCloneMode: (enabled: boolean) => void
  setCloneTargetAccuracy: (accuracy: number) => void
  setCloneEnableAutoTuning: (enabled: boolean) => void
  setCloneQuickMode: (enabled: boolean) => void
  cloneVideoStyle: (videoUrl: string, name: string) => Promise<StyleProfile | null>
  cloneVideoFile: (file: File, name: string) => Promise<StyleProfile | null>
  applyProfile: (profileId: string, projectId: string) => Promise<{
    success: boolean
    appliedStyle?: {
      extendedCaptionStyle?: ExtendedCaptionStyle
      colorGrading?: ColorGradingProfile | null
      titleOverlay?: TitleOverlayStyle | null
      textStyleType?: string
    }
    segmentsCreated?: number
  } | false>
  setApplicationOption: <K extends keyof StyleApplicationOptions>(
    key: K,
    value: StyleApplicationOptions[K]
  ) => void
  deleteProfile: (id: string) => Promise<boolean>
  reset: () => void
}

const defaultApplicationOptions: StyleApplicationOptions = {
  applyCaptions: true,
  applyColorGrading: true,
  applyPacing: false,
  applyTextBehindSubject: true,
  intensity: 1.0,
}

export const useStyleStore = create<StyleState>((set, get) => ({
  // Initial state
  isPanelOpen: false,
  activeTab: 'library',
  profiles: [],
  presets: [],
  selectedProfileId: null,
  hoveredProfileId: null,
  isLoading: false,
  error: null,
  isAnalyzing: false,
  analysisProgress: null,
  analysisVideoUrl: '',
  analysisFile: null,
  // Clone mode initial state
  isCloneMode: true,
  cloneTargetAccuracy: 0.98,
  cloneEnableAutoTuning: true,
  cloneQuickMode: false,
  lastCloneValidationReport: null,
  isApplying: false,
  applicationOptions: defaultApplicationOptions,

  // Actions
  openPanel: (tab = 'library') => {
    set({
      isPanelOpen: true,
      activeTab: tab,
      error: null,
    })

    // Auto-fetch profiles when panel opens
    get().fetchProfiles()
  },

  closePanel: () => {
    set({
      isPanelOpen: false,
      selectedProfileId: null,
      hoveredProfileId: null,
      error: null,
      analysisProgress: null,
      analysisVideoUrl: '',
      analysisFile: null,
      lastCloneValidationReport: null,
    })
  },

  setActiveTab: (tab) => {
    set({ activeTab: tab, error: null })
  },

  fetchProfiles: async () => {
    set({ isLoading: true, error: null })

    try {
      const response = await fetch('/api/style')

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to fetch style profiles')
      }

      const data = await response.json()

      set({
        profiles: data.profiles || [],
        presets: data.presets || [],
        isLoading: false,
      })
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to fetch profiles',
        isLoading: false,
      })
    }
  },

  selectProfile: (id) => {
    set({ selectedProfileId: id })
  },

  hoverProfile: (id) => {
    set({ hoveredProfileId: id })
  },

  getSelectedProfile: () => {
    const { profiles, presets, selectedProfileId } = get()
    if (!selectedProfileId) return null

    // Search in both presets and user profiles
    const allProfiles = [...presets, ...profiles]
    return allProfiles.find((p) => p.id === selectedProfileId) || null
  },

  setAnalysisVideoUrl: (url) => {
    set({ analysisVideoUrl: url, analysisFile: null })
  },

  setAnalysisFile: (file) => {
    set({ analysisFile: file, analysisVideoUrl: '' })
  },

  analyzeVideo: async (videoUrl, name) => {
    set({
      isAnalyzing: true,
      analysisProgress: {
        stage: 'uploading',
        progress: 0,
        message: 'Starting analysis...',
      },
      error: null,
    })

    try {
      const response = await fetch('/api/style/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoUrl, name }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to analyze video')
      }

      const data = await response.json()

      if (data.success && data.profile) {
        set((state) => ({
          isAnalyzing: false,
          analysisProgress: {
            stage: 'complete',
            progress: 100,
            message: 'Style profile created!',
          },
          profiles: [data.profile, ...state.profiles],
          selectedProfileId: data.profile.id,
          activeTab: 'preview',
        }))

        return data.profile
      } else {
        throw new Error(data.error || 'Analysis failed')
      }
    } catch (error) {
      set({
        isAnalyzing: false,
        analysisProgress: {
          stage: 'error',
          progress: 0,
          message: error instanceof Error ? error.message : 'Analysis failed',
        },
        error: error instanceof Error ? error.message : 'Failed to analyze video',
      })
      return null
    }
  },

  analyzeVideoFile: async (file, name) => {
    set({
      isAnalyzing: true,
      analysisProgress: {
        stage: 'uploading',
        progress: 0,
        message: 'Uploading video...',
      },
      error: null,
    })

    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('name', name)

      const response = await fetch('/api/style/analyze/upload', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to analyze video')
      }

      const data = await response.json()

      if (data.success && data.profile) {
        set((state) => ({
          isAnalyzing: false,
          analysisProgress: {
            stage: 'complete',
            progress: 100,
            message: 'Style profile created!',
          },
          profiles: [data.profile, ...state.profiles],
          selectedProfileId: data.profile.id,
          activeTab: 'preview',
          analysisFile: null,
        }))

        return data.profile
      } else {
        throw new Error(data.error || 'Analysis failed')
      }
    } catch (error) {
      set({
        isAnalyzing: false,
        analysisProgress: {
          stage: 'error',
          progress: 0,
          message: error instanceof Error ? error.message : 'Analysis failed',
        },
        error: error instanceof Error ? error.message : 'Failed to analyze video',
      })
      return null
    }
  },

  // Clone mode actions
  setCloneMode: (enabled) => {
    set({ isCloneMode: enabled })
  },

  setCloneTargetAccuracy: (accuracy) => {
    set({ cloneTargetAccuracy: Math.max(0.9, Math.min(1.0, accuracy)) })
  },

  setCloneEnableAutoTuning: (enabled) => {
    set({ cloneEnableAutoTuning: enabled })
  },

  setCloneQuickMode: (enabled) => {
    set({ cloneQuickMode: enabled })
  },

  cloneVideoStyle: async (videoUrl, name) => {
    const { cloneTargetAccuracy, cloneEnableAutoTuning, cloneQuickMode } = get()

    set({
      isAnalyzing: true,
      analysisProgress: {
        stage: 'uploading',
        progress: 0,
        message: 'Starting pixel-perfect clone...',
      },
      error: null,
      lastCloneValidationReport: null,
    })

    try {
      const response = await fetch('/api/style/clone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoUrl,
          name,
          targetAccuracy: cloneTargetAccuracy,
          enableAutoTuning: cloneEnableAutoTuning,
          quick: cloneQuickMode,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to clone video style')
      }

      const data = await response.json()

      if (data.success && data.profile) {
        const validationReport = data.validationReport as CloneValidationReport

        set((state) => ({
          isAnalyzing: false,
          analysisProgress: {
            stage: 'complete',
            progress: 100,
            message: `Clone complete! SSIM: ${(validationReport.averageSSIM * 100).toFixed(1)}%`,
          },
          profiles: [data.profile, ...state.profiles],
          selectedProfileId: data.profile.id,
          activeTab: 'preview',
          lastCloneValidationReport: validationReport,
        }))

        return data.profile
      } else {
        throw new Error(data.error || 'Clone failed')
      }
    } catch (error) {
      set({
        isAnalyzing: false,
        analysisProgress: {
          stage: 'error',
          progress: 0,
          message: error instanceof Error ? error.message : 'Clone failed',
        },
        error: error instanceof Error ? error.message : 'Failed to clone video style',
      })
      return null
    }
  },

  cloneVideoFile: async (file, name) => {
    const { cloneTargetAccuracy, cloneEnableAutoTuning, cloneQuickMode } = get()

    set({
      isAnalyzing: true,
      analysisProgress: {
        stage: 'uploading',
        progress: 0,
        message: 'Uploading video for pixel-perfect clone...',
      },
      error: null,
      lastCloneValidationReport: null,
    })

    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('name', name)
      formData.append('targetAccuracy', cloneTargetAccuracy.toString())
      formData.append('enableAutoTuning', cloneEnableAutoTuning.toString())
      formData.append('quick', cloneQuickMode.toString())

      // Use streaming API for real-time progress updates
      const response = await fetch('/api/style/clone/upload/stream', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to clone video style')
      }

      // Process SSE stream
      const reader = response.body?.getReader()
      if (!reader) {
        throw new Error('Failed to get response reader')
      }

      const decoder = new TextDecoder()
      let buffer = ''
      let resultProfile: StyleProfile | null = null
      let resultValidationReport: CloneValidationReport | null = null

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })

        // Parse SSE events from buffer
        const lines = buffer.split('\n')
        buffer = lines.pop() || '' // Keep incomplete line in buffer

        let eventType = ''
        let eventData = ''

        for (const line of lines) {
          if (line.startsWith('event: ')) {
            eventType = line.slice(7).trim()
          } else if (line.startsWith('data: ')) {
            eventData = line.slice(6)
          } else if (line === '' && eventType && eventData) {
            // End of event, process it
            try {
              const data = JSON.parse(eventData)

              if (eventType === 'progress') {
                set({
                  analysisProgress: {
                    stage: data.stage,
                    progress: data.progress,
                    message: data.message,
                  },
                })
              } else if (eventType === 'complete') {
                resultProfile = data.profile
                resultValidationReport = data.validationReport
              } else if (eventType === 'error') {
                throw new Error(data.error || 'Clone failed')
              }
            } catch (parseError) {
              console.warn('[StyleStore] Failed to parse SSE event:', parseError)
            }

            // Reset for next event
            eventType = ''
            eventData = ''
          }
        }
      }

      if (resultProfile && resultValidationReport) {
        set((state) => ({
          isAnalyzing: false,
          analysisProgress: {
            stage: 'complete',
            progress: 100,
            message: `Clone complete! SSIM: ${(resultValidationReport!.averageSSIM * 100).toFixed(1)}%`,
          },
          profiles: [resultProfile!, ...state.profiles],
          selectedProfileId: resultProfile!.id,
          activeTab: 'preview',
          lastCloneValidationReport: resultValidationReport,
          analysisFile: null,
        }))

        return resultProfile
      } else {
        throw new Error('Clone completed but no profile was returned')
      }
    } catch (error) {
      set({
        isAnalyzing: false,
        analysisProgress: {
          stage: 'error',
          progress: 0,
          message: error instanceof Error ? error.message : 'Clone failed',
        },
        error: error instanceof Error ? error.message : 'Failed to clone video style',
      })
      return null
    }
  },

  applyProfile: async (profileId, projectId) => {
    const { applicationOptions } = get()

    set({ isApplying: true, error: null })

    try {
      const response = await fetch('/api/style/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          profileId,
          options: applicationOptions,
        }),
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to apply style')
      }

      const data = await response.json()

      set({ isApplying: false })

      // Return the full result so the UI can show what was applied
      return data.success ? data : false
    } catch (error) {
      set({
        isApplying: false,
        error: error instanceof Error ? error.message : 'Failed to apply style',
      })
      return false
    }
  },

  setApplicationOption: (key, value) => {
    set((state) => ({
      applicationOptions: {
        ...state.applicationOptions,
        [key]: value,
      },
    }))
  },

  deleteProfile: async (id) => {
    set({ error: null })

    try {
      const response = await fetch(`/api/style/${id}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || 'Failed to delete profile')
      }

      set((state) => ({
        profiles: state.profiles.filter((p) => p.id !== id),
        selectedProfileId:
          state.selectedProfileId === id ? null : state.selectedProfileId,
      }))

      return true
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to delete profile',
      })
      return false
    }
  },

  reset: () => {
    set({
      isPanelOpen: false,
      activeTab: 'library',
      profiles: [],
      presets: [],
      selectedProfileId: null,
      hoveredProfileId: null,
      isLoading: false,
      error: null,
      isAnalyzing: false,
      analysisProgress: null,
      analysisVideoUrl: '',
      analysisFile: null,
      isCloneMode: true,
      cloneTargetAccuracy: 0.98,
      cloneEnableAutoTuning: true,
      cloneQuickMode: false,
      lastCloneValidationReport: null,
      isApplying: false,
      applicationOptions: defaultApplicationOptions,
    })
  },
}))

// Helper to get analysis stage description
export function getAnalysisStageLabel(stage: string): string {
  const labels: Record<string, string> = {
    // General stages
    uploading: 'Preparing video...',
    extracting_frames: 'Extracting frames...',
    analyzing_captions: 'Analyzing captions...',
    analyzing_colors: 'Analyzing colors...',
    detecting_cuts: 'Detecting cuts...',
    generating_masks: 'Generating masks...',
    complete: 'Complete!',
    error: 'Analysis failed',
    // Clone-specific stages
    initializing: 'Initializing...',
    analyzing_style: 'Analyzing style...',
    extracting_colors: 'Extracting colors...',
    rendering_test: 'Rendering test frames...',
    validating: 'Validating accuracy...',
    tuning: 'Auto-tuning style...',
    finalizing: 'Finalizing...',
  }
  return labels[stage] || stage
}

// Helper to get pacing description
export function getPacingDescription(cutsPerMinute: number): string {
  if (cutsPerMinute >= 50) return 'High-energy'
  if (cutsPerMinute >= 30) return 'Dynamic'
  if (cutsPerMinute >= 15) return 'Moderate'
  return 'Cinematic'
}

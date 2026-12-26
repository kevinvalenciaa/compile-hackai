import { create } from 'zustand'
import type {
  VideoContext,
  ActionPlan,
  ActionResult,
  ActionStatus,
  PendingAction,
  AIActionHistoryItem,
} from '@/shared/types/ai'

// Generate a UUID that works in all environments
function generateId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  // Fallback for environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export interface AIMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  status: 'pending' | 'streaming' | 'complete' | 'error'
  // New: Track if this message has an associated action
  actionPlan?: ActionPlan
  actionResult?: ActionResult
}

interface AIChatState {

  // Streaming state
  isStreaming: boolean
  streamContent: string
  abortController: AbortController | null

  // Messages history (for context)
  messages: AIMessage[]

  // Error handling
  error: string | null
  retryCount: number

  // Agent execution state (legacy)
  isAgentExecuting: boolean
  executingAgentType: string | null

  // ========== NEW: Orchestrator Mode ==========
  // Enable orchestrator mode with tool use
  useOrchestrator: boolean

  // Video context for AI
  videoContext: VideoContext | null

  // Current pending action (waiting for confirmation or executing)
  pendingAction: PendingAction | null

  // AI action history (separate from edit history)
  aiActionHistory: AIActionHistoryItem[]

  // Show action preview modal
  showActionPreview: boolean

  // ========== NEW: Selection-to-Chat Integration ==========
  // Prefill input from selection toolbar (ChatGPT-style agent invocation)
  inputPrefill: {
    text: string
    agent?: 'broll' | 'caption' | 'transition'
    selectionRange?: { startMs: number; endMs: number }
  } | null

  // ========== Actions ==========
  setStreaming: (streaming: boolean) => void
  appendStreamContent: (chunk: string) => void
  resetStream: () => void
  setError: (error: string | null) => void
  setAbortController: (controller: AbortController | null) => void
  abortStream: () => void
  addMessage: (message: Omit<AIMessage, 'id' | 'timestamp'>) => void
  updateLastMessage: (updates: Partial<AIMessage>) => void
  setAgentExecuting: (executing: boolean, agentType?: string | null) => void
  clearMessages: () => void

  // ========== NEW: Orchestrator Actions ==========
  setVideoContext: (context: VideoContext | null) => void
  setPendingAction: (action: PendingAction | null) => void
  updatePendingActionStatus: (status: ActionStatus) => void
  addActionToHistory: (item: AIActionHistoryItem) => void
  setShowActionPreview: (show: boolean) => void

  // Action confirmation
  confirmPendingAction: () => void
  rejectPendingAction: () => void

  // ========== Selection-to-Chat Actions ==========
  clearInputPrefill: () => void
}

export const useAIChatStore = create<AIChatState>((set, get) => ({
  // Initial state
  isStreaming: false,
  streamContent: '',
  abortController: null,
  messages: [],
  error: null,
  retryCount: 0,
  isAgentExecuting: false,
  executingAgentType: null,

  // New: Orchestrator state
  useOrchestrator: true, // Enable by default
  videoContext: null,
  pendingAction: null,
  aiActionHistory: [],
  showActionPreview: false,

  // Selection-to-chat integration
  inputPrefill: null,

  setStreaming: (streaming) => {
    set({ isStreaming: streaming })
  },

  appendStreamContent: (chunk) => {
    const { streamContent } = get()
    set({ streamContent: streamContent + chunk })
  },

  resetStream: () => {
    set({
      isStreaming: false,
      streamContent: '',
      abortController: null,
    })
  },

  setError: (error) => {
    const { retryCount } = get()
    set({
      error,
      isStreaming: false,
      retryCount: error ? retryCount + 1 : 0,
    })
  },

  setAbortController: (controller) => {
    set({ abortController: controller })
  },

  abortStream: () => {
    const { abortController } = get()
    if (abortController) {
      abortController.abort()
    }
    set({
      isStreaming: false,
      abortController: null,
    })
  },

  addMessage: (message) => {
    const { messages } = get()
    const newMessage: AIMessage = {
      ...message,
      id: generateId(),
      timestamp: Date.now(),
    }
    set({ messages: [...messages, newMessage] })
  },

  updateLastMessage: (updates) => {
    const { messages } = get()
    if (messages.length === 0) return

    const updatedMessages = [...messages]
    const lastIndex = updatedMessages.length - 1
    updatedMessages[lastIndex] = { ...updatedMessages[lastIndex], ...updates }
    set({ messages: updatedMessages })
  },

  setAgentExecuting: (executing, agentType = null) => {
    set({
      isAgentExecuting: executing,
      executingAgentType: agentType,
    })
  },

  clearMessages: () => {
    set({ messages: [] })
  },

  // ========== Orchestrator Actions ==========
  setVideoContext: (context) => {
    set({ videoContext: context })
  },

  setPendingAction: (action) => {
    set({
      pendingAction: action,
      showActionPreview: action !== null,
    })
  },

  updatePendingActionStatus: (status) => {
    const { pendingAction } = get()
    if (!pendingAction) return

    set({
      pendingAction: { ...pendingAction, status },
    })
  },

  addActionToHistory: (item) => {
    const { aiActionHistory } = get()
    set({
      aiActionHistory: [...aiActionHistory, item],
    })
  },

  setShowActionPreview: (show) => {
    set({ showActionPreview: show })
  },

  confirmPendingAction: () => {
    const { pendingAction } = get()
    if (!pendingAction) return

    set({
      pendingAction: { ...pendingAction, status: 'executing' },
    })
  },

  rejectPendingAction: () => {
    set({
      pendingAction: null,
      showActionPreview: false,
    })
  },

  // ========== Selection-to-Chat Actions ==========
  clearInputPrefill: () => {
    set({ inputPrefill: null })
  },
}))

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

export interface SelectionContext {
  text: string
  startMs: number
  endMs: number
  startLine: number
  endLine: number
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
  // Prompt visibility state
  isPromptVisible: boolean
  selectionContext: SelectionContext | null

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
  showPrompt: (context: SelectionContext) => void
  hidePrompt: () => void
  setStreaming: (streaming: boolean) => void
  appendStreamContent: (chunk: string) => void
  resetStream: () => void
  setError: (error: string | null) => void
  clearError: () => void
  setAbortController: (controller: AbortController | null) => void
  abortStream: () => void
  addMessage: (message: Omit<AIMessage, 'id' | 'timestamp'>) => void
  updateLastMessage: (updates: Partial<AIMessage>) => void
  setAgentExecuting: (executing: boolean, agentType?: string | null) => void
  clearMessages: () => void

  // ========== NEW: Orchestrator Actions ==========
  setUseOrchestrator: (useOrchestrator: boolean) => void
  setVideoContext: (context: VideoContext | null) => void
  setPendingAction: (action: PendingAction | null) => void
  updatePendingActionStatus: (status: ActionStatus) => void
  addActionToHistory: (item: AIActionHistoryItem) => void
  clearActionHistory: () => void
  setShowActionPreview: (show: boolean) => void

  // Action confirmation
  confirmPendingAction: () => void
  rejectPendingAction: () => void

  // Undo last AI action
  undoLastAIAction: () => string | null // Returns planId if undoable

  // ========== Selection-to-Chat Actions ==========
  setInputPrefill: (prefill: {
    text: string
    agent?: 'broll' | 'caption' | 'transition'
    selectionRange?: { startMs: number; endMs: number }
  } | null) => void
  clearInputPrefill: () => void
}

export const useAIChatStore = create<AIChatState>((set, get) => ({
  // Initial state
  isPromptVisible: false,
  selectionContext: null,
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

  // ========== Legacy Actions ==========
  showPrompt: (context) => {
    set({
      isPromptVisible: true,
      selectionContext: context,
      error: null,
    })
  },

  hidePrompt: () => {
    const { abortController } = get()
    if (abortController) {
      abortController.abort()
    }
    set({
      isPromptVisible: false,
      selectionContext: null,
      isStreaming: false,
      streamContent: '',
      abortController: null,
      error: null,
    })
  },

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

  clearError: () => {
    set({ error: null, retryCount: 0 })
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
  setUseOrchestrator: (useOrchestrator) => {
    set({ useOrchestrator })
  },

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

  clearActionHistory: () => {
    set({ aiActionHistory: [] })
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
    const { pendingAction, messages } = get()
    if (!pendingAction) return

    // Update the last message to show rejection
    if (messages.length > 0) {
      const updatedMessages = [...messages]
      const lastIndex = updatedMessages.length - 1
      updatedMessages[lastIndex] = {
        ...updatedMessages[lastIndex],
        content: updatedMessages[lastIndex].content + '\n\n*Action cancelled by user.*',
      }
      set({
        messages: updatedMessages,
        pendingAction: null,
        showActionPreview: false,
      })
    } else {
      set({
        pendingAction: null,
        showActionPreview: false,
      })
    }
  },

  undoLastAIAction: () => {
    const { aiActionHistory } = get()

    // Find the last successful action that can be undone
    for (let i = aiActionHistory.length - 1; i >= 0; i--) {
      const item = aiActionHistory[i]
      if (item.result.success && item.result.canUndo) {
        return item.plan.id
      }
    }

    return null
  },

  // ========== Selection-to-Chat Actions ==========
  setInputPrefill: (prefill) => {
    set({ inputPrefill: prefill })
  },

  clearInputPrefill: () => {
    set({ inputPrefill: null })
  },
}))

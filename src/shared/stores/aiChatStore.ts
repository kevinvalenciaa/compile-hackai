import { create } from 'zustand'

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

  // Agent execution state
  isAgentExecuting: boolean
  executingAgentType: string | null

  // Actions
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

  // Actions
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
}))

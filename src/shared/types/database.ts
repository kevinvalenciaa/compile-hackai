export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string | null
          full_name: string | null
          avatar_url: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email?: string | null
          full_name?: string | null
          avatar_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string | null
          full_name?: string | null
          avatar_url?: string | null
          created_at?: string
          updated_at?: string
        }
      }
      projects: {
        Row: {
          id: string
          user_id: string
          name: string
          description: string | null
          thumbnail_url: string | null
          status: string
          settings: Json
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          description?: string | null
          thumbnail_url?: string | null
          status?: string
          settings?: Json
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          description?: string | null
          thumbnail_url?: string | null
          status?: string
          settings?: Json
          created_at?: string
          updated_at?: string
        }
      }
      clips: {
        Row: {
          id: string
          project_id: string
          file_path: string
          file_name: string
          file_size: number | null
          duration_ms: number | null
          width: number | null
          height: number | null
          thumbnail_url: string | null
          order_index: number
          transcript_path: string | null
          transcription_status: 'pending' | 'processing' | 'completed' | 'failed' | null
          created_at: string
        }
        Insert: {
          id?: string
          project_id: string
          file_path: string
          file_name: string
          file_size?: number | null
          duration_ms?: number | null
          width?: number | null
          height?: number | null
          thumbnail_url?: string | null
          order_index?: number
          transcript_path?: string | null
          transcription_status?: 'pending' | 'processing' | 'completed' | 'failed' | null
          created_at?: string
        }
        Update: {
          id?: string
          project_id?: string
          file_path?: string
          file_name?: string
          file_size?: number | null
          duration_ms?: number | null
          width?: number | null
          height?: number | null
          thumbnail_url?: string | null
          order_index?: number
          transcript_path?: string | null
          transcription_status?: 'pending' | 'processing' | 'completed' | 'failed' | null
          created_at?: string
        }
      }
      transcripts: {
        Row: {
          id: string
          clip_id: string
          content: Json
          full_text: string | null
          language: string
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          clip_id: string
          content: Json
          full_text?: string | null
          language?: string
          status?: string
          created_at?: string
        }
        Update: {
          id?: string
          clip_id?: string
          content?: Json
          full_text?: string | null
          language?: string
          status?: string
          created_at?: string
        }
      }
      segments: {
        Row: {
          id: string
          project_id: string
          clip_id: string | null
          type: string
          start_ms: number
          end_ms: number
          order_index: number
          properties: Json
          created_at: string
        }
        Insert: {
          id?: string
          project_id: string
          clip_id?: string | null
          type: string
          start_ms: number
          end_ms: number
          order_index?: number
          properties?: Json
          created_at?: string
        }
        Update: {
          id?: string
          project_id?: string
          clip_id?: string | null
          type?: string
          start_ms?: number
          end_ms?: number
          order_index?: number
          properties?: Json
          created_at?: string
        }
      }
      agent_logs: {
        Row: {
          id: string
          project_id: string
          agent_type: string
          input: Json
          output: Json | null
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          project_id: string
          agent_type: string
          input: Json
          output?: Json | null
          status?: string
          created_at?: string
        }
        Update: {
          id?: string
          project_id?: string
          agent_type?: string
          input?: Json
          output?: Json | null
          status?: string
          created_at?: string
        }
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
  }
}

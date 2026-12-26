import { NextRequest, NextResponse } from 'next/server'
import { IS_MOCK_MODE, generateMockCaptions, generateMockBrollResults } from '@/config/data'
import { executeAgent, type AgentContext } from '@/server/agents/orchestrator'
import type { AgentType } from '@/shared/types'

const VALID_AGENT_TYPES: AgentType[] = ['caption', 'broll', 'thumbnail', 'transition', 'style']

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ type: string }> }
) {
  try {
    const { type } = await params

    // Validate agent type
    if (!VALID_AGENT_TYPES.includes(type as AgentType)) {
      return NextResponse.json(
        { error: `Invalid agent type: ${type}` },
        { status: 400 }
      )
    }

    const body = await request.json()
    const {
      projectId,
      clipId,
      params: agentParams = {},
      selection,
      transcript,
    } = body

    if (!projectId) {
      return NextResponse.json(
        { error: 'projectId is required' },
        { status: 400 }
      )
    }

    // Mock mode - return mock results
    if (IS_MOCK_MODE) {
      let result: object

      switch (type) {
        case 'caption':
          if (transcript) {
            result = generateMockCaptions(transcript, agentParams.style || 'bold')
          } else {
            result = {
              success: true,
              segments: [],
              message: 'No transcript provided for captions',
            }
          }
          break

        case 'broll':
          result = generateMockBrollResults(agentParams.query || selection || 'nature')
          break

        case 'thumbnail':
          result = {
            success: true,
            thumbnailUrl: 'https://via.placeholder.com/1080x1920?text=Thumbnail',
            message: 'Generated thumbnail',
          }
          break

        case 'transition':
          result = {
            success: true,
            segments: [
              {
                id: 'transition-1',
                type: 'transition',
                start_ms: 0,
                end_ms: 500,
                order_index: 0,
                properties: {
                  transitionType: agentParams.type || 'fade',
                },
              },
            ],
            message: `Applied ${agentParams.type || 'fade'} transition`,
          }
          break

        case 'style':
          result = {
            success: true,
            action: 'apply_preset',
            captionStyle: {
              fontFamily: 'Montserrat, sans-serif',
              fontSize: 52,
              fontWeight: 900,
              color: '#FFD700',
              backgroundColor: 'transparent',
              position: 'center',
              animation: 'pop',
              highlightColor: '#FFFFFF',
            },
            appliedStyle: {
              captionStyle: {
                fontFamily: 'Montserrat, sans-serif',
                fontSize: 52,
                fontWeight: 900,
                color: '#FFD700',
                backgroundColor: 'transparent',
                position: 'center',
                animation: 'pop',
                highlightColor: '#FFFFFF',
              },
              colorGrading: {
                brightness: 5,
                contrast: 20,
                saturation: 15,
                temperature: 5,
              },
            },
            message: `Applied ${agentParams.query || 'omgadrian'} style`,
          }
          break

        default:
          result = { success: false, message: 'Unknown agent type' }
      }

      return NextResponse.json(result)
    }

    // Real mode - use Supabase
    const { createClient, createServiceClient } = await import('@/database/server')
    const supabase = await createClient()

    // Verify user is authenticated
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify project ownership
    const { data: project, error: projectError } = await supabase
      .from('projects')
      .select('id')
      .eq('id', projectId)
      .eq('user_id', user.id)
      .single()

    if (projectError || !project) {
      return NextResponse.json(
        { error: 'Project not found' },
        { status: 404 }
      )
    }

    // Create agent context
    const context: AgentContext = {
      projectId,
      clipId,
      transcript,
      selection,
    }

    // Use service client for database operations
    const serviceClient = await createServiceClient()

    // Log agent execution
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: agentLog } = await (serviceClient as any)
      .from('agent_logs')
      .insert({
        project_id: projectId,
        agent_type: type,
        input: { params: agentParams, selection, transcript },
        status: 'processing',
      })
      .select()
      .single()

    // Execute agent
    const result = await executeAgent(type as AgentType, context, agentParams)

    // Update log with result
    if (agentLog) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (serviceClient as any)
        .from('agent_logs')
        .update({
          output: result,
          status: result.success ? 'completed' : 'failed',
        })
        .eq('id', agentLog.id)
    }

    // If agent produced segments, save them
    if (result.success && result.segments) {
      for (const segment of result.segments) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (serviceClient as any).from('segments').insert({
          project_id: projectId,
          clip_id: segment.clip_id,
          type: segment.type,
          start_ms: segment.start_ms,
          end_ms: segment.end_ms,
          order_index: segment.order_index,
          properties: segment.properties,
        })
      }
    }

    return NextResponse.json(result)
  } catch (error) {
    console.error('Agent API error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}

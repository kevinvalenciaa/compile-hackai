import { NextRequest } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'

// Lazy-load Anthropic client
let anthropic: Anthropic | null = null

function getAnthropic(): Anthropic {
  if (!anthropic) {
    const apiKey = process.env.ANTHROPIC_API_KEY
    if (!apiKey) {
      throw new Error('ANTHROPIC_API_KEY is not configured')
    }
    anthropic = new Anthropic({ apiKey })
  }
  return anthropic
}

interface ChatRequestBody {
  prompt: string
  projectId: string
  selectedText?: string
  context?: {
    projectName?: string
    totalDuration?: number
    clipCount?: number
    transcriptContext?: string
  }
}

// Build contextual system prompt
function buildSystemPrompt(
  context?: ChatRequestBody['context'],
  selectedText?: string
): string {
  let systemPrompt = `You are ClipFlow AI, an intelligent assistant for a video editing IDE. You help creators edit their videos through natural language commands.

Your capabilities:
- Suggest edits to the video transcript
- Recommend B-roll footage to enhance the video
- Apply caption styles and effects
- Add transitions between clips
- Provide creative suggestions for improving the video

Available agent commands that trigger specific actions:
- @broll [description] - Opens B-roll search gallery with relevant stock footage
- @caption [style] - Applies caption styling (styles: minimal, bold, highlight, tiktok, youtube)
- @transition [type] - Adds transition effects (types: cut, fade, zoom, swipe-left, swipe-right, swipe-up)
- @thumbnail [description] - Generates a thumbnail from the video

When the user asks for B-roll, captions, transitions, or thumbnails, include the relevant @command in your response.`

  if (context) {
    systemPrompt += `\n\nCurrent Project Context:`
    if (context.projectName) {
      systemPrompt += `\n- Project Name: ${context.projectName}`
    }
    if (context.totalDuration) {
      systemPrompt += `\n- Total Duration: ${Math.round(context.totalDuration / 1000)}s`
    }
    if (context.clipCount) {
      systemPrompt += `\n- Number of Clips: ${context.clipCount}`
    }
  }

  if (selectedText) {
    systemPrompt += `\n\nThe user has selected this text from their transcript:\n"${selectedText}"\n\nFocus your response on this selection when relevant.`
  }

  if (context?.transcriptContext) {
    systemPrompt += `\n\nSurrounding transcript context:\n${context.transcriptContext}`
  }

  systemPrompt += `\n\nRespond concisely and focus on actionable video editing assistance. When suggesting agent commands, explain what they will do.`

  return systemPrompt
}

// Check if prompt contains agent command and extract it
function extractAgentCommand(prompt: string): { agentType: string; query: string } | null {
  const agentMatch = prompt.match(/@(caption|broll|thumbnail|transition)(?:\s+(.+))?$/i)
  if (agentMatch) {
    return {
      agentType: agentMatch[1].toLowerCase(),
      query: agentMatch[2]?.trim() || '',
    }
  }
  return null
}

export async function POST(request: NextRequest) {
  try {
    const body: ChatRequestBody = await request.json()
    const { prompt, projectId, selectedText, context } = body

    if (!prompt?.trim()) {
      return new Response(
        JSON.stringify({ error: 'Prompt is required' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    }

    if (!projectId) {
      return new Response(
        JSON.stringify({ error: 'Project ID is required' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    }

    // Check if this is a direct agent command
    const agentCommand = extractAgentCommand(prompt)
    if (agentCommand) {
      // Return agent command for client to handle
      return new Response(
        JSON.stringify({
          type: 'agent_command',
          agentType: agentCommand.agentType,
          query: agentCommand.query || selectedText || '',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    }

    // Initialize Anthropic client
    const client = getAnthropic()
    const systemPrompt = buildSystemPrompt(context, selectedText)

    // Create streaming response
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      async start(controller) {
        try {
          const response = await client.messages.stream({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 1024,
            system: systemPrompt,
            messages: [
              {
                role: 'user',
                content: prompt,
              },
            ],
          })

          for await (const event of response) {
            if (
              event.type === 'content_block_delta' &&
              event.delta.type === 'text_delta'
            ) {
              const data = JSON.stringify({
                type: 'content',
                text: event.delta.text,
              })
              controller.enqueue(encoder.encode(`data: ${data}\n\n`))
            }
          }

          // Send completion event
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: 'done' })}\n\n`)
          )
          controller.close()
        } catch (error) {
          console.error('Streaming error:', error)
          const errorMessage =
            error instanceof Error ? error.message : 'Streaming failed'
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ type: 'error', error: errorMessage })}\n\n`
            )
          )
          controller.close()
        }
      },
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
    })
  } catch (error) {
    console.error('Chat API error:', error)
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : 'Internal server error',
      }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    )
  }
}

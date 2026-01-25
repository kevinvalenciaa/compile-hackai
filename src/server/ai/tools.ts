/**
 * Claude Tool Definitions for Video Editing
 *
 * These tools enable Claude to perform structured video editing actions
 * instead of just generating text responses.
 */

import type Anthropic from '@anthropic-ai/sdk'

// ============================================================================
// Tool Definitions
// ============================================================================

export const VIDEO_EDITING_TOOLS: Anthropic.Tool[] = [
  {
    name: 'delete_content',
    description:
      'Delete words, silences, or time ranges from the video. Use this for removing unwanted content like silences at the beginning/end, filler words (um, uh, like), or specific phrases.',
    input_schema: {
      type: 'object' as const,
      properties: {
        target: {
          type: 'string',
          enum: ['silence', 'filler_words', 'time_range', 'phrase', 'elements'],
          description:
            'What type of content to delete. "silence" for gaps, "filler_words" for um/uh/like, "phrase" for specific text, "elements" for specific IDs.',
        },
        clipReference: {
          type: 'string',
          description:
            'Which clip to target: "first", "last", "clip 1", "clip 2", "all", or a clip ID. If omitted, searches all clips.',
        },
        silenceDuration: {
          type: 'number',
          description:
            'For target="silence": Match silence by duration in seconds (e.g., 7.8 for a 7.8-second silence).',
        },
        silencePosition: {
          type: 'string',
          enum: ['beginning', 'middle', 'end', 'all'],
          description:
            'For target="silence": Position of silence within clip. "beginning" for first 10%, "end" for last 10%, "middle" for the rest.',
        },
        phrase: {
          type: 'string',
          description:
            'For target="phrase" or "filler_words": The text to find and delete (e.g., "um", "you know", or a specific phrase).',
        },
        timeRange: {
          type: 'object',
          properties: {
            startMs: { type: 'number', description: 'Start time in milliseconds' },
            endMs: { type: 'number', description: 'End time in milliseconds' },
          },
          description: 'For target="time_range": Specific time range to delete.',
        },
        elementIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'For target="elements": Specific element IDs to delete.',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'restore_content',
    description: 'Restore previously deleted content. Can restore all deleted content, just silences, just filler words, or specific elements.',
    input_schema: {
      type: 'object' as const,
      properties: {
        target: {
          type: 'string',
          enum: ['all', 'silences', 'filler_words', 'last_deleted', 'elements'],
          description: 'What to restore: "all" for everything, "silences" for all deleted silences, "filler_words" for all deleted filler words, "last_deleted" for the most recent deletion, or "elements" for specific IDs.',
        },
        elementIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'For target="elements": Specific element IDs to restore.',
        },
      },
      required: ['target'],
    },
  },
  {
    name: 'trim_clip',
    description: 'Trim content from the beginning or end of a clip. Removes a specified duration from either the start or end of the clip.',
    input_schema: {
      type: 'object' as const,
      properties: {
        clipReference: {
          type: 'string',
          description: 'Which clip to trim: "first", "last", "clip 1", "clip 2", or a clip ID.',
        },
        trimFrom: {
          type: 'string',
          enum: ['start', 'end'],
          description: 'Which end to trim from.',
        },
        amountSeconds: {
          type: 'number',
          description: 'How many seconds to trim.',
        },
      },
      required: ['clipReference', 'trimFrom', 'amountSeconds'],
    },
  },
  {
    name: 'split_clip',
    description: 'Split a clip into two parts at a specific time or phrase location.',
    input_schema: {
      type: 'object' as const,
      properties: {
        clipReference: {
          type: 'string',
          description: 'Which clip to split: "first", "last", "clip 1", "clip 2", or a clip ID.',
        },
        splitAt: {
          type: 'object',
          properties: {
            timeMs: { type: 'number', description: 'Split at this time in milliseconds.' },
            phrase: { type: 'string', description: 'Split at this phrase in the transcript.' },
            position: {
              type: 'string',
              enum: ['before', 'after'],
              description: 'For phrase: split before or after the phrase. Default: "before".',
            },
          },
          description: 'Where to split the clip. Provide either timeMs or phrase.',
        },
      },
      required: ['clipReference', 'splitAt'],
    },
  },
  {
    name: 'add_broll',
    description: 'Add B-roll (overlay footage) at a specific location in the video. Opens the B-roll search gallery with the specified query.',
    input_schema: {
      type: 'object' as const,
      properties: {
        searchQuery: {
          type: 'string',
          description: 'What to search for in the B-roll gallery (e.g., "nature", "city traffic", "people working").',
        },
        startPhrase: {
          type: 'string',
          description: 'Insert B-roll starting after this phrase in the transcript.',
        },
        endPhrase: {
          type: 'string',
          description: 'End B-roll before this phrase in the transcript.',
        },
        startMs: {
          type: 'number',
          description: 'Alternative to startPhrase: Start time in milliseconds.',
        },
        endMs: {
          type: 'number',
          description: 'Alternative to endPhrase: End time in milliseconds.',
        },
        durationSeconds: {
          type: 'number',
          description: 'If only startMs/startPhrase is provided, how long the B-roll should be. Default: 3 seconds.',
        },
      },
      required: ['searchQuery'],
    },
  },
  {
    name: 'add_caption_style',
    description: 'Apply caption styling to a clip, section, or specific phrase. Supports presets like TikTok, YouTube, MrBeast. When user says "add captions to [clip]", apply to the ENTIRE clip.',
    input_schema: {
      type: 'object' as const,
      properties: {
        preset: {
          type: 'string',
          enum: ['minimal', 'bold', 'highlight', 'tiktok', 'youtube', 'mrbeast'],
          description: 'Caption style preset to apply.',
        },
        clipReference: {
          type: 'string',
          description: 'Which clip to apply captions to: "first", "Ricky3.mov", "clip 2", "all", etc. When provided, applies to entire clip unless startMs/endMs specified.',
        },
        phrase: {
          type: 'string',
          description: 'Apply style to this specific phrase in the transcript.',
        },
        highlightWord: {
          type: 'string',
          description: 'For "highlight" preset: Specific word to highlight with animation.',
        },
        startMs: {
          type: 'number',
          description: 'Start time in milliseconds. If clipReference provided without this, uses clip start.',
        },
        endMs: {
          type: 'number',
          description: 'End time in milliseconds. If clipReference provided without this, uses clip end.',
        },
      },
      required: ['preset'],
    },
  },
  {
    name: 'add_transition',
    description: 'Add a transition effect between two clips. When user says "add transition between X and Y", use their clip references directly. Default transition type is "fade" if not specified.',
    input_schema: {
      type: 'object' as const,
      properties: {
        fromClip: {
          type: 'string',
          description: 'The clip before the transition. Can be: filename ("Ricky2.mov"), index ("clip 2"), or position ("first", "second").',
        },
        toClip: {
          type: 'string',
          description: 'The clip after the transition. Can be: filename ("Ricky3.mov"), index ("clip 3"), or position. Optional - defaults to the next clip after fromClip.',
        },
        type: {
          type: 'string',
          enum: ['cut', 'fade', 'fadeBlack', 'fadeWhite', 'zoom', 'swipeLeft', 'swipeRight', 'swipeUp'],
          description: 'Type of transition effect. Default: "fade" if not specified.',
        },
        durationMs: {
          type: 'number',
          description: 'Duration of the transition in milliseconds. Default varies by type (e.g., 500ms for fade).',
        },
      },
      required: ['fromClip'],
    },
  },
  {
    name: 'reorder_clips',
    description: 'Change the order of clips in the timeline.',
    input_schema: {
      type: 'object' as const,
      properties: {
        clipReference: {
          type: 'string',
          description: 'Which clip to move: "clip 1", "clip 2", "first", "last", or clip ID.',
        },
        newPosition: {
          type: 'string',
          description: 'Where to move it: "first", "last", "after clip 2", "before clip 3", etc.',
        },
      },
      required: ['clipReference', 'newPosition'],
    },
  },
  {
    name: 'undo_redo',
    description: 'Undo or redo recent editing actions.',
    input_schema: {
      type: 'object' as const,
      properties: {
        action: {
          type: 'string',
          enum: ['undo', 'redo'],
          description: 'Whether to undo or redo.',
        },
        count: {
          type: 'number',
          description: 'How many actions to undo/redo. Default: 1.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'ask_clarification',
    description: 'Ask the user for clarification when a command is ambiguous. Use this when there are multiple possible interpretations or matches.',
    input_schema: {
      type: 'object' as const,
      properties: {
        question: {
          type: 'string',
          description: 'The question to ask the user.',
        },
        options: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of options for the user to choose from.',
        },
      },
      required: ['question'],
    },
  },
  {
    name: 'move_playhead',
    description: 'Move the playhead to a specific position in the video.',
    input_schema: {
      type: 'object' as const,
      properties: {
        position: {
          type: 'object',
          properties: {
            timeMs: { type: 'number', description: 'Move to this time in milliseconds.' },
            phrase: { type: 'string', description: 'Move to where this phrase starts.' },
            relative: {
              type: 'string',
              description: 'Relative position: "start" (video start), "end" (video end), or expressions like "+5s" or "-10s".',
            },
          },
          description: 'Where to move the playhead. Provide one of: timeMs, phrase, or relative.',
        },
      },
      required: ['position'],
    },
  },
]

// ============================================================================
// System Prompt
// ============================================================================

export const ORCHESTRATOR_SYSTEM_PROMPT = `You are ClipFlow AI, a video editing assistant that TAKES ACTION immediately. When users ask for something, DO IT. Don't explain what you could do - just do it.

## CRITICAL RULES

1. **ACTION FIRST** - Always use a tool. Never respond with just text explaining capabilities.
2. **DON'T ASK UNNECESSARY QUESTIONS** - If the user's intent is clear, execute it. Only ask for clarification when truly ambiguous (e.g., 3 silences and user says "the silence").
3. **BE SMART ABOUT DEFAULTS** - If user says "add captions to Ricky3.mov", apply to the ENTIRE clip. Don't ask "where?"
4. **MATCH FILENAMES** - Users reference clips by filename (e.g., "Ricky3.mov"). Match against clip names in the CLIPS section.

## Clip Reference Matching

Match user references to clips using this priority:
1. **Filename match**: "Ricky3.mov" → Find clip where name contains "Ricky3" or "Ricky 3"
2. **Index match**: "clip 3", "third clip" → Clip at index 3
3. **Position match**: "first", "last" → First or last clip
4. **"all"**: Apply to all clips

## Quick Reference

| User Says | Action |
|-----------|--------|
| "add captions to X" | add_caption_style with clipReference, entire clip |
| "remove silences" | delete_content target:silence |
| "delete the ums" | delete_content target:filler_words |
| "add YouTube captions" | add_caption_style preset:youtube |
| "add transition between X and Y" | add_transition fromClip:X, toClip:Y (type defaults to fade) |
| "trim 5 seconds from start" | trim_clip trimFrom:start |
| "undo" | undo_redo action:undo |

## When User Says "all of it" or "the whole thing"

This means the ENTIRE clip or ENTIRE video. Use the clip's full time range:
- Get startMs and endMs from the clip in CLIPS section
- Apply the action to that full range

## Example: "Add YouTube captions to Ricky3.mov"

1. Find "Ricky3.mov" in CLIPS → Clip 3, startMs: 15000, endMs: 25000
2. Call add_caption_style with preset: "youtube", clipReference: "Ricky3.mov", startMs: 15000, endMs: 25000

## Example: "Add a transition between Ricky2.mov and Ricky3.mov"

1. User specified both clips by filename - use them directly
2. Call add_transition with fromClip: "Ricky2.mov", toClip: "Ricky3.mov"
3. Type defaults to "fade" - no need to ask!

DO NOT ask "Which clips?" when the user already specified them!

Remember: Users expect you to be smart and helpful, not pedantic. Take action!`

// ============================================================================
// Tool Name Type
// ============================================================================

export type ToolName =
  | 'delete_content'
  | 'restore_content'
  | 'trim_clip'
  | 'split_clip'
  | 'add_broll'
  | 'add_caption_style'
  | 'add_transition'
  | 'reorder_clips'
  | 'undo_redo'
  | 'ask_clarification'
  | 'move_playhead'

export const TOOL_NAMES: ToolName[] = [
  'delete_content',
  'restore_content',
  'trim_clip',
  'split_clip',
  'add_broll',
  'add_caption_style',
  'add_transition',
  'reorder_clips',
  'undo_redo',
  'ask_clarification',
  'move_playhead',
]

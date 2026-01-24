# Source Code Architecture

This document describes the organization of the `src/` directory.

## Directory Structure

```
src/
├── app/                    # Next.js App Router
├── server/                 # Server-side code
├── database/               # Database layer
├── features/               # Feature modules
├── shared/                 # Shared code
├── config/                 # Configuration
└── middleware.ts           # Next.js middleware
```

## Directories

### `app/`
Next.js App Router pages and API routes. Contains all routing logic.

- `app/api/` - API route handlers
- `app/auth/` - Authentication routes
- `app/dashboard/` - Dashboard pages
- `app/editor/` - Video editor pages
- `app/login/` & `app/signup/` - Auth pages

### `server/`
Server-only code that runs on the backend. Never imported by client components.

- `server/agents/` - AI agents (caption, broll, thumbnail, transition, orchestrator)
- `server/integrations/` - External API integrations (Pexels)
- `server/video/` - Video processing with FFmpeg

### `database/`
Supabase database layer.

- `client.ts` - Browser client for client components
- `server.ts` - Server client for server components/API routes
- `middleware.ts` - Supabase auth middleware helpers

### `features/`
Feature-specific components organized by domain.

- `features/dashboard/` - Dashboard components (ProjectCard, ProjectGrid, etc.)
- `features/editor/` - Editor components (Timeline, ScriptEditor, Preview, etc.)

### `shared/`
Code shared across multiple features.

- `shared/components/ui/` - shadcn/ui components (Button, Dialog, Card, etc.)
- `shared/hooks/` - Reusable React hooks
- `shared/lib/` - Utility functions
- `shared/stores/` - Zustand state stores
- `shared/types/` - TypeScript type definitions

### `config/`
Application configuration and mock data.

- `data.ts` - Mock data for development mode

## Import Conventions

Use path aliases for clean imports:

```typescript
// Server code
import { CaptionAgent } from '@/server/agents/caption'
import { pexels } from '@/server/integrations/pexels'

// Database
import { createClient } from '@/database/client'

// Features
import { Timeline } from '@/features/editor/Timeline'
import { ProjectCard } from '@/features/dashboard/ProjectCard'

// Shared
import { Button } from '@/shared/components/ui/button'
import { useEditorStore } from '@/shared/stores/editorStore'
import { cn } from '@/shared/lib/utils'
import type { Project } from '@/shared/types'
```

## Guidelines

1. **Server code** in `server/` should never be imported by client components
2. **Feature components** should import from `shared/` for common functionality
3. **UI components** in `shared/components/ui/` are reusable primitives
4. **Database calls** should go through the `database/` layer
5. **API routes** in `app/api/` can import from `server/` and `database/`

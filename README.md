# compile.

**Edit video by editing text.** Upload your raw clips, delete the words you don't want, and export a captioned vertical video for TikTok, Reels or Shorts.

![The compile. editor, with the transcript on the left, the video preview on the right and the timeline below](docs/screenshots/editor.webp)

## Features

- **Cut by deleting words.** Take a line out of the transcript and it's gone from the video.
- **Lose the dead air.** Auto-cut removes every pause longer than 0.3 seconds in one click.
- **Skip the tedious edits.** Ask the AI chat to "keep only the last take" or "cut the dead air" and it makes the cuts for you.
- **Get captions timed to every word.** Start from a preset and make it your own.
- **Find B-roll without leaving the editor.** Search Pexels and place stock clips over your video.
- **Borrow a look you like.** Upload a reference video and copy its caption style.
- **Get the thumbnail too.** Generate one from a frame of your video, with a title written from the transcript.
- **Export ready to post.** Download a 1080x1920 MP4 with your captions and B-roll built in.

![The AI chat, asked to keep only the last take and then cut the dead air, with those cuts struck out in the script beside it](docs/screenshots/ai-chat.webp)

**Landing page**

![The compile. landing page](docs/screenshots/landing.webp)

**Dashboard**

![The project dashboard, with a preview from the video on each project card](docs/screenshots/dashboard.webp)

## Stack

- Next.js 16, React 19, TypeScript, Tailwind CSS 4, Zustand
- Supabase for auth, database and file storage
- Deepgram for transcripts, Claude for AI chat and style cloning, Gemini for thumbnails, Pexels for B-roll
- FFmpeg and Puppeteer for export

## Run locally

You need Node.js 20.9 or later, [FFmpeg](https://ffmpeg.org/download.html) on your `PATH`, and a [Supabase](https://supabase.com) project.

1. Install the dependencies, plus the copy of Chrome that export uses:

   ```bash
   npm ci
   npx puppeteer browsers install chrome
   ```

2. In the Supabase SQL Editor, run each file in `supabase/migrations/` in filename order, then run:

   ```sql
   grant select, insert, update, delete
   on all tables in schema public to authenticated, service_role;
   ```

   `supabase db push` doesn't work here yet, because two of the files share the version number `003`.

3. Create `.env.local` with the variables below.

4. Start the app and create an account at http://localhost:3000/signup:

   ```bash
   npm run dev
   ```

## Environment variables

The app needs these two at build time. Without them, only the landing page is built and served:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

Add the rest for the features you want:

| Variable | Used for |
| --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Transcripts, AI chat, style cloning and thumbnails, along with their keys below |
| `DEEPGRAM_API_KEY` | Transcripts, which most of the editor relies on |
| `ANTHROPIC_API_KEY` | AI chat, style cloning and thumbnail titles |
| `GEMINI_API_KEY` | Thumbnails |
| `PEXELS_API_KEY` | B-roll search |
| `WHATFONTIS_API_KEY`, `WHATTHEFONT_API_KEY`, `REPLICATE_API_TOKEN` | Optional extras for style cloning: font matching and subject masks |

---

*🏆 1st Place ($20K) at HackAI Toronto 2026, hosted by Stan.*

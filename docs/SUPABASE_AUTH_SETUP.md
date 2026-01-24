# Supabase Authentication Setup Guide

This guide walks you through setting up Supabase authentication for the compile. application.

## Prerequisites

- Node.js 18+ installed
- A Supabase account (free tier works fine)
- The compile. codebase cloned locally

---

## Step 1: Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and sign in
2. Click **New Project**
3. Fill in:
   - **Name**: `compile` (or your preferred name)
   - **Database Password**: Generate a strong password and save it
   - **Region**: Choose the closest to your users
4. Click **Create new project**
5. Wait for the project to initialize (~2 minutes)

---

## Step 2: Get Your API Keys

1. In your Supabase dashboard, go to **Settings** → **API**
2. Copy these values:
   - **Project URL** (e.g., `https://xxxxx.supabase.co`)
   - **anon public** key
   - **service_role** key (keep this secret!)

---

## Step 3: Configure Environment Variables

1. In the project root (`compile/`), copy the example env file:
   ```bash
   cp .env.example .env.local
   ```

2. Edit `.env.local` with your Supabase credentials:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
   ```

---

## Step 4: Run Database Migrations

1. In your Supabase dashboard, go to **SQL Editor**
2. Click **New query**
3. Copy and paste the contents of `supabase/migrations/001_initial_schema.sql`
4. Click **Run** (or press Cmd/Ctrl + Enter)
5. Verify success (you should see "Success. No rows returned")
6. Create a new query and paste `supabase/migrations/002_auth_enhancements.sql`
7. Click **Run**

### What the migrations create:
- **profiles** table - Extends Supabase auth with user metadata
- **projects** table - User's video projects
- **clips** table - Uploaded video files
- **transcripts** table - Speech-to-text data
- **segments** table - Timeline editing structure
- **agent_logs** table - AI agent operation history
- Row Level Security (RLS) policies for all tables
- Automatic profile creation trigger on signup
- Storage bucket for videos with proper policies

---

## Step 5: Configure Authentication Settings

1. Go to **Authentication** → **Providers**
2. Ensure **Email** provider is enabled (should be by default)
3. Go to **Authentication** → **URL Configuration**
4. Set:
   - **Site URL**: `http://localhost:3000` (for development)
   - **Redirect URLs**: Add `http://localhost:3000/auth/callback`

### For Production:
- Update Site URL to your production domain
- Add production redirect URLs

---

## Step 6: Configure Email Templates (Optional)

1. Go to **Authentication** → **Email Templates**
2. Customize the **Confirm signup** template if desired
3. For faster testing, you can disable email confirmation:
   - Go to **Authentication** → **Providers** → **Email**
   - Toggle off **Confirm email**
   - **Note**: Re-enable for production!

---

## Step 7: Create Storage Bucket

1. Go to **Storage** in your Supabase dashboard
2. Click **New bucket**
3. Configure:
   - **Name**: `videos`
   - **Public bucket**: OFF (private)
   - **File size limit**: 500 MB
   - **Allowed MIME types**: `video/mp4, video/quicktime, video/webm`
4. Click **Create bucket**

The storage policies are created by the migration, but if you need to add them manually:

1. Select the `videos` bucket
2. Go to **Policies**
3. Add these policies:

**Upload Policy:**
```sql
CREATE POLICY "Users can upload videos"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'videos'
  AND auth.uid() IS NOT NULL
  AND (storage.foldername(name))[1] = auth.uid()::text
);
```

**Read Policy:**
```sql
CREATE POLICY "Users can view own videos"
ON storage.objects FOR SELECT
USING (
  bucket_id = 'videos'
  AND auth.uid() IS NOT NULL
  AND (storage.foldername(name))[1] = auth.uid()::text
);
```

---

## Step 8: Start the Development Server

1. Install dependencies (if not done):
   ```bash
   cd compile
   npm install
   ```

2. Start the dev server:
   ```bash
   npm run dev
   ```

3. Open [http://localhost:3000](http://localhost:3000)

---

## Step 9: Test the Authentication Flow

### Test Sign Up:
1. Navigate to [http://localhost:3000](http://localhost:3000)
2. Click "Get started" or "Sign up"
3. Fill in your details:
   - Full Name
   - Email
   - Password (min 8 characters, with uppercase, lowercase, and number)
   - Confirm Password
4. Click "Create account"
5. If email confirmation is enabled, check your email and click the link
6. You should be redirected to the dashboard

### Test Sign In:
1. Click "Log in"
2. Enter your email and password
3. Click "Sign in"
4. You should see the dashboard

### Test Protected Routes:
1. Sign out (click your avatar → Sign out)
2. Try to navigate to `/dashboard` directly
3. The auth modal should appear automatically
4. Sign in to access the dashboard

### Test Sign Out:
1. From the dashboard, click your avatar in the sidebar
2. Click "Sign out"
3. You should be redirected to the home page

---

## Troubleshooting

### "Invalid login credentials"
- Double-check email and password
- If you just signed up, verify your email first

### "Email not confirmed"
- Check your spam folder
- Use the resend email feature
- Or disable email confirmation for testing

### Modal doesn't appear on protected routes
- Ensure `IS_MOCK_MODE` is set to `false` in `src/config/data.ts`
- Ensure `MOCK_MODE` is set to `false` in `src/middleware.ts`
- Clear your browser cache and cookies

### Database errors
- Verify your environment variables are correct
- Check the Supabase dashboard for any error logs
- Ensure migrations ran successfully

### CORS errors
- Add your domain to the redirect URLs in Supabase
- Check the Site URL configuration

---

## Production Deployment Checklist

- [ ] Enable email confirmation in Supabase
- [ ] Update Site URL to production domain
- [ ] Add production redirect URLs
- [ ] Use environment variables for all secrets
- [ ] Enable RLS on all tables (done by migration)
- [ ] Set up proper SMTP for transactional emails
- [ ] Configure rate limiting in Supabase
- [ ] Set up monitoring and alerts
- [ ] Test the full auth flow on production

---

## Environment Variables Reference

| Variable | Description | Required |
|----------|-------------|----------|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anon key (safe for client) | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (server only) | Yes |

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     Client (Browser)                        │
│  ┌───────────────────────────────────────────────────────┐  │
│  │                   AuthProvider                         │  │
│  │  - Manages user state via Supabase client             │  │
│  │  - Listens to auth state changes                      │  │
│  │  - Controls AuthModal visibility                       │  │
│  │  - Provides signIn/signUp/signOut methods             │  │
│  └───────────────────────────────────────────────────────┘  │
│                            │                                 │
│                            ▼                                 │
│  ┌───────────────────────────────────────────────────────┐  │
│  │                    AuthModal                           │  │
│  │  - Login/Signup tabs                                  │  │
│  │  - Form validation                                     │  │
│  │  - Error handling                                      │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                     Middleware                              │
│  - Refreshes Supabase session via cookies                  │
│  - Redirects unauthenticated from protected routes          │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                     Supabase                                │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │    Auth     │  │   Database  │  │      Storage        │  │
│  │  - Users    │  │  - Profiles │  │  - Videos bucket    │  │
│  │  - Sessions │  │  - Projects │  │  - RLS policies     │  │
│  │  - Tokens   │  │  - Clips    │  │                     │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

---

## Need Help?

- [Supabase Documentation](https://supabase.com/docs)
- [Next.js Documentation](https://nextjs.org/docs)
- [Supabase Auth Helpers](https://supabase.com/docs/guides/auth/auth-helpers/nextjs)

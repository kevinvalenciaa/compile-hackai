import Link from "next/link";
import { redirect } from "next/navigation";
import { IS_MOCK_MODE } from "@/config/data";
import { Button } from "@/shared/components/ui/button";
import { ArrowRight, Film, Sparkles, Zap } from "lucide-react";

import Image from "next/image";

export default async function HomePage() {
  // In mock mode, redirect directly to dashboard
  if (IS_MOCK_MODE) {
    redirect("/dashboard");
  }

  // Real mode - check auth status
  const { createClient } = await import("@/database/server");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <Image
              src="/compile-logo-white.svg"
              alt="Compile Logo"
              width={26}
              height={26}
              className="shrink-0"
            />
            <h1 className="text-xl font-bold tracking-tight">compile.</h1>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/login">
              <Button variant="ghost">Log in</Button>
            </Link>
            <Link href="/signup">
              <Button>Get started</Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="container mx-auto px-4 py-24">
        <div className="text-center max-w-3xl mx-auto">
          <h2 className="text-5xl font-bold tracking-tight mb-6">
            The First Agentic
            <br />
            <span className="text-primary">Video Editing IDE</span>
          </h2>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl mx-auto">
            Transform video editing from a manual, time-consuming process into a
            script-driven, AI-assisted workflow. Edit your transcript, and watch
            those changes automatically reflect in your video.
          </p>
          <div className="flex items-center justify-center gap-4">
            <Link href="/signup">
              <Button size="lg" className="gap-2">
                Start editing <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>

        {/* Features */}
        <div className="grid md:grid-cols-3 gap-8 mt-24">
          <div className="text-center p-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-primary/10 text-primary mb-4">
              <Film className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-semibold mb-2">
              Script-Driven Editing
            </h3>
            <p className="text-muted-foreground">
              Edit your video by editing the transcript. Delete text to remove
              footage, rearrange to reorder clips.
            </p>
          </div>
          <div className="text-center p-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-primary/10 text-primary mb-4">
              <Sparkles className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-semibold mb-2">AI Agents</h3>
            <p className="text-muted-foreground">
              Use @caption, @broll, @thumbnail, and more to automate repetitive
              editing tasks with AI.
            </p>
          </div>
          <div className="text-center p-6">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-primary/10 text-primary mb-4">
              <Zap className="h-6 w-6" />
            </div>
            <h3 className="text-lg font-semibold mb-2">
              4+ Hours to 30 Minutes
            </h3>
            <p className="text-muted-foreground">
              Reduce the editing bottleneck that prevents creators from posting
              consistently.
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t py-8 mt-24">
        <div className="container mx-auto px-4 text-center text-sm text-muted-foreground">
          <p>Built for HackAI x Stan Hackathon 2026</p>
        </div>
      </footer>
    </div>
  );
}

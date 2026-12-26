import type { Viewport } from 'next'
import { AuthButtons } from '@/features/auth'
import { HeroLottie } from './HeroLottie'
import { AnimatedHero } from './AnimatedHero'
import { AnimatedImage } from './AnimatedImage'
import { WordmarkFooter } from './WordmarkFooter'
import Image from 'next/image'
import Link from 'next/link'

// The page draws into the notch areas itself, so the glow isn't cut off beside them.
export const viewport: Viewport = { viewportFit: 'cover', themeColor: '#0f0f0f' }

export default async function HomePage() {
  return (
    <div id="landing" className="flex min-h-screen flex-col bg-[#0f0f0f]">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:bg-[#0f0f0f]/80">
        {/* On small screens the glow runs behind the header, so its tint fades out instead of ending in a line */}
        <div className="pointer-events-none absolute inset-x-0 top-0 -bottom-10 landscape:-bottom-6 bg-linear-to-b from-[#0f0f0f]/95 from-45% to-transparent lg:hidden" />
        <div className="relative mx-auto flex h-14 max-w-[1200px] items-center justify-between px-page">
          {/* Logo */}
          <Link href="/" className="tap-target flex items-center gap-2">
            <Image
              src="/compile-logo-white.svg"
              alt="compile"
              width={24}
              height={12}
              className="opacity-90"
            />
            <span className="text-[18px] font-semibold tracking-[-0.02em] text-white">
              compile<span className="text-white/30">.</span>
            </span>
          </Link>

          {/* Auth Buttons */}
          <AuthButtons />
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative pt-[env(safe-area-inset-top)]">
        {/* Lottie Background Animation */}
        <HeroLottie />

        <div className="relative z-10 mx-auto max-w-[1200px] px-page pt-32 md:pt-40 max-lg:landscape:pt-20">
          {/* Animated Hero Content */}
          <AnimatedHero />
        </div>

        {/* Product Screenshot - Shifted right */}
        <div className="relative mt-8 lg:-mt-24 overflow-hidden">
          <AnimatedImage />

          {/* Bottom fade - smoother multi-stop gradient. It must stay shorter than the image, or its start is clipped into a hard edge. */}
          <div
            className="absolute bottom-0 left-0 right-0 h-[45%] lg:h-96 pointer-events-none"
            style={{
              background: 'linear-gradient(to top, #0f0f0f 0%, #0f0f0f 10%, rgba(15,15,15,0.95) 25%, rgba(15,15,15,0.7) 50%, rgba(15,15,15,0.3) 75%, transparent 100%)'
            }}
          />
        </div>
      </main>

      <WordmarkFooter />
    </div>
  )
}

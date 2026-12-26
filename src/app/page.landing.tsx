import { AuthButtons } from '@/features/auth'
import { HeroLottie } from './HeroLottie'
import { AnimatedHero } from './AnimatedHero'
import { AnimatedImage } from './AnimatedImage'
import { FeatureCards } from './FeatureCards'
import { CtaBanner } from './CtaBanner'
import { WordmarkFooter } from './WordmarkFooter'
import Image from 'next/image'
import Link from 'next/link'

export default async function HomePage() {
  return (
    <div className="min-h-screen bg-[#0f0f0f]">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-[#0f0f0f]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-6">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2">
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
      <main className="relative">
        {/* Lottie Background Animation */}
        <HeroLottie />

        <div className="relative z-10 mx-auto max-w-[1200px] px-6 pt-32 md:pt-40">
          {/* Animated Hero Content */}
          <AnimatedHero />
        </div>

        {/* Product Screenshot - Shifted right */}
        <div className="relative -mt-16 md:-mt-24 overflow-hidden">
          <AnimatedImage />

          {/* Bottom fade - smoother multi-stop gradient */}
          <div
            className="absolute bottom-0 left-0 right-0 h-96 pointer-events-none"
            style={{
              background: 'linear-gradient(to top, #0f0f0f 0%, #0f0f0f 10%, rgba(15,15,15,0.95) 25%, rgba(15,15,15,0.7) 50%, rgba(15,15,15,0.3) 75%, transparent 100%)'
            }}
          />
        </div>
      </main>

      <FeatureCards />
      <CtaBanner />
      <WordmarkFooter />
    </div>
  )
}

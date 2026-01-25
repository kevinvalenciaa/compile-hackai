import { AuthButtons } from '@/features/auth'
import { GetStartedButton } from './GetStartedButton'
import Image from 'next/image'

export default async function HomePage() {
  return (
    <div className="min-h-screen bg-[#0d0d0f]">
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-[#0d0d0f]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between px-6">
          {/* Logo */}
          <a href="/" className="flex items-center gap-2">
            <Image
              src="/compile-logo-white.svg"
              alt="compile"
              width={18}
              height={9}
              className="opacity-90"
            />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
              compile<span className="text-white/30">.</span>
            </span>
          </a>

          {/* Auth Buttons */}
          <AuthButtons />
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative">
        <div className="mx-auto max-w-[1200px] px-6 pt-32 md:pt-40">
          {/* Hero Content - LEFT ALIGNED like Linear */}
          <div className="max-w-[800px]">
            <h1 className="text-[2.5rem] md:text-[3.25rem] lg:text-[3.75rem] font-bold tracking-[-0.035em] text-white leading-[1.1]">
              compile is a purpose-built tool for editing and creating videos
            </h1>

            <p className="mt-5 text-[1.0625rem] md:text-[1.125rem] leading-[1.65] text-white/50 max-w-[520px]">
              Meet the system for modern video editing.
              <br />
              Streamline scripts, cuts, and exports.
            </p>

            {/* CTA Buttons - Left aligned */}
            <div className="mt-8 flex items-center gap-4">
              <GetStartedButton />
              <a
                href="#features"
                className="group inline-flex items-center gap-1.5 text-[14px] text-white/50 transition-colors duration-200 hover:text-white"
              >
                <span>Watch demo</span>
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="transition-transform duration-200 group-hover:translate-x-0.5"
                >
                  <path d="M5 12h14M12 5l7 7-7 7" />
                </svg>
              </a>
            </div>
          </div>
        </div>

        {/* Product Screenshot - Shifted right */}
        <div className="relative -mt-16 md:-mt-24 overflow-hidden">
          <div className="ml-[10%]" style={{ width: '100%' }}>
            <Image
              src="/mockphoto.png"
              alt="Compile video editing interface"
              width={2400}
              height={1400}
              className="w-full h-auto"
              priority
            />
          </div>

          {/* Bottom fade */}
          <div className="absolute bottom-0 left-0 right-0 h-40 bg-gradient-to-t from-[#0d0d0f] to-transparent pointer-events-none" />
        </div>
      </main>
    </div>
  )
}

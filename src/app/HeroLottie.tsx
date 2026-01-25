'use client'

import { useEffect, useState } from 'react'

export function HeroLottie() {
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  return (
    <div
      className="absolute inset-0 overflow-hidden pointer-events-none transition-opacity duration-1000"
      style={{ opacity: mounted ? 1 : 0 }}
    >
      {/* Static gradient orbs with CSS animations - much more performant */}
      <div
        className="absolute -top-[200px] -right-[200px] w-[800px] h-[800px] rounded-full animate-float-slow"
        style={{
          background: 'radial-gradient(circle, rgba(59, 130, 246, 0.12) 0%, rgba(59, 130, 246, 0.04) 40%, transparent 70%)',
          filter: 'blur(80px)',
          willChange: 'transform',
        }}
      />

      <div
        className="absolute -bottom-[100px] -left-[200px] w-[600px] h-[600px] rounded-full animate-float-slower"
        style={{
          background: 'radial-gradient(circle, rgba(139, 92, 246, 0.1) 0%, rgba(139, 92, 246, 0.03) 40%, transparent 70%)',
          filter: 'blur(60px)',
          willChange: 'transform',
        }}
      />

      <div
        className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[500px] h-[500px] rounded-full animate-pulse-slow"
        style={{
          background: 'radial-gradient(circle, rgba(99, 102, 241, 0.06) 0%, transparent 60%)',
          filter: 'blur(100px)',
          willChange: 'opacity',
        }}
      />

      <style jsx>{`
        @keyframes float-slow {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(30px, 20px) scale(1.05); }
        }
        @keyframes float-slower {
          0%, 100% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-20px, -30px) scale(1.08); }
        }
        @keyframes pulse-slow {
          0%, 100% { opacity: 0.5; transform: translateX(-50%) scale(1); }
          50% { opacity: 0.8; transform: translateX(-50%) scale(1.1); }
        }
        .animate-float-slow {
          animation: float-slow 20s ease-in-out infinite;
        }
        .animate-float-slower {
          animation: float-slower 25s ease-in-out infinite;
        }
        .animate-pulse-slow {
          animation: pulse-slow 18s ease-in-out infinite;
        }
      `}</style>
    </div>
  )
}

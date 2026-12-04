'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'

export type RevealVariant = 'up' | 'down' | 'left' | 'right' | 'zoom-in' | 'zoom-out' | 'pop' | 'fade'

// Wraps content and animates it in when scrolled into view. once={false} also animates it out when it leaves.
export default function Reveal({ children, variant = 'up', delay = 0, once = true, className = '' }: {
  children: ReactNode; variant?: RevealVariant; delay?: number; once?: boolean; className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') { setShown(true); return }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setShown(true); if (once) io.disconnect() }
      else if (!once) setShown(false)
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [once])

  return (
    <div ref={ref} className={`reveal reveal-${variant} ${shown ? 'in' : ''} ${className}`} style={{ transitionDelay: shown ? `${delay}ms` : '0ms' }}>
      {children}
    </div>
  )
}
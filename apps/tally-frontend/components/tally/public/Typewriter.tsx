'use client'
import { useEffect, useState } from 'react'

// Types the text out on every mount (every refresh / first visit). Reserves its final size so the layout never jumps.
export default function Typewriter({ text, speed = 70, startDelay = 500, className = '' }: { text: string; speed?: number; startDelay?: number; className?: string }) {
  const [n, setN] = useState(0)

  useEffect(() => {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(text.length); return }
    let i = 0
    let timer: ReturnType<typeof setTimeout>
    const tick = () => { i += 1; setN(i); if (i < text.length) timer = setTimeout(tick, speed) }
    timer = setTimeout(tick, startDelay)
    return () => clearTimeout(timer)
  }, [text, speed, startDelay])

  return (
    <span className={`relative block ${className}`} aria-label={text}>
      <span className="invisible block" aria-hidden>{text}</span>
      <span className="absolute inset-0 block" aria-hidden>{text.slice(0, n)}<span className="tally-caret" /></span>
    </span>
  )
}
'use client'
import { useEffect, useRef, useState } from 'react'

// Animates a number towards its latest value (re-animates smoothly when live data changes).
export default function CountUp({ value, format = (n: number) => String(Math.round(n)), duration = 1400 }: { value: number; format?: (n: number) => string; duration?: number }) {
  const [v, setV] = useState(0)
  const from = useRef(0)

  useEffect(() => {
    let raf = 0
    const a = from.current
    const start = performance.now()
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3)
      const cur = a + (value - a) * eased
      from.current = cur
      setV(cur)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])

  return <>{format(v)}</>
}
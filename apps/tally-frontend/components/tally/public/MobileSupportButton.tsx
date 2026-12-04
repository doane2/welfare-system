'use client'
import { useEffect, useState } from 'react'
import { Heart } from 'lucide-react'

// Fixed "Support" button (below the desktop breakpoint). Hides itself while "How to Give" is on screen.
export default function MobileSupportButton() {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const el = document.getElementById('give')
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([entry]) => setVisible(!entry.isIntersecting), { threshold: 0.15 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <a
      href="#give"
      className={`tally-glow fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-40 inline-flex items-center gap-2 rounded-full bg-[#247a58] px-5 py-3 text-sm font-semibold text-white shadow-lg transition duration-300 lg:hidden ${visible ? 'scale-100 opacity-100' : 'pointer-events-none scale-50 opacity-0'}`}
    >
      <Heart size={16} /> Support
    </a>
  )
}
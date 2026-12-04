'use client'
import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'

export default function ScrollToTop() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 500)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <button
      type="button"
      aria-label="Back to top"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-40 grid h-11 w-11 place-items-center rounded-full border border-[#d9a441] bg-white text-[#247a58] shadow-lg transition duration-300 hover:scale-110 lg:left-auto lg:right-6 ${show ? 'scale-100 opacity-100' : 'pointer-events-none scale-50 opacity-0'}`}
    >
      <ArrowUp size={18} />
    </button>
  )
}
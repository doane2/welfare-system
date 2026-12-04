'use client'
import { createContext, useContext, useEffect, useState } from 'react'
import { getProfile } from './tallyApi'

const Ctx = createContext<any>(null)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const clear = () => {
    localStorage.removeItem('tally_token')
    localStorage.removeItem('tally_user')
    setUser(null)
  }

  useEffect(() => {
    ;(async () => {
      const token = localStorage.getItem('tally_token')
      if (!token) { setLoading(false); return }
      try {
        const { data } = await getProfile()
        localStorage.setItem('tally_user', JSON.stringify(data.user))
        setUser(data.user)
      } catch (e: any) {
        if (e?.response?.status === 401) clear()
        else {
          try { setUser(JSON.parse(localStorage.getItem('tally_user') || 'null')) } catch {}
        }
      }
      setLoading(false)
    })()
  }, [])

  const signIn = (token: string, userData: any) => {
    localStorage.setItem('tally_token', token)
    localStorage.setItem('tally_user', JSON.stringify(userData))
    setUser(userData)
    window.location.href = '/admin'
  }

  const signOut = () => {
    clear()
    window.location.href = '/admin/login'
  }

  // Sign out after 30 minutes without activity. Checked every 30s, so it also fires after a laptop wakes up.
  useEffect(() => {
    if (!user) return
    const LIMIT = 30 * 60 * 1000
    const KEY = 'tally_last_active'
    let lastWrite = 0
    const touch = () => {
      const n = Date.now()
      if (n - lastWrite > 5000) { lastWrite = n; localStorage.setItem(KEY, String(n)) }
    }
    touch()
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart']
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const timer = setInterval(() => {
      const last = Number(localStorage.getItem(KEY) || Date.now())
      if (Date.now() - last > LIMIT) signOut()
    }, 30000)
    return () => { events.forEach((e) => window.removeEventListener(e, touch)); clearInterval(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  return <Ctx.Provider value={{ user, loading, signIn, signOut }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
'use client'
import { useEffect, useState } from 'react'
import Navbar from '../components/tally/public/Navbar'
import Hero from '../components/tally/public/Hero'
import LiveProgress from '../components/tally/public/LiveProgress'
import AboutMission from '../components/tally/public/AboutMission'
import WhyItMatters from '../components/tally/public/WhyItMatters'
import Sponsorship from '../components/tally/public/Sponsorship'
import DepartmentTargets from '../components/tally/public/DepartmentTargets'
import Challenge35 from '../components/tally/public/Challenge35'
import Scripture from '../components/tally/public/Scripture'
import HowToContribute from '../components/tally/public/HowToContribute'
import Faq from '../components/tally/public/Faq'
import WeeklyUpdates from '../components/tally/public/WeeklyUpdates'
import ContactFooter from '../components/tally/public/ContactFooter'
import MobileSupportButton from '../components/tally/public/MobileSupportButton'
import ScrollToTop from '../components/tally/public/ScrollToTop'
import { getPublicSummary } from '../lib/tallyApi'
import type { PublicSummary } from '../lib/tallySite'

export default function Home() {
  const [data, setData] = useState<PublicSummary | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let on = true
    const load = () =>
      getPublicSummary()
        .then((r) => { if (on) { setData(r.data); setFailed(false) } })
        .catch(() => { if (on) setFailed(true) })
    load()
    const t = setInterval(load, 30000)
    return () => { on = false; clearInterval(t) }
  }, [])

  return (
    <>
      <Navbar />
      <main>
        <Hero data={data} failed={failed} />
        <LiveProgress data={data} failed={failed} />
        <AboutMission />
        <WhyItMatters />
        <Sponsorship data={data} />
        <DepartmentTargets data={data} />
        <Challenge35 data={data} />
        <Scripture />
        <HowToContribute data={data} />
        <WeeklyUpdates />
        <Faq data={data} />
      </main>
      <ContactFooter data={data} />
      <MobileSupportButton />
      <ScrollToTop />
    </>
  )
}
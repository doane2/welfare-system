'use client'
import { useState } from 'react'
import Reveal from '../../../components/tally/public/Reveal'
import PledgeForm from '../../../components/tally/admin/PledgeForm'
import PledgeTable from '../../../components/tally/admin/PledgeTable'
import { btnPrimary } from '../../../components/tally/ui'

export default function PledgesPage() {
  const [creating, setCreating] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  return (
    <div className="space-y-6">
      <Reveal variant="down">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Pledges</h1>
            <p className="text-sm text-gray-500">Promises are tracked separately. Only real, counted payments linked to a pledge show as paid.</p>
          </div>
          <button className={btnPrimary} onClick={() => setCreating(true)}>New pledge</button>
        </div>
      </Reveal>
      <PledgeTable refreshKey={refreshKey} />
      {creating && <PledgeForm onClose={() => setCreating(false)} onSaved={() => { setCreating(false); setRefreshKey((k) => k + 1) }} />}
    </div>
  )
}
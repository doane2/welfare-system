'use client'
import { useState } from 'react'
import { useAuth } from '../../../lib/tallyAuth'
import ContributionForm from '../../../components/tally/admin/ContributionForm'
import ContributionTable from '../../../components/tally/admin/ContributionTable'

export default function ContributionsPage() {
  const { user } = useAuth()
  const [refreshKey, setRefreshKey] = useState(0)
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Contributions</h1>
        <p className="text-sm text-gray-500">Record verified M-Pesa payments sent to PayBill 856121, account Panel-26. Each M-Pesa code can be recorded once.</p>
      </div>
      <ContributionForm onSaved={() => setRefreshKey((k) => k + 1)} />
      <ContributionTable refreshKey={refreshKey} isPrimary={!!user?.isPrimary} />
    </div>
  )
}
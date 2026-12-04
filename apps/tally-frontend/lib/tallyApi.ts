import axios from 'axios'

// Same-origin calls; next.config.mjs rewrites /api/tally/* to the Tally backend.
const api = axios.create({ baseURL: '/api/tally', headers: { 'Content-Type': 'application/json' } })

const NO_REDIRECT = ['/auth/login', '/auth/verify-otp', '/auth/accept-invite']

api.interceptors.request.use((cfg) => {
  if (typeof window !== 'undefined') {
    const t = localStorage.getItem('tally_token')
    if (t) cfg.headers.Authorization = `Bearer ${t}`
  }
  return cfg
})

api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (typeof window !== 'undefined' && error.response?.status === 401) {
      const url = String(error.config?.url || '')
      if (!NO_REDIRECT.some((p) => url.startsWith(p))) {
        localStorage.removeItem('tally_token')
        localStorage.removeItem('tally_user')
        if (!window.location.pathname.startsWith('/admin/login')) window.location.href = '/admin/login'
      }
    }
    return Promise.reject(error)
  }
)

export const errMsg = (e: any, fallback = 'Something went wrong. Please try again.') => e?.response?.data?.message || fallback

// Auth
export const login = (email: string, password: string) => api.post('/auth/login', { email, password })
export const verifyOtp = (email: string, otp: string) => api.post('/auth/verify-otp', { email, otp })
export const acceptInvite = (data: { token: string; tempPassword: string; newPassword: string }) => api.post('/auth/accept-invite', data)
export const getProfile = () => api.get('/auth/profile')
export const changePassword = (currentPassword: string, newPassword: string) => api.put('/auth/change-password', { currentPassword, newPassword })

// Administrators (primary only)
export const getAdmins = () => api.get('/admins')
export const createAdmin = (data: any) => api.post('/admins', data)
export const updateAdmin = (id: string, data: any) => api.patch(`/admins/${id}`, data)
export const deactivateAdmin = (id: string) => api.post(`/admins/${id}/deactivate`)
export const reactivateAdmin = (id: string) => api.post(`/admins/${id}/reactivate`)
export const resetAdminCredentials = (id: string) => api.post(`/admins/${id}/reset-credentials`)
export const deleteAdmin = (id: string) => api.delete(`/admins/${id}`)

// Audit log
export const getAuditLogs = (params?: any) => api.get('/audit-logs', { params })

export default api
// Contributions (Phase 2)
export const getContributions = (params?: any) => api.get('/contributions', { params })
export const checkTransactionCode = (code: string) => api.get(`/contributions/check-code/${encodeURIComponent(code)}`)
export const createContribution = (data: any) => api.post('/contributions', data)
export const updateContribution = (id: string, data: any) => api.patch(`/contributions/${id}`, data)
export const voidContribution = (id: string, reason: string) => api.post(`/contributions/${id}/void`, { reason })
export const restoreContribution = (id: string) => api.post(`/contributions/${id}/restore`)

// Dashboard + public tally (Phase 2)
export const getOverview = () => api.get('/dashboard/overview')
export const getPublicSummary = () => api.get('/public/summary')
// Phase 4: departments, sponsorship portions, pledges
export const getDepartmentSummary = () => api.get('/departments/summary')
export const getUnallocated = (params?: any) => api.get('/departments/unallocated', { params })
export const assignDepartment = (contributionIds: string[], department: string) => api.post('/departments/assign', { contributionIds, department })

export const getSponsorshipUnits = () => api.get('/sponsorship/units')
export const getSponsorshipAvailable = (q?: string) => api.get('/sponsorship/available', { params: { q: q || undefined } })
export const allocateToUnit = (data: { contributionId: string; unitId: string; amount: string }) => api.post('/sponsorship/allocate', data)
export const removeAllocation = (id: string) => api.delete(`/sponsorship/allocations/${id}`)
export const updateSponsorshipUnit = (id: string, data: any) => api.patch(`/sponsorship/units/${id}`, data)

export const getPledges = (params?: any) => api.get('/pledges', { params })
export const getLinkablePayments = (q?: string) => api.get('/pledges/linkable', { params: { q: q || undefined } })
export const createPledge = (data: any) => api.post('/pledges', data)
export const getPledge = (id: string) => api.get(`/pledges/${id}`)
export const updatePledge = (id: string, data: any) => api.patch(`/pledges/${id}`, data)
export const cancelPledge = (id: string) => api.post(`/pledges/${id}/cancel`)
export const reopenPledge = (id: string) => api.post(`/pledges/${id}/reopen`)
export const linkPledgePayment = (id: string, contributionId: string) => api.post(`/pledges/${id}/link`, { contributionId })
export const unlinkPledgePayment = (id: string, contributionId: string) => api.post(`/pledges/${id}/unlink`, { contributionId })

// Phase 5: dashboard charts
export const getDashboardCharts = () => api.get('/dashboard/charts')

// Phase 6: statement import
export const uploadStatement = (file: File, password: string) => {
  const fd = new FormData()
  if (password) fd.append('password', password)
  fd.append('file', file)
  return api.post('/import/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 })
}
export const getImportBatches = () => api.get('/import/batches')
export const getImportBatch = (id: string, params?: any) => api.get(`/import/batches/${id}`, { params })
export const commitImport = (id: string) => api.post(`/import/batches/${id}/commit`)
export const discardImport = (id: string) => api.post(`/import/batches/${id}/discard`)

// Phase 7: weekly reports, updates, inquiries, payment claims
export const getReports = () => api.get('/reports')
export const generateReport = (data: any) => api.post('/reports/generate', data)
export const downloadReportPdf = (id: string, audience: 'admin' | 'public') => api.get(`/reports/${id}/pdf`, { params: { audience }, responseType: 'blob' })

export const getUpdates = () => api.get('/updates')
export const createUpdate = (data: any) => api.post('/updates', data)
export const updateUpdate = (id: string, data: any) => api.patch(`/updates/${id}`, data)
export const deleteUpdate = (id: string) => api.delete(`/updates/${id}`)

export const getInquiries = (params?: any) => api.get('/inquiries', { params })
export const setInquiryStatus = (id: string, status: string) => api.patch(`/inquiries/${id}`, { status })
export const deleteInquiry = (id: string) => api.delete(`/inquiries/${id}`)

export const getVerificationRequests = (params?: any) => api.get('/verification', { params })
export const matchVerification = (id: string, data?: any) => api.post(`/verification/${id}/match`, data || {})
export const rejectVerification = (id: string, reason: string) => api.post(`/verification/${id}/reject`, { reason })
export const reopenVerification = (id: string) => api.post(`/verification/${id}/reopen`)

export const getPublicUpdates = () => api.get('/public/updates')
export const submitInquiry = (data: any) => api.post('/public/inquiries', data)
export const submitPaymentDetails = (data: any) => api.post('/public/verification', data)
export const autoMatchVerification = () => api.post('/verification/auto-match')
export const bulkRejectVerification = (data: { reason: string; ids?: string[]; olderThanDays?: number }) => api.post('/verification/bulk-reject', data)
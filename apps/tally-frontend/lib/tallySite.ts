// Single place for portal-wide constants and the public summary type.
export const HERO_IMAGE = '/images/hero.jpeg'
export const LOGO_SRC = '/brand/crater-logo.png'
export const FALLBACK_PAYBILL = '856121'
export const FALLBACK_ACCOUNT = 'Panel-26'
export const FALLBACK_TARGET = 956000
export const FALLBACK_MILESTONE_AMOUNT = 334600

// Optional faint section backgrounds. Drop a file with the exact name into public/images and it appears.
export const SECTION_BG = {
  progress: '/images/progress.jpg',
  about: '/images/about.jpg',
  why: '/images/why.jpg',
  sponsorship: '/images/sponsorship.jpg',
  departments: '/images/departments.jpg',
  challenge: '/images/challenge.jpg',
  scripture: '/images/scripture.jpg',
  give: '/images/give.jpg',
  faq: '/images/faq.jpg',
  updates: '/images/updates.jpg',
  contact: '/images/contact.jpg',
}

export const DEPARTMENT_FALLBACK = [
  { key: 'MEN', label: 'Men', target: 400000 },
  { key: 'WOMEN', label: 'Women', target: 250000 },
  { key: 'CHILDREN', label: 'Children', target: 50000 },
  { key: 'YOUTH', label: 'Youth', target: 256000 },
]

export type DepartmentProgress = { key: string; label: string; target: number; raised: number; percent: number }
export type Portion = { number: number; screen: number; target: number; raised: number; percent: number; adopted: boolean }

export type PublicSummary = {
  campaignName: string
  target: number
  collected: number
  remaining: number
  percent: number
  overTarget: boolean
  contributorCount: number
  milestone: { percent: number; amount: number; reached: boolean; remaining: number; deadline: string | null }
  lastUpdated: string | null
  paybill: string
  accountReference: string
  departments?: DepartmentProgress[]
  unallocated?: number
  portions?: Portion[]
  portionsAdopted?: number
}
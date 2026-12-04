export const CATEGORIES = [
  { value: 'GENERAL', label: 'General contribution' },
  { value: 'ADOPT_SECTION', label: 'Adopt a section' },
  { value: 'ADOPT_SCREEN', label: 'Adopt a screen' },
  { value: 'FIFTY_PERSON_CHALLENGE', label: '50-person challenge' },
  { value: 'HUNDRED_PERSON_CHALLENGE', label: '100-person challenge' },
  { value: 'INDIVIDUAL_GROUP', label: 'Individual / group giving' },
]

export const DEPARTMENTS = [
  { value: 'MEN', label: 'Men' },
  { value: 'WOMEN', label: 'Women' },
  { value: 'CHILDREN', label: 'Children' },
  { value: 'YOUTH', label: 'Youth' },
  { value: 'UNALLOCATED', label: 'Not specified' },
]

export const labelOf = (list: { value: string; label: string }[], v: string) => list.find((x) => x.value === v)?.label || v
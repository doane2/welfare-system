'use client';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'sw';
// English text is the key. Anything missing here simply shows in English. Have a Swahili speaker at the church review these.
const SW: Record<string, string> = {
  'Administration': 'Utawala', 'Prayer cells': 'Vikundi vya maombi', 'Members': 'Wanachama', 'Import register': 'Pakia daftari', 'Payments': 'Malipo',
  'Governance': 'Utawala wa kanisa', 'Committees': 'Kamati', 'Agendas': 'Ajenda', 'My cell': 'Kikundi changu', 'Contributions': 'Michango', 'Attendance': 'Mahudhurio',
  'Dashboard': 'Dashibodi', 'Reports': 'Ripoti', 'Departments': 'Idara', 'Budgets': 'Bajeti', 'Meetings': 'Mikutano', 'Church portal': 'Tovuti ya kanisa',
  'Events and records': 'Matukio na kumbukumbu', 'Calendar and tasks': 'Kalenda na kazi', 'Announcements': 'Matangazo', 'Sign in': 'Ingia', 'Sign out': 'Toka',
  'More': 'Zaidi', 'Offline': 'Nje ya mtandao', 'Privacy centre': 'Kituo cha faragha', 'Duty rosters': 'Ratiba za huduma', 'Venue booking': 'Kuhifadhi ukumbi',
  'Nominations': 'Uteuzi', 'Pastoral care': 'Huduma ya kichungaji', 'Quick attendance': 'Mahudhurio ya haraka', 'Privacy requests': 'Maombi ya faragha',
  'Transfers': 'Uhamisho', 'Milestones': 'Hatua za imani', 'Broadcast SMS': 'Ujumbe wa SMS', 'Reconcile statement': 'Linganisha taarifa', 'Bulk import': 'Pakia wanachama',
  'Save': 'Hifadhi', 'Saved': 'Imehifadhiwa', 'Cancel': 'Ghairi', 'Confirm': 'Thibitisha', 'Accept': 'Kubali', 'Decline': 'Kataa', 'Download': 'Pakua', 'Send': 'Tuma',
  'Status': 'Hali', 'Date': 'Tarehe', 'Reason': 'Sababu', 'Member': 'Mwanachama', 'Notes': 'Maelezo', 'Title': 'Kichwa', 'Type': 'Aina', 'Actions': 'Vitendo',
  'Valid': 'Halali', 'No longer valid': 'Si halali tena', 'Not recognised': 'Haijatambuliwa', 'Document check': 'Kuthibitisha hati',
  'My data and privacy': 'Taarifa zangu na faragha', 'Keep my membership record': 'Hifadhi rekodi yangu ya uanachama', 'Send me notices': 'Nitumie arifa',
  'Contact me for follow-up': 'Nitafutwe kwa ufuatiliaji', 'Language': 'Lugha', 'SMS only (no email)': 'SMS pekee (bila barua pepe)', 'New request': 'Ombi jipya',
  'My duties': 'Majukumu yangu', 'Programme': 'Programu', 'Insights': 'Takwimu', 'Confirm duty': 'Thibitisha jukumu', 'Venue and resource booking': 'Kuhifadhi ukumbi na vifaa',
  'Book': 'Hifadhi', 'Previous week': 'Wiki iliyopita', 'Next week': 'Wiki ijayo', 'Message in English': 'Ujumbe kwa Kiingereza', 'Message in Swahili': 'Ujumbe kwa Kiswahili',
  'Everyone': 'Wote', 'One prayer cell': 'Kikundi kimoja', 'Cases': 'Kesi', 'Access list': 'Orodha ya ufikiaji', 'Saved on this phone.': 'Imehifadhiwa kwenye simu hii.',
  'Waiting to send': 'Inasubiri kutumwa', 'Sync now': 'Tuma sasa', 'Present': 'Yupo', 'Select all': 'Chagua wote', 'Save attendance': 'Hifadhi mahudhurio',
};
type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (s: string) => string };
const C = createContext<Ctx>({ lang: 'en', setLang: () => {}, t: (s) => s });
export const useT = () => useContext(C);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setL] = useState<Lang>('en');
  useEffect(() => { try { if (localStorage.getItem('eco.lang') === 'sw') setL('sw'); } catch {} }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => { setL(l); try { localStorage.setItem('eco.lang', l); } catch {} };
  const t = (s: string) => (lang === 'sw' ? SW[s] ?? s : s);
  return <C.Provider value={{ lang, setLang, t }}>{children}</C.Provider>;
}

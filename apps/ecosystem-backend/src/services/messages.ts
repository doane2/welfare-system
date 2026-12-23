export type Lang = 'en' | 'sw';
const T: Record<string, Record<Lang, string>> = {
  receipt: { en: 'Crater SDA: received KES {amount} for {cell}. Receipt {receipt}.', sw: 'Crater SDA: tumepokea KES {amount} kwa {cell}. Risiti namba {receipt}.' },
  duty_assigned: { en: 'Crater SDA: you are rostered for {duty} on {date}. Please confirm in the portal or tell the Clerk.', sw: 'Crater SDA: umepangiwa {duty} tarehe {date}. Tafadhali thibitisha kwenye mfumo au mjulishe Karani.' },
  duty_reminder: { en: 'Crater SDA reminder: you are on {duty} duty on {date}.', sw: 'Ukumbusho wa Crater SDA: una jukumu la {duty} tarehe {date}.' },
  request_update: { en: 'Crater SDA: your privacy request ({type}) is now {status}. Open the Privacy centre for the reply.', sw: 'Crater SDA: ombi lako la faragha ({type}) sasa {status}. Fungua Kituo cha faragha kuona jibu.' },
  transfer_update: { en: 'Crater SDA: your transfer request {ref} is now {status}.', sw: 'Crater SDA: ombi lako la uhamisho {ref} sasa {status}.' },
  broadcast: { en: '{text}', sw: '{text}' },
  birthday: { en: 'Happy birthday, {name}! All of us at Crater SDA Church celebrate you today and thank God for your life. May He bless you with good health, joy and peace in the year ahead. The Lord bless you and keep you.', sw: 'Heri ya siku ya kuzaliwa, {name}! Sisi sote katika Kanisa la Crater SDA tunakusherehekea leo na kumshukuru Mungu kwa maisha yako. Akujalie afya njema, furaha na amani katika mwaka ujao. Bwana akubariki na kukulinda.' },
  baptism_anniv: { en: 'Blessed baptism anniversary, {name}! Today marks {years} {unit} since you gave your life to Jesus in baptism. Crater SDA Church thanks God for your journey of faith. Keep walking with Him.', sw: 'Heri ya kumbukumbu ya ubatizo, {name}! Leo ni {unitSw} {years} tangu ulipompa Yesu maisha yako kwa ubatizo. Kanisa la Crater SDA linamshukuru Mungu kwa safari yako ya imani. Endelea kutembea naye.' },
  membership_anniv: { en: 'Happy membership anniversary, {name}! Today marks {years} {unit} since you joined the Crater SDA Church family. Thank you for being part of us. God bless you.', sw: 'Heri ya kumbukumbu ya uanachama, {name}! Leo ni {unitSw} {years} tangu ujiunge na familia ya Kanisa la Crater SDA. Asante kwa kuwa nasi. Mungu akubariki.' },
};
const WORDS: Record<string, string> = {
  completed: 'limekamilika', rejected: 'limekataliwa', 'in progress': 'linashughulikiwa', approved: 'limeidhinishwa', cancelled: 'limefutwa',
  access: 'kuona taarifa zangu', correction: 'kurekebisha', erasure: 'kufuta', restriction: 'kuzuia matumizi', 'withdraw consent': 'kuondoa idhini',
};
export const t = (lang: Lang, key: string, vars: Record<string, string | number> = {}) =>
  (T[key]?.[lang] ?? T[key]?.en ?? key).replace(/\{(\w+)\}/g, (_, k) => {
    const v = String(vars[k] ?? '');
    return lang === 'sw' ? WORDS[v.toLowerCase()] ?? v : v;
  });
export const niceDay = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

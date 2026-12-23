import RoleDash from '../../components/RoleDash';
import ServiceSummary from '../../components/ServiceSummary';
import ClerkAgendaPanel from '../../components/governance/ClerkAgendaPanel';
import { CouncilInbox } from '../../components/governance/Councils';

export default function Page() {
  return <><ServiceSummary kind="leader" /><ClerkAgendaPanel /><CouncilInbox /><RoleDash focus={['governance', 'membership', 'cells']} title="Church Clerk overview" subtitle="Meetings, agenda items, resolutions, members and prayer cells."
    actions={[
      { href: '/clerk/members', label: 'Members', icon: 'users' }, { href: '/clerk/prayer-cells', label: 'Prayer cells', icon: 'cell' },
      { href: '/meetings', label: 'Meetings', icon: 'calendar' }, { href: '/clerk/governance', label: 'Governance', icon: 'scale' },
      { href: '/records', label: 'Events', icon: 'book' }, { href: '/hub', label: 'Calendar', icon: 'calendar' },
      { href: '/admin/admins', label: 'Offices', icon: 'key' },
    ]} /></>;
}
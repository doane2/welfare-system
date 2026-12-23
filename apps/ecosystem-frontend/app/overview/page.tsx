import RoleDash from '../../components/RoleDash';

export default function Page() {
  return <RoleDash focus={['governance']} title="My overview" subtitle="Agenda items, meetings and resolutions for your committees and department."
    actions={[
      { href: '/governance', label: 'Agendas', icon: 'file' }, { href: '/meetings', label: 'Meetings', icon: 'calendar' },
      { href: '/departments', label: 'Departments', icon: 'building' },
    ]} />;
}
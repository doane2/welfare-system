import RoleDash from '../../components/RoleDash';

export default function Page() {
  return <RoleDash focus={['membership', 'cells', 'governance', 'finance']} title="Church overview" subtitle="Membership, prayer cells, governance and finance at a glance."
    actions={[
      { href: '/admin/admins', label: 'Offices', icon: 'key' }, { href: '/departments', label: 'Departments', icon: 'building' },
      { href: '/meetings', label: 'Meetings', icon: 'calendar' }, { href: '/announcements', label: 'Announcements', icon: 'bell' },
    ]} />;
}
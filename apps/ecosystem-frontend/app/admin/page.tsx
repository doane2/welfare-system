import RoleDash from '../../components/RoleDash';

export default function Page() {
  return <RoleDash focus={['system']} title="System overview" subtitle="Accounts, office seats, delivery health and audit activity."
    actions={[{ href: '/admin/admins', label: 'Offices and admins', icon: 'key' }, { href: '/admin/system', label: 'System and audit', icon: 'gear' }]} />;
}
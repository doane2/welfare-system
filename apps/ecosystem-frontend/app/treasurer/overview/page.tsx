import RoleDash from '../../../components/RoleDash';

export default function Page() {
  return <RoleDash focus={['finance']} title="Finance overview" subtitle="Budgets, requests, disbursements and unmatched payments."
    actions={[
      { href: '/treasurer/finance', label: 'Church books', icon: 'book' }, { href: '/treasurer', label: 'Payments', icon: 'wallet' }, { href: '/treasury', label: 'Budgets', icon: 'chart' },
      { href: '/treasurer/harambees', label: 'Harambee giving', icon: 'heart' },
      { href: '/treasurer/reconcile', label: 'Reconcile', icon: 'check' },
    ]} />;
}
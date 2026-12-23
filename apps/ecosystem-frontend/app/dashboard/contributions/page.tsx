'use client';
import PayBox from '../../../components/PayBox';
import GivingHistory from '../../../components/GivingHistory';

export default function MyGiving() {
  return (
    <div className="rd">
      <div className="gx-hero"><h2>Give and statements</h2><p>Give by M-Pesa, record a payment you have made, and download your statements.</p></div>
      <PayBox onPaid={() => {}} />
      <GivingHistory />
    </div>
  );
}

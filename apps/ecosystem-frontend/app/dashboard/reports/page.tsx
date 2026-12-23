'use client';
import MemberReports from '../../../components/MemberReports';

export default function Page() {
  return (
    <div className="rd">
      <div className="gx-hero"><h2>Cell reports</h2><p>Published reports for your prayer cell, with progress and balances.</p></div>
      <MemberReports />
    </div>
  );
}
'use client';
import { useState } from 'react';
import ImportBox from '../../../components/ImportBox';

export default function Page() {
  const [consent, setConsent] = useState(false);
  return (
    <>
      <p>The file needs Name and Phone headings, and may have Prayer Cell.</p>
      <label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> The church holds these members’ consent</label>
      <ImportBox path="/imports/members" title="Import the member register" extra={{ consent }} />
    </>
  );
}
import { redirect } from 'next/navigation';

// The old importer did not apply the phone, email and name uniqueness rules. The bulk importer does.
export default function Page() {
  redirect('/clerk/bulk-import');
}
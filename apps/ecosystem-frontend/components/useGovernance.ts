'use client';
import { useEffect, useState } from 'react';
import { call } from '../lib/api';

export function useGovernance() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');

  async function run(task: () => Promise<any>) {
    setError('');
    try {
      const result = await task();
      if (result?.temporaryPassword) alert(`Temporary password, shown once: ${result.temporaryPassword}`);
    } catch (e) { setError((e as Error).message); }
    try { setData(await call('/governance/overview')); } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { run(async () => {}); }, []);

  // Submits a form to the API, then clears it.
  const send = (path: string, extra: object = {}) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    run(async () => {
      const result = await call(`/governance/${path}`, { ...Object.fromEntries(new FormData(form)), ...extra });
      form.reset();
      return result;
    });
  };
  return { data, error, run, send };
}

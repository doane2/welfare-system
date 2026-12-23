'use client';
import { useEffect, useState } from 'react';
import { call } from '../lib/api';

export function useLoad(path: string) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  async function run(task?: () => Promise<any>) {
    setError('');
    try { await task?.(); } catch (e) { setError((e as Error).message); }
    try { setData(await call(path)); } catch (e) { setError((e as Error).message); }
  }
  useEffect(() => { run(); }, []);
  const send = (to: string, extra: object = {}) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    run(async () => { await call(to, { ...Object.fromEntries(new FormData(form)), ...extra }); form.reset(); });
  };
  return { data, error, run, send };
}
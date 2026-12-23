'use client';
import { useEffect } from 'react';
import './button-feedback.css';

const BUTTONS = 'button, input[type=submit], [role=button], a.dx-btn, a.gx-btn, .rd-actions a';
// first word of the label: [shown while working, tooltip]
const VERBS: Record<string, [string, string]> = {
  download: ['Downloading', 'Saves a file to your device'], add: ['Adding', 'Adds a new entry'], save: ['Saving', 'Saves your changes'],
  approve: ['Approving', 'Approves this item'], confirm: ['Confirming', 'Confirms this entry'], check: ['Checking', 'Checks without posting anything'],
  send: ['Sending', 'Sends this now'], publish: ['Publishing', 'Makes this visible to others'], create: ['Creating', 'Creates a new record'],
  import: ['Importing', 'Brings these rows into the system'], record: ['Recording', 'Records this entry'], remove: ['Removing', 'Removes this item'],
  delete: ['Deleting', 'Deletes this item'], void: ['Voiding', 'Cancels this entry and keeps its history'], reject: ['Rejecting', 'Rejects this item'],
  submit: ['Submitting', 'Sends this for review'], upload: ['Uploading', 'Attaches a file'], cancel: ['Cancelling', 'Cancels'],
  close: ['Closing', 'Closes'], archive: ['Archiving', 'Moves this to the archive'], restore: ['Restoring', 'Brings this back'],
  refresh: ['Refreshing', 'Loads the latest figures'], sign: ['Signing in', 'Signs you in'], recommend: ['Recommending', 'Recommends this for approval'],
  retire: ['Retiring', 'Ends this service and keeps history'], edit: ['Saving', 'Changes this item'], open: ['Opening', 'Opens this item'],
};
const nameOf = (el: HTMLElement) => (el.getAttribute('aria-label') || el.textContent || (el as HTMLInputElement).value || '').trim().replace(/\s+/g, ' ');
const verbOf = (name: string) => (/pdf|receipt|voucher/i.test(name) ? VERBS.download : VERBS[name.split(' ')[0].toLowerCase()]);

export default function ButtonFeedback() {
  useEffect(() => {
    let last: HTMLElement | null = null, at = 0;
    const pending = new Map<HTMLElement, number>();
    const find = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>(BUTTONS) ?? null;

    const click = (e: Event) => {
      const el = find(e);
      if (!el) return;
      if (el.dataset.busy) { e.preventDefault(); e.stopPropagation(); return; } // no double submits
      last = el; at = Date.now();
    };
    const tip = (e: Event) => {
      const el = find(e);
      if (!el || (el.title && el.title !== el.dataset.tip)) return; // keep hand-written tooltips
      const name = nameOf(el);
      if (!name) return;
      const hint = verbOf(name)?.[1];
      el.title = el.dataset.tip = hint ? `${name}: ${hint.toLowerCase()}` : name;
    };

    const start = (el: HTMLElement) => {
      if (!pending.has(el) && !el.dataset.busy) {
        const style = getComputedStyle(el);
        el.style.setProperty('--bf-size', style.fontSize);
        el.style.minWidth = `${el.offsetWidth}px`;
        el.dataset.busy = `${verbOf(nameOf(el))?.[0] ?? 'Working'}...`;
        el.setAttribute('aria-busy', 'true');
      }
      pending.set(el, (pending.get(el) ?? 0) + 1);
    };
    const finish = (el: HTMLElement, ok: boolean) => {
      pending.set(el, (pending.get(el) ?? 1) - 1);
      setTimeout(() => {
        if ((pending.get(el) ?? 0) > 0 || !el.dataset.busy) return;
        pending.delete(el);
        delete el.dataset.busy;
        el.removeAttribute('aria-busy');
        el.style.minWidth = '';
        el.dataset.done = ok ? 'ok' : 'bad';
        setTimeout(() => delete el.dataset.done, 1200);
      }, 150);
    };

    const realFetch = window.fetch, realConfirm = window.confirm, realPrompt = window.prompt;
    window.confirm = (m) => { const r = realConfirm.call(window, m); at = Date.now(); return r; };
    window.prompt = (m, d) => { const r = realPrompt.call(window, m, d); at = Date.now(); return r; };
    window.fetch = async (...args) => {
      // only requests that start right after a click belong to a button; background refreshes are ignored
      const el = last && last.isConnected && (Date.now() - at < 400 || pending.has(last)) && !last.matches('a') ? last : null;
      if (!el) return realFetch.apply(window, args);
      start(el);
      let ok = false;
      try {
        const res = await realFetch.apply(window, args);
        ok = res.ok;
        if (res.headers.get('content-type')?.includes('application/pdf')) await res.clone().blob();
        return res;
      } finally { finish(el, ok); }
    };

    document.addEventListener('click', click, true);
    document.addEventListener('mouseover', tip);
    document.addEventListener('focusin', tip);
    return () => {
      window.fetch = realFetch; window.confirm = realConfirm; window.prompt = realPrompt;
      document.removeEventListener('click', click, true);
      document.removeEventListener('mouseover', tip);
      document.removeEventListener('focusin', tip);
    };
  }, []);
  return null;
}
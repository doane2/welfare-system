import { syncBoard } from './board.lib';
import { syncBudgetAgendas } from './hooks';
import { attachApproved } from './agenda.flow';
import { archiveStaleCouncils } from '../departments/councils.routes';
import './reminders.jobs';

const run = async () => {
  await syncBoard().catch((e) => console.error('[board sync]', e?.message));
  await attachApproved().catch((e) => console.error('[agenda attach]', e?.message));
  await archiveStaleCouncils().catch((e) => console.error('[councils]', e?.message));
  await syncBudgetAgendas(true).catch((e) => console.error('[budget sync]', e?.message));
};
setTimeout(run, 15_000).unref();
setInterval(run, 60_000).unref();
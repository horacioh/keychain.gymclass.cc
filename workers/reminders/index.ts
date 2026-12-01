import type { ExportedHandler } from '@cloudflare/workers-types';
import type { Env } from '../../functions/lib/http';
import { sendDueReservationReminders } from '../../functions/lib/reservation-renewal';

export default {
  async scheduled(controller, env) {
    const { sent, failed } = await sendDueReservationReminders(env, env.STOREFRONT_ORIGIN, Math.floor(controller.scheduledTime / 1000));
    console.info(`[reservation-reminders] ${sent} sent, ${failed} failed`);
    if (failed) throw new Error('Some reservation reminders could not be delivered.');
  },
} satisfies ExportedHandler<Env & { STOREFRONT_ORIGIN: string }>;

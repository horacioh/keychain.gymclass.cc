import { assign, fromPromise, setup } from 'xstate';

type Payload = Record<string, unknown>;
type Submit = (payload: Payload, key: string) => Promise<void>;

export function reservationSubmitMachine(submit: Submit, createKey = () => crypto.randomUUID()) {
  return setup({
    types: {
      context: {} as { key: string | null; payload: Payload; error: string | null },
      events: {} as { type: 'SUBMIT'; payload: Payload } | { type: 'EDIT' },
    },
    actors: {
      sendReservation: fromPromise<void, { payload: Payload; key: string }>(({ input }) => submit(input.payload, input.key)),
    },
    actions: {
      prepare: assign(({ context, event }) => event.type === 'SUBMIT'
        ? { key: context.key ?? createKey(), payload: event.payload, error: null } : {}),
      reset: assign({ key: null, payload: {}, error: null }),
    },
  }).createMachine({
    initial: 'editing',
    context: { key: null, payload: {}, error: null },
    states: {
      editing: { on: { SUBMIT: { target: 'submitting', actions: 'prepare' } } },
      submitting: {
        invoke: {
          src: 'sendReservation',
          input: ({ context }) => ({ payload: context.payload, key: context.key! }),
          onDone: 'awaitingEmail',
          onError: {
            target: 'error',
            actions: assign({ error: ({ event }) => event.error instanceof Error ? event.error.message : 'unavailable' }),
          },
        },
      },
      error: { on: { SUBMIT: { target: 'submitting', actions: 'prepare' }, EDIT: { target: 'editing', actions: 'reset' } } },
      awaitingEmail: { type: 'final' },
    },
  });
}

import { initialTransition, setup, transition } from 'xstate';

export const statuses = {
  sin_verificar: 'Sin verificar',
  pendiente: 'Pendiente',
  confirmado: 'Confirmado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
} as const;
export type Status = keyof typeof statuses;

const statusMachine = setup({
  types: { events: {} as { type: 'VERIFY_EMAIL' | 'CONFIRM' | 'DELIVER' | 'CANCEL' } },
}).createMachine({
  initial: 'sin_verificar',
  states: {
    sin_verificar: { on: { VERIFY_EMAIL: 'pendiente' } },
    pendiente: { on: { CONFIRM: 'confirmado', CANCEL: 'cancelado' } },
    confirmado: { on: { DELIVER: 'entregado', CANCEL: 'cancelado' } },
    entregado: {},
    cancelado: {},
  },
});

const adminEvents = ['CONFIRM', 'DELIVER', 'CANCEL'] as const;

function nextStatus(from: Status, type: (typeof adminEvents)[number] | 'VERIFY_EMAIL') {
  const [initial] = initialTransition(statusMachine);
  const [next] = transition(statusMachine, statusMachine.resolveState({ ...initial, value: from }), { type });
  return next.value as Status;
}

export function adminStatusOptions(from: Status) {
  return [from, ...new Set(adminEvents.map(type => nextStatus(from, type)).filter(next => next !== from))];
}

export function verifyEmailStatus(from: Status) {
  return nextStatus(from, 'VERIFY_EMAIL');
}

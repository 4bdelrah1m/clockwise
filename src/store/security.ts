import { create } from 'zustand';

export const IDLE_LOCK_MS = 5 * 60 * 1000;

interface SecurityState {
  /** Whether the Admin area has been unlocked in this page session. Never persisted. */
  unlocked: boolean;
  lastActivity: number;
  unlock: () => void;
  lock: () => void;
  touch: () => void;
}

export const useSecurityStore = create<SecurityState>((set) => ({
  unlocked: false,
  lastActivity: 0,
  unlock: () => set({ unlocked: true, lastActivity: Date.now() }),
  lock: () => set({ unlocked: false, lastActivity: 0 }),
  touch: () => set({ lastActivity: Date.now() }),
}));

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ThemePreference } from '../domain/types';

export type ToastTone = 'default' | 'success' | 'error';

export interface Toast {
  id: number;
  message: string;
  tone: ToastTone;
}

interface UIState {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  online: boolean;
  setOnline: (online: boolean) => void;
  toasts: Toast[];
  pushToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;
}

let toastId = 0;

export const useUIStore = create<UIState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      setTheme: (theme) => set({ theme }),
      online: typeof navigator === 'undefined' ? true : navigator.onLine,
      setOnline: (online) => set({ online }),
      toasts: [],
      pushToast: (message, tone = 'default') => {
        const id = ++toastId;
        set((state) => ({ toasts: [...state.toasts.slice(-2), { id, message, tone }] }));
        window.setTimeout(() => get().dismissToast(id), 3200);
      },
      dismissToast: (id) =>
        set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
    }),
    {
      name: 'clockwise-ui',
      partialize: (state) => ({ theme: state.theme }),
    },
  ),
);

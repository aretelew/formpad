'use client';

// Brief messages at the foot of the window, one of which may carry an action
// ("Undo"). Anything can call toast(); <Toaster /> in the app shell shows them.
// Base UI's toast does the timing, the pause on hover, swipe to dismiss and
// the announcement to screen readers.

import { Toast } from '@base-ui/react/toast';
import { X } from 'lucide-react';

const manager = Toast.createToastManager();

export function toast(message: string, { action, timeout = 5000 }: {
  action?: { label: string; onClick: () => void };
  timeout?: number;
} = {}) {
  const id: string = manager.add({
    title: message,
    timeout,
    actionProps: action && { children: action.label, onClick: () => { action.onClick(); manager.close(id); } },
  });
}

export function Toaster() {
  return (
    <Toast.Provider toastManager={manager} limit={3}>
      <Toast.Portal>
        <Toast.Viewport className="fixed bottom-4 left-1/2 z-50 flex w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 flex-col gap-2">
          <Toasts />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function Toasts() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((item) => (
    <Toast.Root key={item.id} toast={item} swipeDirection="down"
      className="flex items-center gap-3 rounded-md border border-border bg-popover py-2 pl-3.5 pr-2 text-sm text-foreground shadow-xl transition-[opacity,transform] duration-150 data-[starting-style]:translate-y-2 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 data-[limited]:hidden motion-reduce:transition-none">
      <Toast.Title className="min-w-0 flex-1 text-sm font-normal" />
      <Toast.Action className="shrink-0 cursor-pointer rounded px-2 py-1 font-medium text-primary hover:bg-secondary" />
      <Toast.Close aria-label="Dismiss"
        className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground">
        <X size={14} />
      </Toast.Close>
    </Toast.Root>
  ));
}

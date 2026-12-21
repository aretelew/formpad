'use client';

// A question the user has to answer before going on: a title, what it means,
// and the buttons that answer it. Without onCancel it stays until one is pressed.

import { AlertDialog } from '@base-ui/react/alert-dialog';
import { cn } from '@/lib/utils';

export default function QuestionDialog({ open, title, onCancel, actions, children }: {
  open: boolean;
  title: string;
  /** Escape was pressed. */
  onCancel?: () => void;
  actions: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => { if (!next) onCancel?.(); }}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/50" />
        <AlertDialog.Popup className="fixed left-1/2 top-1/2 z-50 w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-card p-5 text-sm shadow-2xl">
          <AlertDialog.Title className="mb-1 text-[15px] font-medium">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mb-5 text-muted-foreground">{children}</AlertDialog.Description>
          <div className="flex flex-wrap justify-end gap-2">{actions}</div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

const TONES = {
  plain: 'border border-border hover:bg-secondary',
  primary: 'bg-primary font-medium text-primary-foreground hover:bg-primary/90',
  destructive: 'bg-destructive/15 text-destructive hover:bg-destructive/25',
};

export function Answer({ tone = 'plain', className, ...props }: React.ComponentProps<'button'> & { tone?: keyof typeof TONES }) {
  return <button type="button" {...props} className={cn('rounded-md px-3 py-1.5 cursor-pointer disabled:opacity-60', TONES[tone], className)} />;
}

"use client";

import { toast } from "@/components/toaster";

/**
 * A form whose server action ends with a toast (Nov 30 list, Jake: every approval gets one). The page refreshes
 * itself when the action revalidates; the toast says what happened.
 */
export function ToastForm({
  action,
  message,
  children,
  className,
}: {
  action: (form: FormData) => void | Promise<void>;
  message: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <form
      className={className}
      action={async (f) => {
        await action(f);
        toast(message);
      }}
    >
      {children}
    </form>
  );
}

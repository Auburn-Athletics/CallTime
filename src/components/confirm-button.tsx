"use client";

/** A submit button that asks before submitting, for actions that can't be undone. */
export function ConfirmButton({ message, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { message: string }) {
  return (
    <button
      {...props}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
    />
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { OPERATOR, POLICIES_UPDATED } from "@/lib/legal";

export const LEGAL_LINKS = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms of Use" },
  { href: "/cookies", label: "Cookies" },
  { href: "/accessibility", label: "Accessibility" },
];

/** A policy page: its title, when it last changed, and the text. */
export function LegalPage({
  title,
  children,
  contact = OPERATOR,
}: {
  title: string;
  children: React.ReactNode;
  contact?: { name: string; email: string; phone?: string };
}) {
  return (
    <article className="legal-article card mx-auto mt-4 max-w-3xl p-6 text-[15px] leading-relaxed text-slate-800 md:p-10 [&_a]:font-medium [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-2 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:mt-1.5 [&_p]:mt-3 [&_table]:mt-3 [&_td]:border-t [&_td]:border-slate-200 [&_td]:py-2 [&_td]:pr-4 [&_td]:align-top [&_th]:pr-4 [&_th]:pb-1 [&_th]:text-left [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
      <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
      <p className="!mt-1 text-sm text-slate-500">Last updated {POLICIES_UPDATED}</p>
      {children}
      <p className="!mt-10 border-t border-slate-200 pt-4 text-sm text-slate-600">
        Questions? Email {contact.name} at <a href={`mailto:${contact.email}`}>{contact.email}</a>
        {contact.phone ? ` or call ${contact.phone}` : ""}.
      </p>
    </article>
  );
}

/** The policy links along the bottom of every page (the sign-in page has its own, in its colors). */
export function LegalFooter() {
  const pathname = usePathname();
  if (pathname.startsWith("/sign-in")) return null;
  return <LegalLinks className="mx-auto max-w-6xl px-4 pb-28 text-xs text-slate-600 md:px-8 md:pb-8 print:hidden" />;
}

export function LegalLinks({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <nav aria-label="Policies" className={className} style={style}>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {LEGAL_LINKS.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="inline-block py-1 underline-offset-2 hover:underline">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

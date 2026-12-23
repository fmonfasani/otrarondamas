import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Flag } from 'lucide-react';
import { reportHref, type Reported } from '~/utils/reportes';

/** OR-B4-065 — the way to «Reportar» from the store, the product and the chat: seen, and not in the way. */
export function ReportLink({ reported, children }: Readonly<{ reported: Reported; children: ReactNode }>) {
  return (
    <Link className="wc-report" to={reportHref(reported)}>
      <Flag size={15} aria-hidden="true" /> {children}
    </Link>
  );
}

import { labelColor, type MailLabel } from '~/utils/platform-mail';

/** SSD-MAIL-001 v0.10 (D-MAIL-17 A) — a label: its color as a dot, and its name. */
export function MailLabelChip({ label }: Readonly<{ label: MailLabel }>) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[color:var(--border-default)] px-2 py-0.5 text-xs font-normal">
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 rounded-full"
        style={{ backgroundColor: labelColor(label.color) }}
      />
      {label.nombre}
    </span>
  );
}

import type { ReactNode } from "react";
/** Optional explanation only. Never hide errors, destructive warnings or required fields. */
export default function TeacherHelp({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="teacher-help">
      <summary>{title}</summary>
      <div className="pt-2 text-sm leading-relaxed text-ink/75">{children}</div>
    </details>
  );
}

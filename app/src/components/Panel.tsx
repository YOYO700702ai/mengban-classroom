import type { CSSProperties, ReactNode } from "react";

interface Props {
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

export default function Panel({ title, children, className = "", style }: Props) {
  return (
    <section className={`art-panel rounded-3xl p-5 shadow-sm ${className}`} style={style}>
      {title && <h2 className="mb-3 text-lg font-extrabold text-board">{title}</h2>}
      {children}
    </section>
  );
}

import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger";

const styles: Record<Variant, string> = {
  primary: "art-button-primary text-white",
  secondary: "art-button-secondary text-white",
  danger: "art-button-danger text-white",
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

export default function Button({ variant = "primary", className = "", children, ...rest }: Props) {
  return (
    <button
      {...rest}
      className={`art-button inline-flex min-h-12 items-center justify-center px-6 py-3 font-black drop-shadow-sm transition active:translate-y-0.5 disabled:cursor-not-allowed ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

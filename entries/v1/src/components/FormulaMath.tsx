import type { ReactNode } from "react";

/** Lightweight zero-dependency scientific math typesetting helpers (works offline in singlefile HTML). */
export function MathEq({ children }: { children: ReactNode }) {
  return <span className="math-eq">{children}</span>;
}

export function Frac({ num, den }: { num: ReactNode; den: ReactNode }) {
  return (
    <span className="math-frac">
      <span className="math-num">{num}</span>
      <span className="math-den">{den}</span>
    </span>
  );
}

export function Sqrt({ children }: { children: ReactNode }) {
  return (
    <span className="math-sqrt">
      <span className="math-radical" aria-hidden="true">
        √
      </span>
      <span className="math-radicand">{children}</span>
    </span>
  );
}

export function Var({ children, sub, sup }: { children: ReactNode; sub?: ReactNode; sup?: ReactNode }) {
  return (
    <span className="math-var">
      <i>{children}</i>
      {sub ? <sub>{sub}</sub> : null}
      {sup ? <sup>{sup}</sup> : null}
    </span>
  );
}

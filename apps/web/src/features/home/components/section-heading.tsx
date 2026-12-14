import type { ReactNode } from "react";

export function SectionHeading({
  id,
  children,
  aside,
}: {
  id: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4">
      <h2 id={id} className="type-heading">
        {children}
      </h2>
      {aside && <div className="text-13 text-text-2">{aside}</div>}
    </div>
  );
}

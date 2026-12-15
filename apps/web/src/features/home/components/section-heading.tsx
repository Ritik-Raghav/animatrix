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
    <div className="mb-3 flex min-h-8 items-center justify-between gap-4">
      <h2 id={id} className="text-16 font-semibold leading-6">
        {children}
      </h2>
      {aside && <div className="text-13 text-text-2">{aside}</div>}
    </div>
  );
}

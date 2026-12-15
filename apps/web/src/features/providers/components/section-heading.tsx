import type { ReactNode } from "react";

/** The same quiet heading row Home uses: a 16 px title and one aside on the right. */
export function SectionHeading({
  id,
  children,
  description,
  aside,
}: {
  id: string;
  children: ReactNode;
  description?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-3 flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <h2 id={id} className="text-16 font-semibold leading-6">
          {children}
        </h2>
        {description && <p className="mt-0.5 max-w-[64ch] text-13 text-text-2">{description}</p>}
      </div>
      {aside && <div className="flex items-center gap-2 text-13 text-text-2">{aside}</div>}
    </div>
  );
}

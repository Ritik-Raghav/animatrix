import { Frame } from "@/components/frame";
import { TemplateSvg } from "../artwork/artwork";
import type { SceneTemplate } from "../types";
import { SectionHeading } from "./section-heading";

/** Reusable scene templates, shown as roughs: they become clean when used in a project. */
export function TemplateStrip({ templates }: { templates: SceneTemplate[] }) {
  return (
    <section aria-labelledby="templates-h">
      <SectionHeading id="templates-h" aside="Used by the animation step">
        Scene templates
      </SectionHeading>
      <ul
        tabIndex={0}
        aria-label="Scene templates"
        className="-mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 md:-mx-8 md:scroll-px-8 md:px-8 xl:mx-0 xl:grid xl:grid-cols-6 xl:overflow-visible xl:px-0 xl:pb-0"
      >
        {templates.map((t) => (
          <li key={t.id} className="w-[200px] shrink-0 snap-start xl:w-auto">
            <Frame>
              <TemplateSvg template={t.id} />
            </Frame>
            <h3 className="mt-2.5 text-13 font-semibold text-text">{t.name}</h3>
            <p className="mt-0.5 text-12 text-text-2">{t.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";

export function ReelControls({
  previous,
  next,
  position,
}: {
  previous: (() => void) | undefined;
  next: (() => void) | undefined;
  position?: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Tooltip content="Previous project">
        <Button
          size="icon-sm"
          variant="ghost"
          className="max-sm:size-11 pointer-coarse:size-11"
          aria-label="Previous project"
          aria-disabled={!previous}
          onClick={previous}
        >
          <ChevronLeft aria-hidden />
        </Button>
      </Tooltip>
      {position && <span className="type-label tabular-nums text-text-2">{position}</span>}
      <Tooltip content="Next project">
        <Button
          size="icon-sm"
          variant="ghost"
          className="max-sm:size-11 pointer-coarse:size-11"
          aria-label="Next project"
          aria-disabled={!next}
          onClick={next}
        >
          <ChevronRight aria-hidden />
        </Button>
      </Tooltip>
    </div>
  );
}

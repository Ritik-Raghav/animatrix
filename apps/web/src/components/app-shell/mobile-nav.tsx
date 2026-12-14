import { Menu, X } from "lucide-react";
import { useState } from "react";
import { Lockup } from "@/components/brand/logo";
import { StatusIndicator } from "@/components/status/status-indicator";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  SheetContent,
} from "@/components/ui/dialog";
import { NavList } from "./nav-list";

export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label="Open navigation"
          icon={<Menu />}
        />
      </DialogTrigger>
      <SheetContent aria-describedby={undefined}>
        <div className="flex h-[var(--header-height)] items-center justify-between border-b border-rule px-4">
          <Lockup />
          <DialogTitle className="sr-only">Navigation</DialogTitle>
          <DialogDescription className="sr-only">Go to a section of Animatrix</DialogDescription>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close navigation" icon={<X />} />
          </DialogClose>
        </div>
        <div className="flex-1 overflow-y-auto px-4 pb-4 pt-3">
          <NavList onNavigate={() => setOpen(false)} />
        </div>
        <div className="border-t border-rule p-2">
          <StatusIndicator />
        </div>
      </SheetContent>
    </Dialog>
  );
}

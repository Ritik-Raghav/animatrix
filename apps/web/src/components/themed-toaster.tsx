import { Toaster } from "sonner";
import { useTheme } from "@/providers/theme-context";

export function ThemedToaster() {
  const { resolved } = useTheme();
  return (
    <Toaster
      theme={resolved}
      position="bottom-right"
      closeButton
      toastOptions={{
        classNames: {
          toast: "!rounded-float !border-rule-strong !bg-panel !text-text !shadow-float !font-sans",
          description: "!text-text-2",
          actionButton: "!bg-blue !text-on-blue !rounded-control",
          closeButton: "!bg-panel !border-rule-strong !text-text-2",
        },
      }}
    />
  );
}

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = Pick<React.ComponentProps<"input">, "id" | "name" | "accept" | "disabled" | "ref"> & {
  describedBy: string; onChoose: (file: File | null) => void; children: React.ReactNode;
};

// The native input stays focusable; its label is the visible button, because the native text follows the browser's language
export function FileButton({ describedBy, onChoose, children, ...input }: Props) {
  return (
    <span className="self-start">
      <input type="file" aria-describedby={describedBy} onChange={(e) => onChoose(e.target.files?.[0] ?? null)} className="peer sr-only" {...input} />
      <label htmlFor={input.id} className={cn(buttonVariants({ variant: "outline" }), "cursor-pointer peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-disabled:opacity-50")}>{children}</label>
    </span>
  );
}

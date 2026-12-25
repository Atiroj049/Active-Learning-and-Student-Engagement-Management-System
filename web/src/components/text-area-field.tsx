import { Label } from "@/components/ui/label";
import { textareaClass } from "@/lib/utils";

type Props = Omit<React.ComponentProps<"textarea">, "onChange"> & { id: string; label: string; hint?: string; error?: string; onChange: (value: string) => void };

export function TextAreaField({ id, label, hint, error, onChange, required, ...props }: Props) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="leading-normal">{label}{required && <span className="text-destructive" aria-hidden> *</span>}</Label>
      {hint && <p id={`${id}-hint`} className="text-[13px] text-muted-foreground">{hint}</p>}
      <textarea id={id} className={textareaClass} required={required} aria-invalid={!!error || undefined}
        aria-describedby={[hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined}
        onChange={(e) => onChange(e.target.value)} {...props} />
      {error && <p id={`${id}-err`} className="text-[13px] text-destructive">{error}</p>}
    </div>
  );
}

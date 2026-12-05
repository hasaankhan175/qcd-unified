import { cn, initials } from "@/lib/utils";

export function Avatar({ name, src, size = 32, className }: { name: string; src?: string | null; size?: number; className?: string }) {
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.38) };
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} style={style} loading="lazy" className={cn("shrink-0 rounded-full object-cover", className)} />;
  }
  return (
    <div style={style} className={cn("flex shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent", className)}>
      {initials(name)}
    </div>
  );
}

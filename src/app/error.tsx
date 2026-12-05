"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <p className="text-sm text-text-secondary">Something went wrong while loading this page.</p>
      <button onClick={reset} className="rounded-sm bg-accent px-4 py-2 text-sm font-medium text-accent-foreground">Try again</button>
    </div>
  );
}

import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <p className="font-mono text-4xl font-semibold text-accent">404</p>
      <p className="text-sm text-text-secondary">This page or work order doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/dashboard" className="rounded-sm bg-accent px-4 py-2 text-sm font-medium text-accent-foreground">Back to dashboard</Link>
    </div>
  );
}

"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      {error.digest ? (
        <p className="text-xs opacity-60">Error reference: {error.digest}</p>
      ) : null}
      <button type="button" onClick={reset} className="rounded border px-4 py-2 text-sm">
        Try again
      </button>
    </main>
  );
}

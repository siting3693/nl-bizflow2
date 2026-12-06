import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-bold">404 — Not found</h1>
      <p className="text-sm opacity-70">The page you requested does not exist.</p>
      <Link href="/" className="text-sm underline">
        Back to home
      </Link>
    </main>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/app-name";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: `${APP_NAME} — built on the athema foundation`,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <header className="border-b border-neutral-200 bg-white">
          <nav className="mx-auto flex max-w-4xl items-center gap-6 px-4 py-3">
            <Link href="/" className="font-semibold">
              {APP_NAME}
            </Link>
            <Link href="/spaces" className="text-sm text-neutral-600 hover:text-neutral-900">
              Spaces
            </Link>
            <span className="flex-1" />
            <Link href="/settings" className="text-sm text-neutral-600 hover:text-neutral-900">
              Settings
            </Link>
          </nav>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Outbox | Email operations", description: "Reliable email delivery scheduling" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

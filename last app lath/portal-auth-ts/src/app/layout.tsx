import "./globals.css";
import { ReactNode } from "react";

export const metadata = {
  title: "البوابة — Portal",
  description: "Knowledge base portal at /kb.html; Next.js dashboards for signed-in users.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import AuthProvider from "@/lib/auth-provider";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Banter Box",
  description: "A place for banter",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <meta name="chat-api-url" content={process.env.PUBLIC_API_URL || process.env.NEXT_PUBLIC_API_URL} />
      </head>
      <body className={cn(
        "font-sans antialiased",
        inter.variable
      )}>
        <div>
          <AuthProvider>
            {children}
          </AuthProvider>
        </div>
      </body>
    </html>
  );
}

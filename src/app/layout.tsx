import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Geist_Mono } from "next/font/google";
import { Toaster } from "@/shared/components/ui/sonner";
import { AuthProvider } from "@/providers/AuthProvider";
import { AuthModal } from "@/features/auth";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "compile. | The First Agentic Video Editing IDE",
  description:
    "Transform video editing from a manual, time-consuming process into a script-driven, AI-assisted workflow. Edit your transcript, and watch those changes automatically reflect in your video.",
  keywords: [
    "video editing",
    "AI",
    "agentic",
    "IDE",
    "transcription",
    "short-form content",
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${plusJakartaSans.variable} ${geistMono.variable} font-sans antialiased`}
      >
        <AuthProvider>
          {children}
          <AuthModal />
        </AuthProvider>
        <Toaster position="bottom-right" richColors />
      </body>
    </html>
  );
}

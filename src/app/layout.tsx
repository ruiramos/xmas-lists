import type { Metadata, Viewport } from "next";
import { Mountains_of_Christmas, Nunito } from "next/font/google";
import { Lights } from "@/components/Lights";
import { Snow } from "@/components/Snow";
import { Toaster } from "@/components/Toaster";
import "./globals.css";

const display = Mountains_of_Christmas({
  variable: "--font-display",
  weight: ["400", "700"],
  subsets: ["latin"],
});

const body = Nunito({
  variable: "--font-body",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Listas de Natal 🎄",
  description: "As cartas dos miúdos ao Pai Natal, para os duendes da família.",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  icons: {
    icon: "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🎄</text></svg>",
  },
};

export const viewport: Viewport = {
  themeColor: "#0b1a2e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-PT" className={`${display.variable} ${body.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col font-sans">
        <Snow />
        <div className="candy-cane candy-cane-anim relative z-10 h-2" />
        <Lights count={40} />
        <div className="relative z-10 flex flex-1 flex-col">{children}</div>
        <footer className="relative z-10 mt-16">
          <p className="pb-2 text-center text-xs text-snow/50">
            Feito com 🍪 e chocolate quente pelo departamento de informática do Pólo Norte
          </p>
          <div className="snow-drift" />
        </footer>
        <Toaster />
      </body>
    </html>
  );
}

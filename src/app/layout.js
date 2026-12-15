
import "./globals.css";
import AppFrame from "@/components/AppFrame";
import { LanguageProvider } from "@/components/LanguageProvider";
import ServiceWorkerRegistration from "@/components/ServiceWorkerRegistration";

export const metadata = {
  title:
    "AI-Powered Soil Analytics System for Nutrient Assessment and Intelligent Crop Advisory",
  description:
    "Assess soil nutrients, review field health, and explore intelligent crop advisory in one place.",
  icons: {
    icon: [
      { url: "/icons/soil-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/soil-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/soil-192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Soil Analytics",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f4faff]">
        <LanguageProvider>
          <ServiceWorkerRegistration />
          <AppFrame>{children}</AppFrame>
        </LanguageProvider>
      </body>
    </html>
  );
}
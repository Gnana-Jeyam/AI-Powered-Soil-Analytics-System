export default function manifest() {
  return {
    id: "/",
    name: "AI-Powered Soil Analytics System for Nutrient Assessment and Intelligent Crop Advisory",
    short_name: "Soil AI",
    description:
      "Assess soil nutrients, review field health, and explore intelligent crop advisory.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f4faff",
    theme_color: "#075ed7",
    orientation: "any",
    categories: ["agriculture", "utilities"],
    icons: [
      {
        src: "/icons/soil-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/soil-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/soil-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}

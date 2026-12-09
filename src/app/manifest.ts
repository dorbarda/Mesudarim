import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "מסודרים – תחרות השקעות 2027",
    short_name: "מסודרים",
    description: "תחרות ההשקעות השנתית של קבוצת מסודרים",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f9fc",
    theme_color: "#4f46e5",
    lang: "he",
    dir: "rtl",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}

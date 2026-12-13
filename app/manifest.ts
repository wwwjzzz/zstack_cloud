import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Портал услуг ZStack",
    short_name: "ZStack",
    description: "Заказ и развёртывание виртуальных машин в частном облаке ZStack",
    start_url: "/",
    scope: "/",
    display: "standalone",
    lang: "ru",
    background_color: "#f3f4f5",
    theme_color: "#1c1f23",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}

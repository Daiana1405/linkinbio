"use client";

import Image from "next/image";

export default function VideoBanner() {
  return (
    <Image
      src="/assets/images/cover.jpg"
      alt="Cover"
      width={1000}
      height={400}
      className="w-full h-auto block"
      priority
    />
  );
}

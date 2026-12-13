"use client";

export function DexaLogo({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="dexa mark"
      className="shrink-0"
    >
      <path d="M5 10.5L16.5 4.5L22.5 10.5L11 16.5L5 10.5Z" fill="#F8FAFC" />
      <path d="M9.5 21.5L21 15.5L27 21.5L15.5 27.5L9.5 21.5Z" fill="#6366F1" />
      <path
        d="M11 16.5L22.5 10.5L21 15.5L9.5 21.5L11 16.5Z"
        fill="#818CF8"
        fillOpacity="0.32"
      />
    </svg>
  );
}

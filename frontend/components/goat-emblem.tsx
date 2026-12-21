interface GoatEmblemProps {
  className?: string;
}

/**
 * Стилизованный силуэт козы — символ 2027 года.
 * Наследует цвет через `currentColor`, детали мордочки — через `--goat-detail`.
 */
export function GoatEmblem({ className }: GoatEmblemProps) {
  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g fill="currentColor">
        {/* рога */}
        <path d="M47 49C42 32 28 17 8 12c6 12 14 26 24 40 4 5 12 4 15-3Z" />
        <path d="M73 49c5-17 19-32 39-37-6 12-14 26-24 40-4 5-12 4-15-3Z" />
        {/* уши */}
        <path d="M42 59c-10-3-20-3-30 3 10 6 20 8 31 6Z" />
        <path d="M78 59c10-3 20-3 30 3-10 6-20 8-31 6Z" />
        {/* голова */}
        <path d="M60 38c-11 0-21 9-23 23-2 12 4 22 13 29l3 11c1 8 13 8 14 0l3-11c9-7 15-17 13-29-2-14-12-23-23-23Z" />
        {/* борода */}
        <path d="M53 97c0 8 3 15 7 21 4-6 7-13 7-21Z" />
      </g>
      <g fill="var(--goat-detail, #081629)">
        <ellipse cx="51" cy="64" rx="2.6" ry="3.2" />
        <ellipse cx="69" cy="64" rx="2.6" ry="3.2" />
        <path d="M60 49.5 63.2 55 60 60.5 56.8 55Z" />
        <path d="M55.5 79c2-1.8 7-1.8 9 0-1.2 3.4-2.9 5-4.5 5s-3.3-1.6-4.5-5Z" />
      </g>
      <path
        d="M57 91c2 1.3 4 1.3 6 0"
        fill="none"
        stroke="var(--goat-detail, #081629)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

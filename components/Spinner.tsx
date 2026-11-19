/** Small loading arc; inherits the text color. Spinning stops when the user prefers reduced motion. */
export default function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="3" strokeLinecap="round" className="motion-safe:animate-spin">
      <path d="M12 3a9 9 0 019 9" />
    </svg>
  );
}

/** The brand's paw, in the colour of the text around it. */
export function PawIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <ellipse cx="5" cy="11" rx="2.3" ry="3" /><ellipse cx="9.6" cy="6" rx="2.4" ry="3.2" /><ellipse cx="14.9" cy="6" rx="2.4" ry="3.2" /><ellipse cx="19.3" cy="11" rx="2.3" ry="3" />
      <path d="M12.2 11.4c3.2 0 6.3 3.9 6.3 7 0 2-1.5 3-3.2 3-1.2 0-1.9-.5-3.1-.5s-2 .5-3.2.5c-1.7 0-3.1-1-3.1-3 0-3.1 3.1-7 6.3-7z" />
    </svg>
  );
}

export function Lights({ count = 24 }: { count?: number }) {
  return (
    <div className="lights" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="bulb" />
      ))}
    </div>
  );
}

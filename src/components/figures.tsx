/** A time in the cockpit typeface, whose colon is as wide as a digit and needs reining in. */
export function Figures({ children }: { children: string }) {
  const [, digits = children, suffix = ''] = /^([\d:.]+)(.*)$/.exec(children) ?? [];
  return (
    <>
      <span aria-hidden="true">
        {digits.split(':').map((part, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: hours, minutes and seconds never move.
          <span key={index}>
            {index > 0 && <i className="colon">:</i>}
            {part}
          </span>
        ))}
        {suffix && <small>{suffix.trim()}</small>}
      </span>
      <span className="visually-hidden">{children}</span>
    </>
  );
}

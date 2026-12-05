const phases = [
  ['type', 'Quiz type'],
  ['quiz', 'Prepare quiz'],
  ['setup', 'Game setup'],
  ['lobby', 'Lobby'],
];

export default function HostProgress({phase}) {
  const current = phases.findIndex(([id]) => id === phase);

  return <ol className="qa-host-progress" aria-label="Host game progress" role="list">
    {phases.map(([id, label], index) => (
      <li key={id} aria-current={index === current ? 'step' : undefined}
        data-complete={index < current ? 'true' : undefined}>
        <span className="qa-host-progress-label">{label}</span>
      </li>
    ))}
  </ol>;
}

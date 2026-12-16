'use client';

import {useState} from 'react';
import styles from './how-to-play.module.css';

/* ---------- Content ---------- */

const topics = [
  {
    id: 'join-a-game',
    title: 'Join a game',
    badge: {fill: 'var(--red)', star: '#ffc83d'},
    body: <>
      <ol>
        <li>Open <strong>Multiplayer</strong> and select <strong>Join</strong>.</li>
        <li>Scan the host’s QR code or enter the six-digit room code.</li>
        <li>Wait for the host to start, then answer before time runs out.</li>
      </ol>
      <p className={styles.alert}><strong>Can’t join?</strong> Check the room code and make sure you’re on the host’s local network.</p>
    </>,
  },
  {
    id: 'host-a-quiz',
    title: 'Host a quiz',
    badge: {fill: 'var(--yellow)', star: '#fffaf0'},
    body: <ol>
      <li>Open <strong>Host Game</strong> and select Casual or Official.</li>
      <li>Prepare a quiz, open the lobby, and share the room code.</li>
      <li>Start when everyone is ready.</li>
    </ol>,
  },
  {
    id: 'solo-study',
    title: 'Solo Study',
    badge: {fill: 'var(--blue)', star: '#ffc83d'},
    body: <p>In <strong>Solo Mode</strong>, open a saved quiz and choose <strong>Flashcards</strong> or <strong>Active recall</strong>. Flip a card to check the answer, or try to recall it before revealing it.</p>,
  },
  {
    id: 'scoring-and-mystery-cards',
    title: 'Scoring & Mystery Cards',
    badge: {fill: 'var(--green)', star: '#ffc83d'},
    body: <>
      <p><strong>Casual quizzes.</strong> Faster correct answers earn more points. A leaderboard appears when the host enables it.</p>
      <p><strong>Official quizzes.</strong> Correct answers earn fixed points. Your final score appears when the host releases it.</p>
      <p>In Casual games with Mystery Cards enabled, three correct answers in a row earn a card. You might double the points on your next correct answer, get a shield, steal points, or shorten a rival’s timer.</p>
    </>,
  },
];

/* ---------- Page ---------- */

export default function HowToPlay() {
  const [currentTopic, setCurrentTopic] = useState(topics[0].id);

  function jumpToTopic(event, id) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const heading = document.getElementById(id);
    if (!heading) return;

    setCurrentTopic(id);
    heading.focus({preventScroll: true});
    heading.scrollIntoView({block: 'start'});
  }

  return <div className={styles.guide}>
    <nav className={styles.contents} aria-label="On this page">
      <p>On this page</p>
      <ul>
        {topics.map(({id, title}) => <li key={id}>
          <a href={'#' + id} aria-current={currentTopic === id ? 'location' : undefined}
            onClick={event => jumpToTopic(event, id)}>{title}</a>
        </li>)}
      </ul>
    </nav>

    <article className={styles.article} aria-label="Quiz Arena guide">
      {topics.map(({id, title, badge, body}, index) => <section key={id} aria-labelledby={id} data-selected={currentTopic === id || undefined}
        onClick={() => setCurrentTopic(id)}>
        <div className={styles.heading}>
          <Badge {...badge} />
          <h2 id={id} tabIndex={-1}>{title}</h2>
          <span className={styles.number} aria-hidden="true">{index + 1}</span>
        </div>
        {body}
      </section>)}
    </article>
  </div>;
}

/* ---------- Pixel badge ---------- */

// "#" outline, "o" shield, "*" star
const badgePixels = [
  '###########',
  '#ooooooooo#',
  '#ooooooooo#',
  '#oooo*oooo#',
  '#ooo***ooo#',
  '#o*******o#',
  '#oo*****oo#',
  '#oo**o**oo#',
  '#ooooooooo#',
  '.#ooooooo#.',
  '..#ooooo#..',
  '...#ooo#...',
  '....###....',
];

function Badge({fill, star}) {
  const colors = {'#': '#201d19', o: fill, '*': star};

  return <svg className={styles.badge} viewBox="0 0 11 13" shapeRendering="crispEdges" aria-hidden="true">
    {badgePixels.flatMap((row, y) => [...row].map((pixel, x) => colors[pixel]
      ? <rect key={x + '-' + y} x={x} y={y} width="1.02" height="1.02" style={{fill: colors[pixel]}} />
      : null))}
  </svg>;
}

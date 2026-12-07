'use client';

import {useState} from 'react';
import styles from './how-to-play.module.css';

const topics = [
  ['join-a-game', 'Join a game'],
  ['host-a-quiz', 'Host a quiz'],
  ['solo-study', 'Solo Study'],
  ['scoring-and-mystery-cards', 'Scoring & Mystery Cards'],
];

export default function HowToPlay() {
  const [currentTopic, setCurrentTopic] = useState(topics[0][0]);

  function jumpToTopic(event, id) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    const heading = document.getElementById(id);
    if (!heading) return;

    setCurrentTopic(id);
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'start'});
  }

  return <div className={styles.guide}>
    <nav className={styles.contents} aria-label="On this page">
      <p>On this page</p>
      <ul>
        {topics.map(([id, label]) => <li key={id}>
          <a href={'#' + id} aria-current={currentTopic === id ? 'location' : undefined}
            onClick={event => jumpToTopic(event, id)}>{label}</a>
        </li>)}
      </ul>
    </nav>

    <article className={styles.article} aria-label="Quiz Arena guide">
      <section aria-labelledby="join-a-game">
        <h2 id="join-a-game" tabIndex={-1}>Join a game</h2>
        <ol>
          <li>Open <strong>Multiplayer</strong> and select <strong>Join</strong>.</li>
          <li>Scan the host’s QR code or enter the six-digit room code.</li>
          <li>Wait for the host to start, then answer before time runs out.</li>
        </ol>
        <p><strong>Can’t join?</strong> Check the room code and make sure you’re on the host’s local network.</p>
      </section>

      <section aria-labelledby="host-a-quiz">
        <h2 id="host-a-quiz" tabIndex={-1}>Host a quiz</h2>
        <ol>
          <li>Open <strong>Host Game</strong> and select Casual or Official.</li>
          <li>Prepare a quiz, open the lobby, and share the room code.</li>
          <li>Start when everyone is ready.</li>
        </ol>
      </section>

      <section aria-labelledby="solo-study">
        <h2 id="solo-study" tabIndex={-1}>Solo Study</h2>
        <p>In <strong>Solo Mode</strong>, open a saved quiz and choose <strong>Flashcards</strong> or <strong>Active recall</strong>. Flip a card to check the answer, or try to recall it before revealing it.</p>
      </section>

      <section aria-labelledby="scoring-and-mystery-cards">
        <h2 id="scoring-and-mystery-cards" tabIndex={-1}>Scoring &amp; Mystery Cards</h2>
        <p><strong>Casual quizzes.</strong> Faster correct answers earn more points. A leaderboard appears when the host enables it.</p>
        <p><strong>Official quizzes.</strong> Correct answers earn fixed points. Your final score appears when the host releases it.</p>
        <p>In Casual games with Mystery Cards enabled, three correct answers in a row earn a card. You might double the points on your next correct answer, get a shield, steal points, or shorten a rival’s timer.</p>
      </section>
    </article>
  </div>;
}

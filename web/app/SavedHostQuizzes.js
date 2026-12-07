'use client';

import {useRef, useState} from 'react';
import {isPracticeOnly} from './PracticeHandout.mjs';
import styles from './saved-host-quizzes.module.css';

export default function SavedHostQuizzes({quizzes, onHost, onDelete}) {
  const [search, setSearch] = useState('');
  const searchRef = useRef(null);
  const query = search.trim().toLocaleLowerCase();
  const visibleQuizzes = quizzes.filter(quiz => !isPracticeOnly(quiz) && quiz.title.toLocaleLowerCase().includes(query));

  return <section className={styles.page} aria-label="Choose a saved quiz to host">
    <div className={styles.toolbar}>
      <p>Choose a saved quiz to host.</p>
      <label className={styles.search}>
        <span className={styles.searchIcon} aria-hidden="true"/>
        <input ref={searchRef} type="search" aria-label="Search quizzes" placeholder="Search quizzes"
          value={search} onChange={event => setSearch(event.target.value)}/>
      </label>
    </div>

    <div className={styles.container}>
      <table className={styles.table} aria-label="Saved quizzes">
        <colgroup><col/><col className={styles.actionsColumn}/></colgroup>
        <thead><tr>
          <th scope="col">Quiz</th>
          <th scope="col" className={styles.actionsHeading}>Actions</th>
        </tr></thead>
        <tbody>
          {visibleQuizzes.map(quiz => <tr key={quiz.id}>
            <th scope="row">
              <span className={styles.title}>{quiz.title}</span>
              <span className={styles.questionCount}>{quiz.questions.length} {quiz.questions.length === 1 ? 'question' : 'questions'}</span>
            </th>
            <td>
              <div className={styles.actions}>
                <button type="button" className={'blue ' + styles.hostButton} aria-label={'Host quiz: ' + quiz.title}
                  onClick={() => onHost(quiz)}>Host quiz</button>
                {quiz.id !== 'starter' && <button type="button" className={styles.deleteButton}
                  aria-label={'Delete quiz: ' + quiz.title} onClick={() => {
                    if (!confirm(`Delete the saved quiz “${quiz.title}”?`)) return;
                    onDelete(quiz.id);
                    searchRef.current?.focus();
                  }}>Delete</button>}
              </div>
            </td>
          </tr>)}
          {!visibleQuizzes.length && <tr><td colSpan={2} className={styles.empty}>
            <span role="status">{query ? 'No quizzes match your search.' : 'No saved quizzes available to host.'}</span>
          </td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}

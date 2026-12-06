export function isPracticeOnly(quiz) {
  return quiz?.practiceOnly === true || /^(?:official-\d{6}|handout-[a-f0-9]{64})$/.test(quiz?.id || '');
}

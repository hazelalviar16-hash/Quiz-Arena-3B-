const ALLOWED_TYPES = new Set(['mc', 'ms', 'tf', 'id', 'seq']);

export function validateDraft(data, topic, count, requestedType = 'mc') {
  const norm = s => s.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!Array.isArray(data?.questions) || data.questions.length !== count) {
    throw Error('Invalid count');
  }

  const seen = new Set();

  const questions = data.questions.map(q => {
    if (typeof q?.text !== 'string' || !q.text.trim() || q.text.length > 500) {
      throw Error('Invalid question text');
    }
    const text = q.text.trim();
    const key = norm(text);
    if (seen.has(key)) throw Error('Duplicate question');
    seen.add(key);

    const type =
      requestedType === 'mix'
        ? ALLOWED_TYPES.has(q.type)
          ? q.type
          : 'mc'
        : ALLOWED_TYPES.has(requestedType)
          ? requestedType
          : 'mc';

    if (type === 'tf') {
      const idx =
        typeof q.correctAnswer === 'boolean'
          ? q.correctAnswer
            ? 0
            : 1
          : q.correctIndex;
      if (!Number.isInteger(idx) || (idx !== 0 && idx !== 1)) {
        throw Error('Invalid tf answer');
      }
      return [text, ['True', 'False'], idx, { type: 'tf', time: 20, points: 1 }];
    }

    if (!Array.isArray(q.options)) throw Error('Missing options');
    const cleanOpts = q.options
      .filter(a => typeof a === 'string' && a.trim() && a.trim().length <= 300)
      .map(a => a.trim());

    if (type === 'id') {
      const uniqueAccepted = [];
      const seenAns = new Set();
      for (const ans of cleanOpts) {
        const k = norm(ans);
        if (!seenAns.has(k) && uniqueAccepted.length < 4) {
          seenAns.add(k);
          uniqueAccepted.push(ans);
        }
      }
      if (!uniqueAccepted.length) throw Error('Invalid id answers');
      return [text, uniqueAccepted, 0, { type: 'id', time: 20, points: 1 }];
    }

    if (cleanOpts.length !== 4 || new Set(cleanOpts.map(norm)).size !== 4) {
      throw Error('Invalid 4 options');
    }

    if (type === 'seq') {
      return [text, cleanOpts, 0, { type: 'seq', time: 20, points: 1 }];
    }

    if (type === 'ms') {
      const rawIdx = Array.isArray(q.correctIndices)
        ? q.correctIndices
        : Array.isArray(q.correctIndex)
          ? q.correctIndex
          : [];
      const indices = [...new Set(rawIdx)]
        .filter(n => Number.isInteger(n) && n >= 0 && n <= 3)
        .sort((a, b) => a - b);
      if (indices.length < 2 || indices.length > 3) {
        throw Error('Invalid ms indices');
      }
      return [text, cleanOpts, indices, { type: 'ms', time: 20, points: 1 }];
    }

    // Default: 'mc'
    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 3) {
      throw Error('Invalid mc index');
    }
    return [text, cleanOpts, q.correctIndex, { type: 'mc', time: 20, points: 1 }];
  });

  return { title: topic.trim(), questions };
}

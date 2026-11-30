import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { generateQuestions, type Difficulty, type Grade, type Question } from './questions';

initializeApp();
setGlobalOptions({ region: 'asia-southeast1', maxInstances: 10 });
const db = getFirestore();
const TOTAL = 15;
const points: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3, prep: 4 };
const timeLimit: Record<Difficulty, number> = { easy: 40, medium: 50, hard: 20 * 60, prep: 25 * 60 };
const totalClock: Record<Difficulty, boolean> = { easy: false, medium: false, hard: true, prep: true };

function requireGoogle(request: { auth?: { uid: string; token: Record<string, any> } }) {
  if (!request.auth) throw new HttpsError('unauthenticated', 'เข้าสู่ระบบ Google ก่อนเริ่มรอบจัดอันดับ');
  if (request.auth.token.firebase?.sign_in_provider !== 'google.com') {
    throw new HttpsError('permission-denied', 'รอบจัดอันดับต้องใช้บัญชี Google');
  }
  return request.auth;
}
function validCategory(grade: unknown, difficulty: unknown): grade is Grade {
  return (grade === 'middle' || grade === 'high') && ['easy', 'medium', 'hard', 'prep'].includes(String(difficulty));
}
function publicQuestion(question: Question) {
  return { prompt: question.prompt, topic: question.topic, input: question.input, choices: question.choices };
}
function isCorrect(expected: string, response: string | null) {
  if (response == null || !response.trim()) return false;
  const clean = (value: string) => value.trim().replace(/,/g, '').replace(/[−–]/g, '-').replace(/\s/g, '');
  const normalize = (value: string) => {
    const text = clean(value), fraction = /^[-+]?\d+\/[-+]?\d+$/.test(text);
    if (fraction) { const [a, b] = text.split('/').map(Number); return b ? a / b : Number.NaN; }
    return Number(text);
  };
  const a = normalize(expected), b = normalize(response);
  if (Number.isFinite(a) && Number.isFinite(b)) return Math.abs(a - b) <= Math.max(1e-9, Math.abs(a) * 1e-9);
  return clean(expected).toLowerCase() === clean(response).toLowerCase();
}
function displayName(token: Record<string, any>) {
  const name = typeof token.name === 'string' ? token.name.trim().slice(0, 50) : '';
  return name || 'นักคณิตศาสตร์';
}

export const startRankedRound = onCall(async request => {
  const account = requireGoogle(request);
  const grade = request.data?.grade, difficulty = request.data?.difficulty;
  if (!validCategory(grade, difficulty)) throw new HttpsError('invalid-argument', 'ระดับชั้นหรือระดับความยากไม่ถูกต้อง');
  const level = difficulty as Difficulty;
  const questions = generateQuestions(grade, level);
  if (questions.length !== TOTAL) throw new HttpsError('internal', 'สร้างโจทย์ไม่ครบ กรุณาเริ่มใหม่');
  const now = Date.now();
  const session = db.collection('rankedRounds').doc();
  await session.set({ uid: account.uid, grade, difficulty: level, questions, index: 0, correct: 0, records: [], status: 'active', startedAt: now, questionStartedAt: now, createdAt: FieldValue.serverTimestamp() });
  return { sessionId: session.id, question: publicQuestion(questions[0]), questionIndex: 0, startedAt: now, questionSeconds: totalClock[level] ? null : timeLimit[level], totalSeconds: totalClock[level] ? timeLimit[level] : null, ranked: true };
});

export const submitRankedAnswer = onCall(async request => {
  const account = requireGoogle(request);
  const sessionId = String(request.data?.sessionId || '');
  const requestedIndex = Number(request.data?.questionIndex);
  const rawResponse = request.data?.response;
  if (!sessionId || !Number.isInteger(requestedIndex) || requestedIndex < 0 || (rawResponse !== null && typeof rawResponse !== 'string')) throw new HttpsError('invalid-argument', 'ข้อมูลคำตอบไม่ถูกต้อง');
  const response = rawResponse === null ? null : String(rawResponse).slice(0, 120);
  const sessionRef = db.collection('rankedRounds').doc(sessionId);
  const result = await db.runTransaction(async transaction => {
    const snapshot = await transaction.get(sessionRef);
    if (!snapshot.exists) throw new HttpsError('not-found', 'ไม่พบรอบนี้');
    const data = snapshot.data()!;
    if (data.uid !== account.uid) throw new HttpsError('permission-denied', 'รอบนี้เป็นของบัญชีอื่น');
    if (requestedIndex === data.lastSubmittedIndex && data.lastResponse) return data.lastResponse;
    if (data.status !== 'active') throw new HttpsError('failed-precondition', 'รอบนี้ส่งผลไปแล้ว');
    const level = data.difficulty as Difficulty;
    const now = Date.now();
    const index = Number(data.index), question = data.questions[index] as Question | undefined;
    if (!question || index >= TOTAL) throw new HttpsError('failed-precondition', 'สถานะโจทย์ไม่ถูกต้อง');
    if (requestedIndex !== index) throw new HttpsError('failed-precondition', 'คำตอบนี้ถูกส่งไปแล้ว กรุณาตอบข้อปัจจุบัน');
    const totalExpired = totalClock[level] && now - Number(data.startedAt) > timeLimit[level] * 1000;
    const questionExpired = !totalClock[level] && now - Number(data.questionStartedAt) > timeLimit[level] * 1000;
    const acceptedResponse = totalExpired || questionExpired ? null : response;
    const correct = !totalExpired && !questionExpired && isCorrect(question.answer, acceptedResponse);
    const seconds = Math.max(0, Math.min(timeLimit[level], (now - Number(data.questionStartedAt)) / 1000));
    const row = { prompt: question.prompt, topic: question.topic, response: acceptedResponse, correct, status: acceptedResponse === null ? 'timeout' : correct ? 'correct' : 'wrong', seconds, answer: question.answer, explanation: question.explanation };
    let records = [...(data.records || []), row];
    let score = Number(data.correct) * points[level] + (correct ? points[level] : 0);
    let done = totalExpired || (totalClock[level] && response === null) || index === TOTAL - 1;
    let nextIndex = index + 1;
    if (totalExpired || (totalClock[level] && response === null)) {
      while (records.length < TOTAL) {
        const unanswered = data.questions[records.length] as Question;
        records.push({ prompt: unanswered.prompt, topic: unanswered.topic, response: null, correct: false, status: 'unanswered', seconds: 0, answer: unanswered.answer, explanation: unanswered.explanation });
      }
    }
    const elapsedMs = Math.max(0, now - Number(data.startedAt));
    if (done) {
      score = records.filter(item => item.correct).length * points[level];
      const category = `${data.grade}_${level}`;
      const entryRef = db.collection('leaderboards').doc(category).collection('entries').doc(account.uid);
      const existing = await transaction.get(entryRef);
      const maxScore = TOTAL * points[level];
      const current = existing.data();
      const isBest = !current || score > Number(current.score) || (score === Number(current.score) && elapsedMs < Number(current.elapsedMs));
      const completion = { done: true, correct, answer: question.answer, explanation: question.explanation, score, maxScore, elapsedMs, records, ranked: true, rankMessage: isBest ? 'บันทึกคะแนนที่ดีที่สุดแล้ว' : 'คะแนนรอบนี้น้อยกว่าคะแนนที่ดีที่สุดเดิม' };
      transaction.update(sessionRef, { status: 'complete', index: TOTAL, correct: records.filter(item => item.correct).length, records, completedAt: FieldValue.serverTimestamp(), elapsedMs, lastSubmittedIndex: index, lastResponse: completion });
      if (isBest) transaction.set(entryRef, {
        uid: account.uid, displayName: displayName(account.token), photoURL: typeof account.token.picture === 'string' ? account.token.picture.slice(0, 500) : '',
        grade: data.grade, difficulty: level, score, maxScore, elapsedMs, updatedAt: FieldValue.serverTimestamp(),
      });
      return completion;
    }
    const next = { done: false, correct, answer: question.answer, explanation: question.explanation, question: publicQuestion(data.questions[nextIndex]), questionIndex: nextIndex };
    transaction.update(sessionRef, { index: nextIndex, correct: Number(data.correct) + (correct ? 1 : 0), records, questionStartedAt: now, lastSubmittedIndex: index, lastResponse: next });
    return next;
  });
  return result;
});

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity, ArrowLeft, ArrowRight, Award, BookOpen, Check, ChevronDown, CircleHelp,
  Clock3, Eraser, Github, GraduationCap, LogIn, LogOut, Menu, Pencil, Ruler,
  Sparkles, Trophy, Users, Volume2, VolumeX, X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { generateQuestions, type Question } from './game/questions';
import {
  firebaseReady, watchAuth, watchOnlineCount, loginWithGoogle, logoutGoogle,
  startRankedRound, submitRankedAnswer, loadLeaderboard,
  type AnswerResult, type Difficulty, type GameQuestion, type Grade, type LeaderboardEntry,
} from './firebase';

type Screen = 'home' | 'grade' | 'difficulty' | 'quiz' | 'result' | 'leaderboard';
type RecordRow = { prompt: string; topic: string; response: string | null; correct: boolean; status: string; seconds: number; answer: string; explanation: string };
type LocalQuestion = Question & { answer: string };
const difficulties: Difficulty[] = ['easy', 'medium', 'hard', 'prep'];
const difficultyMeta: Record<Difficulty, { title: string; description: string; time: number; points: number; icon: string }> = {
  easy: { title: 'ง่าย', description: 'ฝึกพื้นฐานแบบสบาย ๆ', time: 40, points: 1, icon: '🌱' },
  medium: { title: 'กลาง', description: 'เพิ่มความท้าทายอีกนิด', time: 50, points: 2, icon: '⚡' },
  hard: { title: 'ยาก', description: 'จับเวลา 20 นาที รวม 15 ข้อ', time: 1200, points: 3, icon: '🔥' },
  prep: { title: 'เตรียมอุดม · โอลิมปิก', description: 'โจทย์แข่งขันสุดเข้มข้น • 25 นาที', time: 1500, points: 4, icon: '🏆' },
};
const gradeTitle: Record<Grade, string> = { middle: 'มัธยมต้น', high: 'มัธยมปลาย' };
const tools = [
  { id: 'pencil', name: 'ดินสอ', icon: Pencil },
  { id: 'eraser', name: 'ยางลบ', icon: Eraser },
  { id: 'circle', name: 'วงกลม', icon: CircleHelp },
  { id: 'ruler', name: 'ไม้บรรทัด', icon: Ruler },
] as const;
type Tool = typeof tools[number]['id'];

let audio: AudioContext | null = null;
function readSoundSetting() {
  try { return localStorage.getItem('math-hop-sound-enabled') !== 'false'; } catch { return true; }
}
function soundCue(enabled: boolean, tone = 520) {
  if (!enabled) return;
  const AudioCtx = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    audio ??= new AudioCtx();
    const play = () => {
      const osc = audio!.createOscillator(); const gain = audio!.createGain();
      osc.type = 'sine'; osc.frequency.value = tone;
      gain.gain.setValueAtTime(.0001, audio!.currentTime);
      gain.gain.exponentialRampToValueAtTime(.075, audio!.currentTime + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, audio!.currentTime + .11);
      osc.connect(gain); gain.connect(audio!.destination); osc.start(); osc.stop(audio!.currentTime + .12);
    };
    if (audio.state === 'suspended') void audio.resume().then(play).catch(() => undefined);
    else play();
  } catch { /* Audio is optional; game interactions stay available. */ }
}

function niceTime(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600), m = Math.floor(safe % 3600 / 60), s = safe % 60;
  return h ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
function correctAnswer(expected: string, given: string | null) {
  if (given == null || !given.trim()) return false;
  const clean = (v: string) => v.trim().replaceAll(',', '').replace(/[−–]/g, '-').replaceAll(' ', '');
  const a = clean(expected), b = clean(given);
  const fraction = (v: string) => {
    const match = /^([-+]?\d+)\/([-+]?\d+)$/.exec(v);
    if (!match || Number(match[2]) === 0) return Number.NaN;
    return Number(match[1]) / Number(match[2]);
  };
  const n = Number.isFinite(fraction(a)) ? fraction(a) : Number(a);
  const m = Number.isFinite(fraction(b)) ? fraction(b) : Number(b);
  if (a && b && Number.isFinite(n) && Number.isFinite(m)) return Math.abs(n - m) <= Math.max(1e-9, Math.abs(n) * 1e-9);
  return a.toLowerCase() === b.toLowerCase();
}

function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [user, setUser] = useState<User | null>(null);
  const [online, setOnline] = useState<number | null>(null);
  const [grade, setGrade] = useState<Grade | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [question, setQuestion] = useState<GameQuestion | LocalQuestion | null>(null);
  const [questions, setQuestions] = useState<LocalQuestion[]>([]);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selected, setSelected] = useState('');
  const [answerInput, setAnswerInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(40);
  const [roundStart, setRoundStart] = useState(0);
  const [questionStart, setQuestionStart] = useState(0);
  const [roundScore, setRoundScore] = useState(0);
  const [resultElapsed, setResultElapsed] = useState(0);
  const [ranked, setRanked] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [pending, setPending] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [soundOn, setSoundOn] = useState(readSoundSetting);
  const [boardGrade, setBoardGrade] = useState<Grade>('middle');
  const [boardDifficulty, setBoardDifficulty] = useState<Difficulty>('easy');
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [boardLoading, setBoardLoading] = useState(false);
  const [scratchOpen, setScratchOpen] = useState(false);
  const [tool, setTool] = useState<Tool>('pencil');
  const [paperSize, setPaperSize] = useState<'small' | 'medium' | 'large'>('medium');
  const [mobileScratch, setMobileScratch] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scratchRef = useRef<{ active: boolean; start: { x: number; y: number }; last: { x: number; y: number }; tool: Tool; snapshot?: ImageData } | null>(null);
  const strokesRef = useRef<Array<{ tool: Tool; points: Array<{ x: number; y: number }> }>>([]);
  const timerRef = useRef<number | undefined>(undefined);
  const sessionStartRef = useRef(0);
  const answerLockRef = useRef(false);
  const touchSoundRef = useRef<{ button: HTMLButtonElement; at: number } | null>(null);

  const isGoogleUser = Boolean(user && !user.isAnonymous);
  const currentCategory = useMemo(() => `${boardGrade}_${boardDifficulty}`, [boardGrade, boardDifficulty]);

  useEffect(() => {
    if (!firebaseReady) return;
    return watchAuth((nextUser, authError) => {
      setUser(nextUser);
      if (authError) {
        const embedded = /Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
        setError(`เข้าสู่ระบบ Google ไม่สำเร็จ: ${authError}${embedded ? ' · โปรดเปิดหน้านี้ด้วย Chrome หรือ Safari' : ''}`);
      }
    });
  }, []);

  useEffect(() => {
    if (!user) { setOnline(null); return; }
    return watchOnlineCount(user, setOnline);
  }, [user]);

  useEffect(() => {
    if (screen !== 'leaderboard' || !firebaseReady) return;
    setBoardLoading(true);
    loadLeaderboard(currentCategory)
      .then(setBoard)
      .catch(() => setError('อ่านอันดับไม่สำเร็จ ลองตรวจการตั้งค่า Firebase'))
      .finally(() => setBoardLoading(false));
  }, [screen, currentCategory]);

  useEffect(() => {
    if (screen !== 'quiz' || !difficulty || pending) return;
    timerRef.current = window.setInterval(() => {
      const config = difficultyMeta[difficulty];
      const left = difficulty === 'hard' || difficulty === 'prep'
        ? config.time - (Date.now() - sessionStartRef.current) / 1000
        : config.time - (Date.now() - questionStart) / 1000;
      setSecondsLeft(Math.max(0, Math.ceil(left)));
      if (left <= 0) {
        if ((difficulty === 'hard' || difficulty === 'prep') && !sessionId) {
          const local = questions[questionIndex];
          const expired = local ? [
            { prompt: local.prompt, topic: local.topic, response: null, correct: false, status: 'timeout', seconds: Math.max(0, (Date.now() - questionStart) / 1000), answer: local.answer, explanation: local.explanation },
            ...questions.slice(questionIndex + 1).map(item => ({ prompt: item.prompt, topic: item.topic, response: null, correct: false, status: 'unanswered', seconds: 0, answer: item.answer, explanation: item.explanation })),
          ] : [];
          finishRound([...records, ...expired], Date.now() - roundStart);
        } else void answerQuestion(null, true);
      }
    }, 250);
    return () => window.clearInterval(timerRef.current);
    // answerQuestion is intentionally accessed through current render state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, difficulty, questionStart, pending, sessionId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!question?.input || screen !== 'quiz') return;
    inputRef.current?.focus({ preventScroll: true });
  }, [question, screen]);

  useEffect(() => {
    if (screen !== 'quiz' || difficulty !== 'prep' || !scratchOpen) return;
    const pickTool = (event: KeyboardEvent) => {
      if (!['1', '2', '3', '4'].includes(event.key) || (event.target as HTMLElement).closest('input,button,textarea')) return;
      setTool(tools[Number(event.key) - 1].id);
    };
    window.addEventListener('keydown', pickTool);
    return () => window.removeEventListener('keydown', pickTool);
  }, [screen, difficulty, scratchOpen]);

  useEffect(() => {
    if (!scratchOpen || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const resize = () => {
      const rect = canvas.getBoundingClientRect(); if (!rect.width || !rect.height) return;
      const image = document.createElement('canvas'); image.width = canvas.width; image.height = canvas.height;
      image.getContext('2d')?.drawImage(canvas, 0, 0);
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
      const context = canvas.getContext('2d'); if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0); context.drawImage(image, 0, 0, rect.width, rect.height);
    };
    resize(); window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [scratchOpen, mobileScratch]);

  useEffect(() => {
    const root = document.documentElement;
    const hover = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const button = (event.target as HTMLElement).closest('button');
      if (button && !button.disabled) soundCue(soundOn, 740);
    };
    const tap = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      const button = (event.target as HTMLElement).closest('button');
      if (button && !button.disabled) {
        touchSoundRef.current = { button, at: performance.now() };
        soundCue(soundOn, button.dataset.sound === 'start' ? 640 : 520);
      }
    };
    const click = (event: MouseEvent) => {
      const button = (event.target as HTMLElement).closest('button');
      if (!button || button.disabled) return;
      const lastTouch = touchSoundRef.current;
      const wasTouch = event.detail > 0 && lastTouch?.button === button && performance.now() - lastTouch.at < 900;
      if (!wasTouch) soundCue(soundOn, button.dataset.sound === 'start' ? 640 : 520);
      touchSoundRef.current = null;
    };
    root.addEventListener('pointerover', hover); root.addEventListener('pointerdown', tap, true); root.addEventListener('click', click, true);
    return () => { root.removeEventListener('pointerover', hover); root.removeEventListener('pointerdown', tap, true); root.removeEventListener('click', click, true); };
  }, [soundOn]);

  function navigate(next: Screen) {
    setError(''); setScreen(next); window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function beginRound() {
    if (!grade || !difficulty) return;
    setStarting(true);
    setError(''); setRecords([]); setQuestionIndex(0); setRoundScore(0); setSelected(''); setAnswerInput('');
    setRanked(false); setSessionId(''); setMobileScratch(false); setScratchOpen(difficulty === 'prep');
    setTool('pencil'); setPaperSize('medium'); strokesRef.current = [];
    const start = Date.now(); sessionStartRef.current = start; setRoundStart(start); setQuestionStart(start);
    const localQuestions = generateQuestions(grade, difficulty) as LocalQuestion[];
    setQuestions(localQuestions);
    setQuestion(localQuestions[0]);
    setSecondsLeft(difficultyMeta[difficulty].time);
    if (firebaseReady && isGoogleUser) {
      try {
        const session = await startRankedRound(grade, difficulty);
        setSessionId(session.sessionId); setRanked(session.ranked); setQuestion(session.question);
        sessionStartRef.current = Date.now(); setRoundStart(Date.now()); setQuestionStart(Date.now());
        setSecondsLeft(session.questionSeconds ?? session.totalSeconds ?? difficultyMeta[difficulty].time);
      } catch (cause) {
        setToast(`เริ่มรอบจัดอันดับไม่ได้: ${cause instanceof Error ? cause.message : 'ระบบ Firebase ไม่พร้อม'} — เล่นแบบไม่จัดอันดับได้`);
      }
    }
    navigate('quiz');
    setStarting(false);
  }

  function goNextLocal(response: string | null, timedOut = false) {
    const local = questions[questionIndex];
    if (!local || !difficulty) return;
    const seconds = Math.max(0, (Date.now() - questionStart) / 1000);
    const isCorrect = correctAnswer(local.answer, response);
    const record: RecordRow = { prompt: local.prompt, topic: local.topic, response, correct: isCorrect, status: timedOut ? 'timeout' : isCorrect ? 'correct' : 'wrong', seconds, answer: local.answer, explanation: local.explanation };
    const updated = [...records, record]; setRecords(updated);
    if (isCorrect) setRoundScore(score => score + difficultyMeta[difficulty].points);
    if (questionIndex >= 14) { finishRound(updated, Date.now() - roundStart); return; }
    const nextIndex = questionIndex + 1; setQuestionIndex(nextIndex); setQuestion(localQuestionsAt(nextIndex)); setQuestionStart(Date.now()); setSecondsLeft(difficultyMeta[difficulty].time); setSelected(''); setAnswerInput('');
  }

  function localQuestionsAt(index: number) { return questions[index] ?? null; }

  async function answerQuestion(responseOverride?: string | null, timedOut = false) {
    if (answerLockRef.current || pending || screen !== 'quiz') return;
    answerLockRef.current = true;
    const response = responseOverride === undefined ? (question?.input ? answerInput.trim() : selected) : responseOverride;
    if (response == null && !timedOut) { answerLockRef.current = false; return; }
    if (sessionId && firebaseReady) {
      setPending(true); window.clearInterval(timerRef.current);
      try {
        const result: AnswerResult = await submitRankedAnswer(sessionId, questionIndex, response);
        if (result.correct && difficulty) setRoundScore(score => score + difficultyMeta[difficulty].points);
        const currentPrompt = question?.prompt ?? '';
        const currentTopic = question?.topic ?? '';
        const row: RecordRow = { prompt: currentPrompt, topic: currentTopic, response, correct: result.correct, status: response == null ? 'timeout' : result.correct ? 'correct' : 'wrong', seconds: Math.max(0, (Date.now() - questionStart) / 1000), answer: result.answer, explanation: result.explanation };
        const updated = [...records, row]; setRecords(updated);
        if (result.done) {
          setRanked(Boolean(result.ranked)); setRoundScore(result.score ?? roundScore); setResultElapsed((result.elapsedMs ?? Date.now() - roundStart) / 1000);
          if (result.records) setRecords(result.records.map(item => ({ prompt: item.prompt, topic: item.topic, response: item.response, correct: item.correct, status: item.status, seconds: item.seconds, answer: item.answer, explanation: item.explanation })));
          setScreen('result'); setScratchOpen(false); return;
        }
        if (result.question) setQuestion(result.question);
        if (typeof result.questionIndex === 'number') setQuestionIndex(result.questionIndex);
        setQuestionStart(Date.now()); setSecondsLeft(difficulty ? difficultyMeta[difficulty].time : 40); setAnswerInput(''); setSelected('');
      } catch (cause) {
        setError(`ส่งคำตอบไม่สำเร็จ: ${cause instanceof Error ? cause.message : 'โปรดลองอีกครั้ง'}`);
        setQuestionStart(Date.now());
      } finally { setPending(false); answerLockRef.current = false; }
      return;
    }
    goNextLocal(response, timedOut);
    answerLockRef.current = false;
  }

  function finishRound(finalRecords: RecordRow[], elapsedMs: number) {
    window.clearInterval(timerRef.current); setRecords(finalRecords); setResultElapsed(elapsedMs / 1000); setScreen('result'); setScratchOpen(false); setMobileScratch(false);
  }

  function exitRound() {
    window.clearInterval(timerRef.current); setQuestion(null); setScratchOpen(false); setSessionId(''); setRanked(false); navigate('home');
  }

  async function handleGoogleLogin() {
    if (!firebaseReady) { setToast('ระบบบัญชียังไม่พร้อม กรุณาตั้งค่า Firebase ตามไฟล์ README'); return; }
    try { await loginWithGoogle(); }
    catch (cause) {
      const embedded = /Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent);
      setError(`เข้าสู่ระบบไม่สำเร็จ: ${cause instanceof Error ? cause.message : 'โปรดลองอีกครั้ง'}${embedded ? ' · แตะเมนูของเบราว์เซอร์แล้วเลือกเปิดด้วย Chrome หรือ Safari' : ''}`);
    }
  }

  async function handleLogout() {
    try { await logoutGoogle(); setToast('ออกจากระบบแล้ว เล่นต่อแบบผู้เยี่ยมชมได้'); }
    catch { setError('ออกจากระบบไม่สำเร็จ กรุณาลองใหม่'); }
  }

  async function chooseDifficulty(value: Difficulty) {
    setDifficulty(value); setError('');
  }

  function toggleSound() {
    setSoundOn(value => { const next = !value; try { localStorage.setItem('math-hop-sound-enabled', String(next)); } catch { /* Keep audio available for this visit. */ } if (next) soundCue(true); return next; });
  }

  const canRank = firebaseReady && isGoogleUser;
  const correctCount = records.filter(row => row.correct).length;
  const maxScore = difficulty ? 15 * difficultyMeta[difficulty].points : 15;
  const accuracy = records.length ? Math.round(correctCount / records.length * 100) : 0;

  return <div className="app-shell">
    <div className="ambient ambient-a" /><div className="ambient ambient-b" />
    <div className="math-doodles" aria-hidden="true"><i>π</i><i>∑</i><i>√</i><i>÷</i><i>∞</i><i>×</i></div>
    <header className="topbar wrap">
      <button className="brand" onClick={() => navigate('home')} aria-label="กลับหน้าแรก"><span className="brand-mark">∑</span><span>math<span className="brand-accent">hop</span><small>THE MATH PLAYGROUND</small></span></button>
      <nav className="main-nav"><button className={screen === 'home' ? 'nav-link active' : 'nav-link'} onClick={() => navigate('home')}>หน้าแรก</button><button className={screen === 'leaderboard' ? 'nav-link active' : 'nav-link'} onClick={() => navigate('leaderboard')}><Trophy size={16} />อันดับ</button></nav>
      <div className="top-tools">
        <div className="online-pill"><span className="online-dot" /><span>{online == null ? '—' : online.toLocaleString('th-TH')}</span><small>ออนไลน์</small></div>
        <button className="icon-button sound-button" onClick={toggleSound} aria-label={soundOn ? 'ปิดเสียง' : 'เปิดเสียง'}>{soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}</button>
        {isGoogleUser ? <button className="account-button" onClick={handleLogout} title="ออกจากระบบ"><img src={user?.photoURL || ''} alt="" onError={event => { event.currentTarget.style.display = 'none'; }} /><span>{user?.displayName || 'บัญชี Google'}</span><LogOut size={15} /></button> : <button className="login-button" onClick={handleGoogleLogin}><LogIn size={16} />เข้าสู่ระบบ Google</button>}
      </div>
    </header>

    {!firebaseReady && <div className="setup-banner wrap"><span className="setup-icon"><Activity size={17} /></span><span><strong>โหมดทดลองในเครื่อง</strong><br />เข้าสู่ระบบ, สถานะออนไลน์ และอันดับจะเปิดใช้เมื่อเชื่อมต่อ Firebase</span><button onClick={() => setToast('คัดลอก .env.example เป็น .env.local แล้วกรอกค่า Firebase ก่อน deploy')}>ตั้งค่าระบบ <ArrowRight size={14} /></button></div>}
    {error && <div className="error-toast wrap" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="ปิด"><X size={16} /></button></div>}

    <main className="main wrap">
      {screen === 'home' && <section className="home-screen">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles size={15} /> MATH, BUT MAKE IT FUN</div>
          <h1>เปลี่ยนโจทย์<br />ให้เป็น<span className="gradient-text">การผจญภัย</span></h1>
          <p>คิดให้ไว วางแผนให้ดี แล้วกระโดดข้ามทุกสมการไปด้วยกัน</p>
          <div className="hero-actions"><button className="primary-button" data-sound="start" onClick={() => navigate('grade')}>เริ่มเล่นเลย <ArrowRight size={19} /></button><button className="ghost-button" onClick={() => navigate('leaderboard')}><Trophy size={17} /> ดูอันดับ</button></div>
          <div className="hero-proof"><span className="proof-avatars"><b>π</b><b>√</b><b>∑</b></span><span>15 ข้อต่อรอบ · มีโจทย์ให้เลือก 8 หมวด</span></div>
        </div>
        <div className="hero-visual">
          <div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" />
          <div className="float-symbol symbol-plus">+</div><div className="float-symbol symbol-root">√</div><div className="float-symbol symbol-pi">π</div>
          <div className="formula-card"><div className="formula-top"><span className="live-label"><i /> QUICK CHALLENGE</span><span className="formula-spark">✦</span></div><div className="formula">3x + 4 <span>=</span> 19</div><div className="formula-answer"><span><Check size={15} />คำตอบพร้อมแล้ว</span><strong>x = 5</strong></div><div className="formula-lines"><i /><i /><i /></div></div>
          <div className="stat-float stat-float-one"><span className="float-icon orange"><GraduationCap size={17} /></span><span><strong>8 โหมด</strong><small>เลือกได้ตามสไตล์</small></span></div>
          <div className="stat-float stat-float-two"><span className="float-icon mint"><Activity size={17} /></span><span><strong>{online ?? '—'} ออนไลน์</strong><small>มาเล่นด้วยกัน</small></span></div>
        </div>
        <div className="feature-strip"><Feature icon={<BookOpen />} title="โจทย์ไม่ซ้ำ" copy="ฝึกได้เรื่อย ๆ ทุกวัน" /><Feature icon={<Clock3 />} title="จับเวลาสนุก" copy="แข่งกับตัวเองในทุกข้อ" /><Feature icon={<Trophy />} title="ไต่อันดับ" copy="ล็อกอินเพื่อเก็บคะแนน" /></div>
      </section>}

      {screen === 'grade' && <section className="selection-layout"><StepHeader step="01 / เลือกระดับชั้น" title="ตอนนี้เรียนอยู่ระดับไหน?" copy="เลือกโลกคณิตศาสตร์ที่อยากออกผจญภัย" onBack={() => navigate('home')} /><div className="choice-grid grade-grid">
        <ChoiceCard selected={grade === 'middle'} icon="🧩" title="มัธยมต้น" copy="พื้นฐานและโจทย์ประยุกต์ ม.1–ม.3" note="MIDDLE SCHOOL" onClick={() => setGrade('middle')} />
        <ChoiceCard selected={grade === 'high'} icon="🚀" title="มัธยมปลาย" copy="ฟังก์ชัน พีชคณิต และแคลคูลัส ม.4–ม.6" note="HIGH SCHOOL" onClick={() => setGrade('high')} />
      </div><div className="step-actions"><button className="ghost-button" onClick={() => navigate('home')}><ArrowLeft size={16} />กลับ</button><button className="primary-button" disabled={!grade} onClick={() => navigate('difficulty')}>เลือกระดับความยาก <ArrowRight size={18} /></button></div></section>}

      {screen === 'difficulty' && <section className="selection-layout"><StepHeader step="02 / เลือกความท้าทาย" title="พร้อมลุยระดับไหน?" copy={`${grade ? gradeTitle[grade] : ''} · 15 ข้อต่อรอบ`} onBack={() => navigate('grade')} /><div className="choice-grid difficulty-grid">
        {difficulties.map(level => <ChoiceCard key={level} selected={difficulty === level} icon={difficultyMeta[level].icon} title={difficultyMeta[level].title} copy={difficultyMeta[level].description} note={`${level === 'easy' || level === 'medium' ? `ข้อละ ${difficultyMeta[level].time} วินาที` : `รวม ${Math.round(difficultyMeta[level].time / 60)} นาที`} · ${difficultyMeta[level].points} คะแนน/ข้อ`} onClick={() => void chooseDifficulty(level)} />)}
      </div><div className="step-actions"><button className="ghost-button" onClick={() => navigate('grade')}><ArrowLeft size={16} />เปลี่ยนชั้น</button><button className="primary-button" disabled={!difficulty || starting} onClick={() => void beginRound()}>{starting ? 'กำลังเตรียม…' : canRank ? 'เริ่มรอบเก็บคะแนน' : 'เริ่มทำโจทย์'} <ArrowRight size={18} /></button></div>{!isGoogleUser && <p className="rank-hint"><LogIn size={14} /> ล็อกอิน Google ก่อนเริ่ม เพื่อบันทึกคะแนนลงอันดับ</p>}</section>}

      {screen === 'quiz' && question && difficulty && <section className="play-layout">
        <div className="play-header"><button className="icon-button back-icon" onClick={exitRound} aria-label="ออกจากเกม"><ArrowLeft size={19} /></button><div className="play-mode"><span>{grade ? gradeTitle[grade] : ''}</span><b>·</b><span>{difficultyMeta[difficulty].title}</span>{ranked && <em><Trophy size={12} /> RANKED</em>}</div><div className="play-actions"><button className="soft-button" onClick={() => setScratchOpen(value => !value)}>{scratchOpen ? <X size={16} /> : <Pencil size={16} />}{scratchOpen ? 'ปิดกระดาษ' : 'กระดาษทด'}</button><button className="exit-button" onClick={exitRound}>ออกจากเกม</button></div></div>
        {scratchOpen && <div className="mobile-scratch-tabs"><button className={!mobileScratch ? 'selected' : ''} onClick={() => setMobileScratch(false)}>โจทย์</button><button className={mobileScratch ? 'selected' : ''} onClick={() => setMobileScratch(true)}>กระดาษทด</button></div>}
        <div className={scratchOpen ? 'play-columns with-scratch' : 'play-columns'}>
          <div className={mobileScratch ? 'question-panel hidden-mobile' : 'question-panel'}>
            <div className="quiz-meta"><span className="question-number">ข้อ {questionIndex + 1} <i>/</i> 15</span><span className="topic-chip">{question.topic}</span><span className={secondsLeft < 15 ? 'timer-chip urgent' : 'timer-chip'}><Clock3 size={15} />{niceTime(secondsLeft)}</span></div>
            <div className="progress-track"><div style={{ width: `${(questionIndex + 1) / 15 * 100}%` }} /></div>
            <div className="question-card"><div className="question-index">CHALLENGE {String(questionIndex + 1).padStart(2, '0')}</div><h2>{question.prompt}</h2><p>ค่อย ๆ คิด แล้วเลือกคำตอบที่มั่นใจที่สุด</p>
              {question.choices && <div className="answer-options">{question.choices.map((option, index) => <button key={`${option}-${index}`} className={selected === option ? 'answer-option selected' : 'answer-option'} onClick={() => setSelected(option)}><span>{String.fromCharCode(65 + index)}</span>{option}</button>)}</div>}
              {question.input && <form className="answer-form" onSubmit={event => { event.preventDefault(); void answerQuestion(); }}><input ref={inputRef} value={answerInput} onChange={event => setAnswerInput(event.target.value)} placeholder="พิมพ์คำตอบของคุณ..." aria-label="คำตอบ" /><span className="answer-unit">คำตอบ</span></form>}
            </div>
            <div className="question-footer"><span><Sparkles size={14} /> {ranked ? 'คำตอบตรวจโดยระบบจัดอันดับ' : 'ฝึกฝนในโหมดไม่จัดอันดับ'}</span><button className="primary-button submit-button" disabled={pending || (!question.input && !selected) || (question.input && !answerInput.trim())} onClick={() => void answerQuestion()}>{pending ? 'กำลังตรวจ…' : 'ส่งคำตอบ'} <ArrowRight size={17} /></button></div>
          </div>
          {scratchOpen && <ScratchPad visible={!mobileScratch || window.matchMedia('(min-width: 801px)').matches} refCanvas={canvasRef} tool={tool} setTool={setTool} paperSize={paperSize} setPaperSize={setPaperSize} strokesRef={strokesRef} scratchRef={scratchRef} />}
        </div>
      </section>}

      {screen === 'result' && <section className="result-layout"><div className="result-icon"><Award size={34} /></div><span className="eyebrow">ROUND COMPLETE</span><h1>{correctCount >= 13 ? 'ทำได้ยอดเยี่ยม!' : correctCount >= 8 ? 'เก่งมาก ไปต่อได้อีก!' : 'จบรอบแล้ว เก่งมาก!'}</h1><p className="result-copy">{grade ? gradeTitle[grade] : ''} · {difficulty ? difficultyMeta[difficulty].title : ''}</p><div className="result-stats"><div><small>คะแนน</small><strong>{roundScore} <i>/ {maxScore}</i></strong></div><div><small>ตอบถูก</small><strong>{correctCount}<i> / 15</i></strong></div><div><small>ความแม่นยำ</small><strong>{accuracy}<i>%</i></strong></div><div><small>เวลาเฉลี่ย / ข้อ</small><strong>{niceTime(resultElapsed / Math.max(records.length, 1))}</strong></div></div>
        <div className={ranked ? 'ranking-receipt saved' : 'ranking-receipt'}>{ranked ? <><Trophy size={18} /><span><strong>ส่งคะแนนเข้าอันดับแล้ว</strong><small>ดูตำแหน่งของคุณในตารางอันดับ</small></span><Check size={18} /></> : <><Users size={18} /><span><strong>รอบนี้ยังไม่ถูกนับอันดับ</strong><small>{isGoogleUser ? 'รอบนี้ไม่ได้ตรวจผ่านระบบจัดอันดับ เริ่มรอบใหม่เพื่อส่งคะแนน' : 'เข้าสู่ระบบ Google ก่อนเริ่มรอบเพื่อส่งคะแนน'}</small></span>{!isGoogleUser && <button onClick={handleGoogleLogin}>ล็อกอิน</button>}</>}</div>
        <details className="review-details"><summary>ดูเฉลยทั้ง 15 ข้อ <ChevronDown size={16} /></summary><div className="review-list">{records.map((row, index) => <article className="review-row" key={`${index}-${row.prompt}`}><span className={row.correct ? 'review-status good' : 'review-status bad'}>{row.correct ? <Check size={13} /> : <X size={13} />}</span><div><strong>ข้อ {index + 1} · {row.topic}</strong><p>{row.prompt}</p><small>คำตอบ: {row.answer || 'ไม่ได้ตอบ'} — {row.explanation}</small></div></article>)}</div></details>
        <div className="result-actions"><button className="ghost-button" onClick={() => navigate('leaderboard')}><Trophy size={16} /> ดูอันดับ</button><button className="primary-button" onClick={() => navigate('home')}>กลับหน้าแรก <ArrowRight size={17} /></button></div>
      </section>}

      {screen === 'leaderboard' && <section className="leaderboard-layout"><div className="board-heading"><div><span className="eyebrow"><Trophy size={14} /> THE HALL OF FAME</span><h1>ตาราง<span className="gradient-text">อันดับ</span></h1><p>นักคิดตัวจริงจากทุกสนาม กำลังไต่อันดับขึ้นมา</p></div><div className="board-live"><span className="online-dot" /><strong>{online ?? '—'}</strong><small>คนออนไลน์</small></div></div><div className="board-filters"><label>ระดับชั้น<select value={boardGrade} onChange={event => setBoardGrade(event.target.value as Grade)}><option value="middle">มัธยมต้น</option><option value="high">มัธยมปลาย</option></select></label><label>ความยาก<select value={boardDifficulty} onChange={event => setBoardDifficulty(event.target.value as Difficulty)}>{difficulties.map(item => <option key={item} value={item}>{difficultyMeta[item].title}</option>)}</select></label><span className="board-category">{boardGrade === 'middle' ? 'MIDDLE' : 'HIGH'} · {boardDifficulty.toUpperCase()}</span></div>
        {!firebaseReady ? <div className="empty-board"><span>🔌</span><h2>อันดับกำลังรอเปิดสนาม</h2><p>เชื่อมต่อ Firebase เพื่อเปิดระบบบัญชีและตารางคะแนนทั่วโลก</p></div> : boardLoading ? <div className="empty-board"><span className="loader" /><h2>กำลังโหลดอันดับ</h2></div> : board.length ? <div className="leaderboard-table"><div className="table-head"><span>อันดับ / ผู้เล่น</span><span>คะแนน</span><span>เวลา</span></div>{board.map((entry, index) => <div className={`table-row ${entry.uid === user?.uid ? 'self' : ''}`} key={entry.uid}><span className="player-cell"><b className={`rank-number rank-${index + 1}`}>{index < 3 ? ['🥇', '🥈', '🥉'][index] : String(index + 1).padStart(2, '0')}</b>{entry.photoURL ? <img src={entry.photoURL} alt="" /> : <i className="avatar-placeholder">{entry.displayName?.slice(0, 1) || 'M'}</i>}<strong>{entry.displayName || 'นักคณิตศาสตร์'}{entry.uid === user?.uid && <small>คุณ</small>}</strong></span><strong className="score-cell">{entry.score}<small> / {entry.maxScore}</small></strong><span className="time-cell">{niceTime(entry.elapsedMs / 1000)}</span></div>)}</div> : <div className="empty-board"><span>✨</span><h2>เป็นคนแรกที่ติดอันดับ!</h2><p>เล่นรอบนี้ให้จบ แล้วคะแนนของคุณจะปรากฏที่นี่</p><button className="primary-button" onClick={() => navigate('grade')}>เริ่มชาเลนจ์ <ArrowRight size={17} /></button></div>}
        {!isGoogleUser && firebaseReady && <div className="board-login-callout"><span><LogIn size={17} /> อยากเห็นชื่อคุณบนกระดาน?</span><button onClick={handleGoogleLogin}>เข้าสู่ระบบ Google <ArrowRight size={15} /></button></div>}
      </section>}
    </main>

    <footer className="footer wrap"><span>© 2026 MATH HOP LAB</span><span>THINK PLAY GROW <i>✦</i></span><a href="https://github.com/" target="_blank" rel="noreferrer" aria-label="GitHub"><Github size={16} /></a></footer>
    {toast && <div className="toast-message" role="status">{toast}<button onClick={() => setToast('')}><X size={14} /></button></div>}
  </div>;
}

function Feature({ icon, title, copy }: { icon: React.ReactNode; title: string; copy: string }) {
  return <article className="feature-item"><span className="feature-icon">{icon}</span><span><strong>{title}</strong><small>{copy}</small></span></article>;
}
function StepHeader({ step, title, copy, onBack }: { step: string; title: string; copy: string; onBack: () => void }) {
  return <div className="step-heading"><button className="icon-button" onClick={onBack} aria-label="ย้อนกลับ"><ArrowLeft size={19} /></button><span className="step-number">{step}</span><h1>{title}</h1><p>{copy}</p></div>;
}
function ChoiceCard({ selected, icon, title, copy, note, onClick }: { selected: boolean; icon: string; title: string; copy: string; note: string; onClick: () => void }) {
  return <button className={selected ? 'choice-card selected' : 'choice-card'} onClick={onClick}><span className="choice-icon">{icon}</span><span className="choice-note">{note}</span><strong>{title}</strong><small>{copy}</small><span className="choice-check">{selected ? <Check size={16} /> : <ArrowRight size={16} />}</span></button>;
}

function ScratchPad({ visible, refCanvas, tool, setTool, paperSize, setPaperSize, strokesRef, scratchRef }: {
  visible: boolean; refCanvas: React.RefObject<HTMLCanvasElement | null>; tool: Tool; setTool: (tool: Tool) => void;
  paperSize: 'small' | 'medium' | 'large'; setPaperSize: (size: 'small' | 'medium' | 'large') => void;
  strokesRef: React.MutableRefObject<Array<{ tool: Tool; points: Array<{ x: number; y: number }> }>>;
  scratchRef: React.MutableRefObject<{ active: boolean; start: { x: number; y: number }; last: { x: number; y: number }; tool: Tool; snapshot?: ImageData } | null>;
}) {
  const [position, setPosition] = useState<{ left: number; top: number; width: number } | null>(null);
  const dragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number; width: number; height: number; originLeft: number; originTop: number; left: number; top: number; floating: boolean } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const lockOnSmallScreen = () => {
      if (window.matchMedia('(max-width: 800px)').matches) { setPosition(null); dragRef.current = null; }
    };
    window.addEventListener('resize', lockOnSmallScreen);
    return () => window.removeEventListener('resize', lockOnSmallScreen);
  }, []);
  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia('(max-width: 800px)').matches || event.button !== 0) return;
    const card = event.currentTarget.closest('.scratch-card');
    if (!(card instanceof HTMLElement)) return;
    const rect = card.getBoundingClientRect();
    dragRef.current = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top, width: rect.width, height: rect.height, originLeft: rect.left, originTop: rect.top, left: rect.left, top: rect.top, floating: position !== null };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragPreview(null);
  };
  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const left = Math.max(0, Math.min(window.innerWidth - drag.width, event.clientX - drag.offsetX));
    const top = Math.max(0, Math.min(window.innerHeight - drag.height, event.clientY - drag.offsetY));
    drag.left = left;
    drag.top = top;
    if (drag.floating) setPosition({ left, top, width: drag.width });
    else setDragPreview({ x: left - drag.originLeft, y: top - drag.originTop });
  };
  const stopDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (drag?.pointerId !== event.pointerId) return;
    if (!drag.floating) setPosition({ left: drag.left, top: drag.top, width: drag.width });
    dragRef.current = null;
    setDragPreview(null);
  };
  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget, rect = canvas.getBoundingClientRect(), ctx = canvas.getContext('2d'); if (!ctx) return;
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    if (event.type === 'pointerdown') {
      canvas.setPointerCapture(event.pointerId);
      scratchRef.current = { active: true, start: point, last: point, tool, snapshot: ctx.getImageData(0, 0, canvas.width, canvas.height) };
      if (tool === 'pencil' || tool === 'eraser') { ctx.beginPath(); ctx.moveTo(point.x, point.y); }
      return;
    }
    const drawing = scratchRef.current; if (!drawing?.active) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (drawing.tool === 'pencil' || drawing.tool === 'eraser') {
      ctx.globalCompositeOperation = drawing.tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = '#2774cd'; ctx.lineWidth = drawing.tool === 'eraser' ? 18 : 2.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineTo(point.x, point.y); ctx.stroke();
    } else {
      if (drawing.snapshot) ctx.putImageData(drawing.snapshot, 0, 0);
      ctx.beginPath(); ctx.globalCompositeOperation = 'source-over'; ctx.strokeStyle = '#2774cd'; ctx.lineWidth = 2.7;
      if (drawing.tool === 'circle') {
        const rx = (point.x - drawing.start.x) / 2, ry = (point.y - drawing.start.y) / 2;
        ctx.ellipse(drawing.start.x + rx, drawing.start.y + ry, Math.max(1, Math.abs(rx)), Math.max(1, Math.abs(ry)), 0, 0, Math.PI * 2);
      } else { ctx.moveTo(drawing.start.x, drawing.start.y); ctx.lineTo(point.x, point.y); }
      ctx.stroke();
    }
    drawing.last = point;
    if (event.type === 'pointerup' || event.type === 'pointercancel') {
      drawing.active = false;
      if (drawing.tool === 'pencil' || drawing.tool === 'eraser') strokesRef.current.push({ tool: drawing.tool, points: [drawing.start, point] });
    }
  };
  const card = <aside className={`scratch-card ${visible ? '' : 'hidden-mobile'} size-${paperSize}`} style={position ? { position: 'fixed', left: position.left, top: position.top, width: position.width, zIndex: 25 } : dragPreview ? { transform: `translate3d(${dragPreview.x}px, ${dragPreview.y}px, 0)` } : undefined}>
    <div className="scratch-heading" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag}><span>📝 กระดาษทด</span><small>ลากแถบนี้เพื่อย้าย</small></div>
    <div className="scratch-sheet"><canvas ref={refCanvas} onPointerDown={draw} onPointerMove={draw} onPointerUp={draw} onPointerCancel={draw} /></div>
    <div className="scratch-controls"><div className="paper-sizes">{(['small', 'medium', 'large'] as const).map(size => <button className={paperSize === size ? 'active' : ''} key={size} onClick={() => setPaperSize(size)}>{size === 'small' ? 'เล็ก' : size === 'medium' ? 'กลาง' : 'ใหญ่'}</button>)}</div><div className="scratch-tools">{tools.map(item => { const Icon = item.icon; return <button key={item.id} className={tool === item.id ? 'active' : ''} onClick={() => setTool(item.id)} aria-label={item.name}><Icon size={17} /><span>{item.name}</span></button>; })}</div><button className="clear-paper" onClick={() => { const canvas = refCanvas.current; canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height); strokesRef.current = []; }}>ล้างกระดาษ</button></div>
  </aside>;
  return position ? createPortal(card, document.body) : card;
}

export default App;

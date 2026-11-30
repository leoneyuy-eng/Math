import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInAnonymously, GoogleAuthProvider,
  signInWithPopup, signInWithRedirect, linkWithPopup, linkWithRedirect, getRedirectResult, signOut,
  type Auth, type User,
} from 'firebase/auth';
import { getDatabase, onDisconnect, onValue, ref, remove, set, type Database } from 'firebase/database';
import type { Firestore } from 'firebase/firestore/lite';
import type { Functions } from 'firebase/functions';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebaseReady = Object.values(config).every(Boolean);
let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let database: Database | null = null;
let firestore: Firestore | null = null;
let functions: Functions | null = null;
let anonymousSignIn: Promise<unknown> | null = null;

if (firebaseReady) {
  app = initializeApp(config);
  auth = getAuth(app);
  database = getDatabase(app);
}

export function watchAuth(callback: (user: User | null, error?: string) => void) {
  if (!auth) return () => {};
  let redirectError = '';
  const redirectResult = getRedirectResult(auth).catch(async error => {
    if (error?.code === 'auth/credential-already-in-use') {
      try { await signInWithRedirect(auth!, new GoogleAuthProvider()); }
      catch (fallbackError) {
        redirectError = fallbackError instanceof Error ? fallbackError.message : 'Google sign-in could not be completed';
        callback(auth?.currentUser ?? null, redirectError);
      }
    } else {
      redirectError = error instanceof Error ? error.message : 'Google sign-in could not be completed';
      callback(auth?.currentUser ?? null, redirectError);
    }
    return undefined;
  });
  const stop = onAuthStateChanged(auth, async user => {
    if (!user) {
      try {
        await redirectResult;
        if (!auth?.currentUser) await ensureAnonymousUser();
        callback(auth?.currentUser ?? null, redirectError || undefined);
        redirectError = '';
      }
      catch { callback(null, 'ไม่สามารถสร้างเซสชันผู้เยี่ยมชมได้'); }
      return;
    }
    callback(user);
  });
  return stop;
}

export async function loginWithGoogle() {
  if (!auth) throw new Error('ยังไม่ได้ตั้งค่า Firebase');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const isMobile = window.matchMedia('(pointer: coarse), (max-width: 800px)').matches;
  const currentUser = auth.currentUser;
  if (currentUser?.isAnonymous) {
    await clearCurrentPresence(currentUser.uid);
    if (isMobile) {
      try { await linkWithRedirect(currentUser, provider); }
      catch (error) { await restoreCurrentPresence(currentUser.uid); throw error; }
    } else {
      try { await linkWithPopup(currentUser, provider); }
      catch (error) {
        if (error?.code === 'auth/credential-already-in-use') await signInWithPopup(auth, provider);
        else { await restoreCurrentPresence(currentUser.uid); throw error; }
      }
    }
    return;
  }
  if (isMobile) await signInWithRedirect(auth, provider);
  else await signInWithPopup(auth, provider);
}

export async function logoutGoogle() {
  if (!auth) return;
  if (auth.currentUser) await clearCurrentPresence(auth.currentUser.uid);
  await signOut(auth);
  await ensureAnonymousUser();
}

async function ensureAnonymousUser() {
  if (!auth || auth.currentUser) return auth?.currentUser;
  anonymousSignIn ??= signInAnonymously(auth).finally(() => { anonymousSignIn = null; });
  return anonymousSignIn;
}

async function clearCurrentPresence(uid: string) {
  if (!database) return;
  const sessionRef = ref(database, `presence/${uid}/${getSessionId()}`);
  await onDisconnect(sessionRef).cancel().catch(() => undefined);
  await remove(sessionRef).catch(() => undefined);
}
async function restoreCurrentPresence(uid: string) {
  if (!database) return;
  const sessionRef = ref(database, `presence/${uid}/${getSessionId()}`);
  await onDisconnect(sessionRef).remove().then(() => set(sessionRef, true)).catch(() => undefined);
}

export function watchOnlineCount(user: User, callback: (count: number) => void) {
  if (!database) return () => {};
  const sessionId = getSessionId();
  const sessionRef = ref(database, `presence/${user.uid}/${sessionId}`);
  const connectionRef = ref(database, '.info/connected');
  const stopConnection = onValue(connectionRef, snapshot => {
    if (!snapshot.val()) return;
    void onDisconnect(sessionRef).remove().then(() => set(sessionRef, true)).catch(() => undefined);
  });
  const stopCount = onValue(ref(database, 'presence'), snapshot => {
    const value = snapshot.val() as Record<string, Record<string, boolean>> | null;
    callback(Object.values(value ?? {}).filter(sessions => Object.keys(sessions ?? {}).length > 0).length);
  });
  return () => { stopConnection(); stopCount(); void remove(sessionRef).catch(() => undefined); };
}

function getSessionId() {
  const key = 'math-hop-session-id';
  try {
    let id = sessionStorage.getItem(key);
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem(key, id); }
    return id;
  } catch { return crypto.randomUUID(); }
}

export type Grade = 'middle' | 'high';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'prep';
export type GameQuestion = { prompt: string; topic: string; input: boolean; choices: string[] | null; explanation?: string };
export type RoundStart = { sessionId: string; question: GameQuestion; questionIndex: number; startedAt: number; questionSeconds: number | null; totalSeconds: number | null; ranked: boolean };
export type AnswerResult = { done: boolean; correct: boolean; answer: string; explanation: string; question?: GameQuestion; questionIndex?: number; score?: number; maxScore?: number; elapsedMs?: number; records?: Array<{ response: string | null; correct: boolean; status: string; seconds: number; answer: string; explanation: string; topic: string; prompt: string }>; ranked?: boolean; rankMessage?: string };

export async function startRankedRound(grade: Grade, difficulty: Difficulty) {
  if (!app) throw new Error('Firebase Functions ยังไม่พร้อม');
  const [{ getFunctions, httpsCallable }] = await Promise.all([import('firebase/functions')]);
  functions ??= getFunctions(app, 'asia-southeast1');
  return (await httpsCallable<{ grade: Grade; difficulty: Difficulty }, RoundStart>(functions, 'startRankedRound')({ grade, difficulty })).data;
}

export async function submitRankedAnswer(sessionId: string, questionIndex: number, response: string | null) {
  if (!app) throw new Error('Firebase Functions ยังไม่พร้อม');
  const [{ getFunctions, httpsCallable }] = await Promise.all([import('firebase/functions')]);
  functions ??= getFunctions(app, 'asia-southeast1');
  return (await httpsCallable<{ sessionId: string; questionIndex: number; response: string | null }, AnswerResult>(functions, 'submitRankedAnswer')({ sessionId, questionIndex, response })).data;
}

export type LeaderboardEntry = { uid: string; displayName: string; photoURL?: string; score: number; maxScore: number; elapsedMs: number; updatedAt?: unknown };
export async function loadLeaderboard(category: string): Promise<LeaderboardEntry[]> {
  if (!app) return [];
  const [{ getFirestore, collection, getDocs, limit, orderBy, query }] = await Promise.all([import('firebase/firestore/lite')]);
  firestore ??= getFirestore(app);
  const entries = collection(firestore, 'leaderboards', category, 'entries');
  const q = query(entries, orderBy('score', 'desc'), orderBy('elapsedMs', 'asc'), limit(20));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() } as LeaderboardEntry));
}

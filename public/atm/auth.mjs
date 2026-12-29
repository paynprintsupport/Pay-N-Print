import { api } from './common.mjs';

export async function connect(onUser) {
  const config = await api('config');
  const base = 'https://www.gstatic.com/firebasejs/11.10.0/';
  const [{ initializeApp }, { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut }] =
    await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js')]);
  const auth = getAuth(initializeApp(config));
  onAuthStateChanged(auth, onUser);
  return { login: () => signInWithPopup(auth, new GoogleAuthProvider()), logout: () => signOut(auth) };
}

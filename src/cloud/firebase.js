import { firebaseConfig } from './config.js';

/* Adaptador de Firebase: solo se descarga si hay configuración. Expone lo mínimo que necesita CloudSync. */
export const configured = (cfg = firebaseConfig) => !!(cfg.apiKey && cfg.projectId);

export async function createFirebase(cfg = firebaseConfig, emulators = null) {
  const [{ initializeApp }, A, S] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore/lite')]);
  const app = initializeApp(cfg), auth = A.getAuth(app), db = S.getFirestore(app);
  if (emulators) { A.connectAuthEmulator(auth, emulators.auth, { disableWarnings: true }); S.connectFirestoreEmulator(db, emulators.host, emulators.port); }
  auth.languageCode = 'es';
  const ref = () => S.doc(db, 'partidas', auth.currentUser.uid);
  return {
    auth, A,
    onUser: (fn) => A.onAuthStateChanged(auth, (u) => fn(u ? { uid: u.uid, name: u.displayName, email: u.email, photo: u.photoURL } : null)),
    signIn: () => { const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return A.signInWithPopup(auth, p); },
    signOut: () => A.signOut(auth),
    load: async () => { const d = await S.getDoc(ref()); return d.exists() ? d.data() : null; },
    // Escritura condicionada: si otra sesión ha guardado después, no se pisa nada.
    save: (doc, baseRev) => S.runTransaction(db, async (tx) => {
      const cur = await tx.get(ref()), rev = cur.exists() ? cur.data().rev : 0;
      if (rev !== baseRev) { const e = new Error('conflict'); e.code = 'conflict'; throw e; }
      tx.set(ref(), { ...doc, rev: rev + 1, updatedAt: S.serverTimestamp() });
      return rev + 1;
    }),
  };
}

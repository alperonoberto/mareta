import { firebaseConfig, googleClients } from './config.js';
import { isNative, platform } from '../native.js';

/* Adaptador de Firebase: solo se descarga si hay configuración. Expone lo mínimo que necesita CloudSync. */
export const configured = (cfg = firebaseConfig) => !!(cfg.apiKey && cfg.projectId) && (platform !== 'ios' || !!googleClients.ios);

/* Google no permite entrar desde un WebView: en las apps se usa la ventana de cuentas del propio sistema. */
let social = null;
async function nativeCredential(A) {
  if (!social) {
    const { SocialLogin } = await import('@capgo/capacitor-social-login');
    await SocialLogin.initialize({ google: { webClientId: googleClients.web, iOSClientId: googleClients.ios || undefined, iOSServerClientId: googleClients.web, mode: 'online', skipAuthOnlyAuthorizationAfterSignIn: true } });
    social = SocialLogin;
  }
  const { result } = await social.login({ provider: 'google', options: {} });
  if (!result?.idToken) throw new Error('Google no ha devuelto la identidad');
  return A.GoogleAuthProvider.credential(result.idToken);
}

export async function createFirebase(cfg = firebaseConfig, emulators = null) {
  const [{ initializeApp }, A, S] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore/lite')]);
  const app = initializeApp(cfg), db = S.getFirestore(app);
  // getAuth carga un iframe de Google que se queda colgado dentro de las apps
  const auth = isNative ? A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] }) : A.getAuth(app);
  if (emulators) { A.connectAuthEmulator(auth, emulators.auth, { disableWarnings: true }); S.connectFirestoreEmulator(db, emulators.host, emulators.port); }
  auth.languageCode = 'es';
  const ref = () => S.doc(db, 'partidas', auth.currentUser.uid);
  const provider = () => { const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
  return {
    auth, A,
    onUser: (fn) => A.onAuthStateChanged(auth, (u) => fn(u ? { uid: u.uid, name: u.displayName, email: u.email, photo: u.photoURL } : null)),
    signIn: async () => (isNative ? A.signInWithCredential(auth, await nativeCredential(A)) : A.signInWithPopup(auth, provider())),
    signOut: async () => { await A.signOut(auth); await social?.logout({ provider: 'google' }).catch(() => {}); },
    // Borrar la cuenta exige haber confirmado la identidad hace poco
    reauth: async () => (isNative ? A.reauthenticateWithCredential(auth.currentUser, await nativeCredential(A)) : A.reauthenticateWithPopup(auth.currentUser, provider())),
    deleteAccount: async () => { await S.deleteDoc(ref()); await A.deleteUser(auth.currentUser); },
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

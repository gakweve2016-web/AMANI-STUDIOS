import type { FirebaseApp } from 'firebase/app';
import type { Auth, GoogleAuthProvider } from 'firebase/auth';
import type { Firestore, FirestoreSettings } from 'firebase/firestore';
import type { FirebaseStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

let appPromise: Promise<FirebaseApp> | null = null;
let dbPromise: Promise<Firestore> | null = null;
let authPromise: Promise<{ auth: Auth; googleProvider: GoogleAuthProvider }> | null = null;
let storagePromise: Promise<FirebaseStorage> | null = null;

let cachedAuth: Auth | null = null;

export function getFirebaseApp(): Promise<FirebaseApp> {
  if (!appPromise) {
    appPromise = import('firebase/app').then(({ getApps, initializeApp }) =>
      getApps().length ? getApps()[0] : initializeApp(firebaseConfig)
    );
  }
  return appPromise;
}

export function getFirebaseDb(): Promise<Firestore> {
  if (!dbPromise) {
    dbPromise = Promise.all([getFirebaseApp(), import('firebase/firestore')]).then(
      ([app, { getFirestore, initializeFirestore }]) => {
        try {
          const settings = {
            experimentalForceLongPolling: true,
            experimentalLongPollingOptions: { timeoutSeconds: 15 },
            useFetchStreams: false,
          } as FirestoreSettings & { useFetchStreams?: boolean };
          return initializeFirestore(app, settings, firebaseConfig.firestoreDatabaseId);
        } catch {
          return getFirestore(app, firebaseConfig.firestoreDatabaseId);
        }
      }
    );
  }
  return dbPromise;
}

export function getFirebaseAuth(): Promise<{ auth: Auth; googleProvider: GoogleAuthProvider }> {
  if (!authPromise) {
    authPromise = Promise.all([getFirebaseApp(), import('firebase/auth')]).then(
      ([app, { getAuth, GoogleAuthProvider }]) => {
        const auth = getAuth(app);
        cachedAuth = auth;
        const googleProvider = new GoogleAuthProvider();
        googleProvider.setCustomParameters({ prompt: 'select_account' });
        return { auth, googleProvider };
      }
    );
  }
  return authPromise;
}

export function getFirebaseStorage(): Promise<FirebaseStorage> {
  if (!storagePromise) {
    storagePromise = Promise.all([getFirebaseApp(), import('firebase/storage')]).then(
      ([app, { getStorage }]) => {
        const storage = getStorage(app);
        storage.maxUploadRetryTime = 5000;
        storage.maxOperationRetryTime = 5000;
        return storage;
      }
    );
  }
  return storagePromise;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = cachedAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

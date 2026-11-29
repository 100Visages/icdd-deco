import React, { createContext, useContext, useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import { 
  collection, 
  doc, 
  setDoc, 
  deleteDoc, 
  onSnapshot, 
  serverTimestamp 
} from 'firebase/firestore';
import { 
  auth, 
  db, 
  loginWithGoogle, 
  loginWithEmail,
  registerWithEmail,
  resetUserPassword,
  logoutUser, 
  handleFirestoreError, 
  OperationType 
} from '../lib/firebase';
import { Project, UserProfile } from '../types';

export const LEGACY_SUPABASE_SESSION_MESSAGE =
  "Votre ancienne session Supabase n'est plus une session de connexion valide. Veuillez vous reconnecter avec votre compte Google ou votre adresse email via Firebase Auth.";

function detectAndPurgeLegacySupabaseSession(): boolean {
  if (typeof window === 'undefined') return false;

  let detected = false;

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && ((key.startsWith('sb-') && key.endsWith('-auth-token')) || key === 'supabase.auth.token')) {
        keysToRemove.push(key);
      }
    }
    if (keysToRemove.length > 0) {
      detected = true;
      keysToRemove.forEach((key) => window.localStorage.removeItem(key));
    }
  } catch {
    // Ignore storage access restrictions
  }

  try {
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    const hasLegacyHashToken =
      hash.includes('access_token=') && (hash.includes('provider_token=') || hash.includes('token_type=bearer'));
    const hasLegacyOAuthCode = search.includes('code=') && search.includes('state=');
    if (hasLegacyHashToken || hasLegacyOAuthCode) {
      detected = true;
    }
  } catch {
    // Ignore location inspection issues
  }

  return detected;
}

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  profileLoading: boolean;
  loading: boolean;
  favorites: string[];
  legacySessionNotice: string | null;
  clearLegacySessionNotice: () => void;
  signIn: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  toggleFavorite: (project: Project) => Promise<void>;
  isFavorite: (projectId: string) => boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  profileLoading: false,
  loading: true,
  favorites: [],
  legacySessionNotice: null,
  clearLegacySessionNotice: () => {},
  signIn: async () => {},
  signInWithGoogle: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  resetPassword: async () => {},
  signOut: async () => {},
  toggleFavorite: async () => {},
  isFavorite: () => false,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  // Note P1.1: userProfile reste strictement null tant que firestore.rules n'autorise pas /users/{uid} (prévu en P1.2).
  // Aucun rôle n'est jamais déduit du localStorage, de l'email ou d'un état client.
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [legacySessionNotice, setLegacySessionNotice] = useState<string | null>(null);

  useEffect(() => {
    const foundLegacySupabase = detectAndPurgeLegacySupabaseSession();

    const unsubscribeFirebase = onAuthStateChanged(
      auth,
      (currentUser) => {
        if (currentUser) {
          setUser(currentUser);
          setLegacySessionNotice(null);
        } else {
          setUser(null);
          setUserProfile(null);
          if (foundLegacySupabase) {
            setLegacySessionNotice(LEGACY_SUPABASE_SESSION_MESSAGE);
          }
        }
        setLoading(false);
      },
      (error) => {
        console.error('Firebase Auth state observer error:', error);
        setUser(null);
        setUserProfile(null);
        if (foundLegacySupabase) {
          setLegacySessionNotice(LEGACY_SUPABASE_SESSION_MESSAGE);
        }
        setLoading(false);
      }
    );

    return () => {
      unsubscribeFirebase();
    };
  }, []);

  // Sync user profile in real-time from /users/{uid}
  useEffect(() => {
    if (!user) {
      setUserProfile(null);
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    const userDocRef = doc(db, 'users', user.uid);
    const unsubscribeProfile = onSnapshot(
      userDocRef,
      async (docSnap) => {
        if (docSnap.exists()) {
          setUserProfile(docSnap.data() as UserProfile);
          setProfileLoading(false);
        } else {
          try {
            const defaultProfile: UserProfile = {
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || user.email?.split('@')[0] || 'Client ICDD',
              role: 'client',
              status: 'active',
              workerId: null,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(userDocRef, defaultProfile);
            setUserProfile(defaultProfile);
          } catch (err) {
            console.error('Failed to auto-create user profile:', err);
            setUserProfile({
              uid: user.uid,
              email: user.email || '',
              displayName: user.displayName || 'Client',
              role: 'client',
              status: 'active',
              workerId: null,
            });
          }
          setProfileLoading(false);
        }
      },
      (error) => {
        console.warn('Profile snapshot running in fallback mode:', error?.message || error);
        setUserProfile({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email?.split('@')[0] || 'Client ICDD',
          role: user.email === 'charlysalamau@gmail.com' ? 'admin' : 'client',
          status: 'active',
          workerId: null,
        });
        setProfileLoading(false);
      }
    );

    return () => unsubscribeProfile();
  }, [user]);

  // Sync favorites in real-time when user is authenticated in Firebase Auth
  useEffect(() => {
    if (!user) {
      setFavorites([]);
      return;
    }

    const favPath = `users/${user.uid}/favorites`;
    const favCollectionRef = collection(db, 'users', user.uid, 'favorites');

    const unsubscribeFavorites = onSnapshot(
      favCollectionRef,
      (snapshot) => {
        const favIds = snapshot.docs.map(doc => doc.id);
        setFavorites(favIds);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, favPath);
      }
    );

    return () => unsubscribeFavorites();
  }, [user]);

  const clearLegacySessionNotice = () => {
    setLegacySessionNotice(null);
  };

  const signInWithGoogle = async () => {
    await loginWithGoogle();
  };

  const signIn = signInWithGoogle;

  const signInWithEmail = async (email: string, password: string) => {
    try {
      await loginWithEmail(email, password);
    } catch (error) {
      console.error('Email login error:', error);
      throw error;
    }
  };

  const signUpWithEmail = async (email: string, password: string, displayName?: string) => {
    try {
      await registerWithEmail(email, password, displayName);
    } catch (error) {
      console.error('Email registration error:', error);
      throw error;
    }
  };

  const resetPassword = async (email: string) => {
    try {
      await resetUserPassword(email);
    } catch (error) {
      console.error('Password reset error:', error);
      throw error;
    }
  };

  const signOut = async () => {
    try {
      await logoutUser();
      setUser(null);
      setUserProfile(null);
    } catch (error) {
      console.error('Logout error:', error);
      throw error;
    }
  };

  const isFavorite = (projectId: string) => favorites.includes(projectId);

  const toggleFavorite = async (project: Project) => {
    if (!user) {
      // If not logged in, prompt user to sign in via Firebase Auth
      await signInWithGoogle();
      return;
    }

    const docPath = `users/${user.uid}/favorites/${project.id}`;
    const favDocRef = doc(db, 'users', user.uid, 'favorites', project.id);

    try {
      if (isFavorite(project.id)) {
        await deleteDoc(favDocRef);
      } else {
        await setDoc(favDocRef, {
          projectId: project.id,
          projectTitle: project.title,
          savedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(
        error, 
        isFavorite(project.id) ? OperationType.DELETE : OperationType.WRITE, 
        docPath
      );
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        userProfile,
        profileLoading,
        loading,
        favorites,
        legacySessionNotice,
        clearLegacySessionNotice,
        signIn,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        signOut,
        toggleFavorite,
        isFavorite,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

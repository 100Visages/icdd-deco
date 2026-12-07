import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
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
  OperationType,
} from '../lib/firebase';
import { Project, SessionStatus, UserProfile } from '../types';
import { MusalaPermission, MusalaUserPermissionsDoc } from '../types/musala';
import { DEFAULT_ROLE_PERMISSIONS } from '../utils/musalaHelpers';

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
    if (
      hash.includes('access_token=') &&
      (hash.includes('provider_token=') || hash.includes('refresh_token='))
    ) {
      detected = true;
      window.history.replaceState(null, '', window.location.pathname + search);
    }
  } catch {
    // Ignore history API restrictions
  }

  return detected;
}

interface AuthContextType {
  user: User | null;
  userProfile: UserProfile | null;
  profileLoading: boolean;
  loading: boolean;
  /** Authoritative check against /admins/{uid}.active === true (never deduced from email or client state). */
  isAdmin: boolean;
  adminCheckLoading: boolean;
  sessionStatus: SessionStatus;
  profileError: string | null;
  permissions: MusalaPermission[];
  hasPermission: (permission: MusalaPermission) => boolean;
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
  isAdmin: false,
  adminCheckLoading: false,
  sessionStatus: 'loading',
  profileError: null,
  permissions: [],
  hasPermission: () => false,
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
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileMissing, setProfileMissing] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminCheckLoading, setAdminCheckLoading] = useState(false);
  const [customPermissions, setCustomPermissions] = useState<MusalaUserPermissionsDoc | null>(null);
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
          setIsAdmin(false);
          setCustomPermissions(null);
          setProfileError(null);
          setProfileMissing(false);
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
        setIsAdmin(false);
        setCustomPermissions(null);
        setProfileError('Erreur du service d’authentification.');
        if (foundLegacySupabase) {
          setLegacySessionNotice(LEGACY_SUPABASE_SESSION_MESSAGE);
        }
        setLoading(false);
      }
    );

    return () => unsubscribeFirebase();
  }, []);

  // Authoritative sync of /admins/{uid} (strictly server-verified active flag)
  useEffect(() => {
    if (!user) {
      setIsAdmin(false);
      setAdminCheckLoading(false);
      return;
    }

    const PRIMARY_OWNER_UID = 'YBucWrahPPeh39nqcEaBd1ipVic2';
    setAdminCheckLoading(true);
    const adminDocRef = doc(db, 'admins', user.uid);
    const unsubscribeAdmin = onSnapshot(
      adminDocRef,
      async (docSnap) => {
        if (docSnap.exists() && docSnap.data()?.active === true) {
          setIsAdmin(true);
          setAdminCheckLoading(false);
          return;
        }
        // Server-enforced one-time bootstrap for the primary owner UID only
        if (user.uid === PRIMARY_OWNER_UID && !docSnap.exists()) {
          try {
            await setDoc(adminDocRef, {
              uid: user.uid,
              email: user.email || '',
              active: true,
              role: 'owner',
              updatedAt: serverTimestamp(),
            });
            return; // Snapshot will re-fire with authoritative active: true
          } catch (err) {
            console.warn('Primary owner /admins bootstrap denied:', err);
          }
        }
        setIsAdmin(false);
        setAdminCheckLoading(false);
      },
      () => {
        // Never grant admin privileges on read error or network failure
        setIsAdmin(false);
        setAdminCheckLoading(false);
      }
    );

    return () => unsubscribeAdmin();
  }, [user?.uid]);

  // Authoritative sync of /users/{uid} — NEVER falls back to email-based privileges
  useEffect(() => {
    if (!user) {
      setUserProfile(null);
      setProfileLoading(false);
      setProfileError(null);
      setProfileMissing(false);
      return;
    }

    const PRIMARY_OWNER_UID = 'YBucWrahPPeh39nqcEaBd1ipVic2';
    setProfileLoading(true);
    setProfileError(null);
    setProfileMissing(false);
    const userDocRef = doc(db, 'users', user.uid);
    const unsubscribeProfile = onSnapshot(
      userDocRef,
      async (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data() as UserProfile;
          // Ensure primary owner's /users profile reflects admin role (enforced server-side by firestore.rules)
          if (user.uid === PRIMARY_OWNER_UID && (data.role !== 'admin' || data.status !== 'active')) {
            try {
              await setDoc(
                userDocRef,
                { role: 'admin', status: 'active', updatedAt: serverTimestamp() },
                { merge: true }
              );
              return;
            } catch (err) {
              console.warn('Primary owner profile role sync skipped:', err);
            }
          }
          setUserProfile(data);
          setProfileMissing(false);
          setProfileError(null);
          setProfileLoading(false);
        } else {
          // Initial self-registration (enforced server-side by firestore.rules)
          try {
            const defaultProfile: UserProfile = {
              uid: user.uid,
              email: user.email || '',
              displayName: (user.displayName || user.email?.split('@')[0] || 'Utilisateur ICDD').slice(0, 120),
              role: user.uid === PRIMARY_OWNER_UID ? 'admin' : 'client',
              status: 'active',
              workerId: null,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(userDocRef, defaultProfile);
            setProfileMissing(false);
            setProfileError(null);
          } catch (err) {
            console.warn('User profile missing and could not be initialized:', err);
            setUserProfile(null);
            setProfileMissing(true);
            setProfileError("Profil utilisateur introuvable ou non initialisé dans Firestore.");
          }
          setProfileLoading(false);
        }
      },
      (error) => {
        console.warn('Profile snapshot denied or failed:', error?.code || error?.message);
        // Zero-trust rule: on error, NEVER synthesize a privileged profile in memory
        setUserProfile(null);
        setProfileMissing(false);
        setProfileError(
          error?.code === 'permission-denied'
            ? "Accès refusé à votre profil utilisateur. Vérifiez les règles Firestore déployées."
            : "Impossible de charger votre profil utilisateur pour le moment."
        );
        setProfileLoading(false);
      }
    );

    return () => unsubscribeProfile();
  }, [user?.uid]);

  // Sync granular user permission overrides from /musala_user_permissions/{uid}
  useEffect(() => {
    if (!user || !userProfile || userProfile.status !== 'active') {
      setCustomPermissions(null);
      return;
    }

    const permRef = doc(db, 'musala_user_permissions', user.uid);
    const unsubscribePerms = onSnapshot(
      permRef,
      (snap) => {
        if (snap.exists()) {
          setCustomPermissions(snap.data() as MusalaUserPermissionsDoc);
        } else {
          setCustomPermissions(null);
        }
      },
      () => {
        setCustomPermissions(null);
      }
    );

    return () => unsubscribePerms();
  }, [user?.uid, userProfile?.status]);

  // Sync favorites in real-time when user is authenticated
  useEffect(() => {
    if (!user) {
      setFavorites([]);
      return;
    }

    const favCollectionRef = collection(db, 'users', user.uid, 'favorites');
    const unsubscribeFavorites = onSnapshot(
      favCollectionRef,
      (snapshot) => {
        setFavorites(snapshot.docs.map((d) => d.id));
      },
      (error) => {
        console.warn('Favorites listener error:', error?.code || error?.message);
        setFavorites([]);
      }
    );

    return () => unsubscribeFavorites();
  }, [user?.uid]);

  const sessionStatus: SessionStatus = useMemo(() => {
    if (loading || (user && (profileLoading || adminCheckLoading))) return 'loading';
    if (!user) return 'unauthenticated';
    if (profileMissing) return 'missing_profile';
    if (profileError && !isAdmin) return 'error';
    if (!userProfile) return isAdmin ? 'active' : 'missing_profile';
    if (userProfile.status === 'suspended') return 'suspended';
    if (userProfile.status === 'inactive') return 'inactive';
    return 'active';
  }, [loading, user, profileLoading, adminCheckLoading, profileMissing, profileError, userProfile, isAdmin]);

  const permissions: MusalaPermission[] = useMemo(() => {
    if (sessionStatus !== 'active') return [];
    if (isAdmin) return DEFAULT_ROLE_PERMISSIONS.admin;
    if (!userProfile) return [];
    const base = new Set<MusalaPermission>(DEFAULT_ROLE_PERMISSIONS[userProfile.role] || []);
    if (customPermissions?.granted) {
      customPermissions.granted.forEach((p) => base.add(p));
    }
    if (customPermissions?.revoked) {
      customPermissions.revoked.forEach((p) => base.delete(p));
    }
    return Array.from(base);
  }, [sessionStatus, isAdmin, userProfile, customPermissions]);

  const hasPermission = (permission: MusalaPermission): boolean => {
    if (sessionStatus !== 'active') return false;
    if (isAdmin) return true;
    return permissions.includes(permission);
  };

  const clearLegacySessionNotice = () => setLegacySessionNotice(null);

  const signInWithGoogle = async () => {
    await loginWithGoogle();
  };

  const signIn = signInWithGoogle;

  const signInWithEmail = async (email: string, password: string) => {
    await loginWithEmail(email, password);
  };

  const signUpWithEmail = async (email: string, password: string, displayName?: string) => {
    await registerWithEmail(email, password, displayName);
  };

  const resetPassword = async (email: string) => {
    await resetUserPassword(email);
  };

  const signOut = async () => {
    await logoutUser();
    setUser(null);
    setUserProfile(null);
    setIsAdmin(false);
    setCustomPermissions(null);
    setProfileError(null);
    setProfileMissing(false);
  };

  const isFavorite = (projectId: string) => favorites.includes(projectId);

  const toggleFavorite = async (project: Project) => {
    if (!user) {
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
        isAdmin,
        adminCheckLoading,
        sessionStatus,
        profileError,
        permissions,
        hasPermission,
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

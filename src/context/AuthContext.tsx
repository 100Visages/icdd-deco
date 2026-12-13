import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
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
import {
  buildUserSelfUpdatePayload,
  buildWorkerSelfUpdatePayload,
  UserSelfEditablePayload,
  WorkerSelfEditablePayload,
} from '../utils/profileAccess';
import { canAuthorizeD2Derogation } from '../utils/musalaCoreLogic';
import { omitUndefined } from '../utils/firestoreClean';

export const PRIMARY_OWNER_UID = 'YBucWrahPPeh39nqcEaBd1ipVic2';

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
  /** Authoritative check against /admins/{uid}.active === true or primary owner UID (enforced server-side in firestore.rules, never by email). */
  isAdmin: boolean;
  isPrimaryOwner: boolean;
  isDG: boolean;
  canDerogateD2: boolean;
  adminDocRole: 'owner' | 'dg' | 'admin' | null;
  ownerAdminDocExists: boolean | null;
  adminCheckLoading: boolean;
  sessionStatus: SessionStatus;
  profileError: string | null;
  permissions: MusalaPermission[];
  explicitGrantedPermissions: MusalaPermission[];
  revokedPermissions: MusalaPermission[];
  hasPermission: (permission: MusalaPermission) => boolean;
  favorites: string[];
  legacySessionNotice: string | null;
  clearLegacySessionNotice: () => void;
  signIn: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName?: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateMyUserProfile: (input: UserSelfEditablePayload) => Promise<void>;
  syncOwnProfileAtomic: (params: {
    userPatch?: UserSelfEditablePayload;
    workerId?: string | null;
    workerPatch?: WorkerSelfEditablePayload;
  }) => Promise<void>;
  toggleFavorite: (project: Project) => Promise<void>;
  isFavorite: (projectId: string) => boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  userProfile: null,
  profileLoading: false,
  loading: true,
  isAdmin: false,
  isPrimaryOwner: false,
  isDG: false,
  canDerogateD2: false,
  adminDocRole: null,
  ownerAdminDocExists: null,
  adminCheckLoading: false,
  sessionStatus: 'loading',
  profileError: null,
  permissions: [],
  explicitGrantedPermissions: [],
  revokedPermissions: [],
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
  updateMyUserProfile: async () => {},
  syncOwnProfileAtomic: async () => {},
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
  const [adminDocRole, setAdminDocRole] = useState<'owner' | 'dg' | 'admin' | null>(null);
  const [ownerAdminDocExists, setOwnerAdminDocExists] = useState<boolean | null>(null);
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
          setAdminDocRole(null);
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

  // Authoritative read-only sync of /admins/{uid} (NO automatic client-side self-promotion write)
  useEffect(() => {
    if (!user) {
      setIsAdmin(false);
      setAdminDocRole(null);
      setOwnerAdminDocExists(null);
      setAdminCheckLoading(false);
      return;
    }

    const isOwnerAccount = user.uid === PRIMARY_OWNER_UID;
    setAdminCheckLoading(true);
    const adminDocRef = doc(db, 'admins', user.uid);
    const unsubscribeAdmin = onSnapshot(
      adminDocRef,
      (docSnap) => {
        const activeInDoc = docSnap.exists() && docSnap.data()?.active === true;
        const docRoleRaw = docSnap.exists() ? (docSnap.data()?.role as string | undefined) : undefined;
        const resolvedDocRole: 'owner' | 'dg' | 'admin' | null = isOwnerAccount
          ? 'owner'
          : activeInDoc
            ? docRoleRaw === 'dg'
              ? 'dg'
              : 'admin'
            : null;
        setAdminDocRole(resolvedDocRole);
        if (isOwnerAccount) {
          setOwnerAdminDocExists(docSnap.exists());
          // Primary owner authority is enforced server-side by UID in firestore.rules
          setIsAdmin(true);
        } else {
          setOwnerAdminDocExists(null);
          setIsAdmin(activeInDoc);
        }
        setAdminCheckLoading(false);
      },
      () => {
        // Never grant admin privileges to non-owner accounts on read error
        if (isOwnerAccount) {
          setOwnerAdminDocExists(false);
          setAdminDocRole('owner');
          setIsAdmin(true);
        } else {
          setOwnerAdminDocExists(null);
          setAdminDocRole(null);
          setIsAdmin(false);
        }
        setAdminCheckLoading(false);
      }
    );

    return () => unsubscribeAdmin();
  }, [user?.uid]);

  // Authoritative sync of /users/{uid} — NEVER auto-promotes role on client or falls back to email
  useEffect(() => {
    if (!user) {
      setUserProfile(null);
      setProfileLoading(false);
      setProfileError(null);
      setProfileMissing(false);
      return;
    }

    setProfileLoading(true);
    setProfileError(null);
    setProfileMissing(false);
    const userDocRef = doc(db, 'users', user.uid);
    const unsubscribeProfile = onSnapshot(
      userDocRef,
      async (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data() as UserProfile;
          setUserProfile(data);
          setProfileMissing(false);
          setProfileError(null);
          setProfileLoading(false);
        } else {
          // Initial self-registration strictly as 'client' (enforced server-side by firestore.rules)
          try {
            const defaultProfile: UserProfile = {
              uid: user.uid,
              email: user.email || '',
              displayName: (user.displayName || user.email?.split('@')[0] || 'Utilisateur ICDD').slice(0, 120),
              role: 'client',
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
    const isOwnerAccount = user.uid === PRIMARY_OWNER_UID;
    if (profileMissing) return isOwnerAccount ? 'active' : 'missing_profile';
    if (profileError && !isOwnerAccount) return 'error';
    if (!userProfile) return isOwnerAccount ? 'active' : 'missing_profile';
    if (userProfile.status === 'suspended') return 'suspended';
    if (userProfile.status === 'inactive') return 'inactive';
    return 'active';
  }, [loading, user, profileLoading, adminCheckLoading, profileMissing, profileError, userProfile]);

  const isPrimaryOwner = Boolean(user && user.uid === PRIMARY_OWNER_UID);
  const isDG = Boolean(
    !isPrimaryOwner &&
      user &&
      sessionStatus === 'active' &&
      (adminDocRole === 'dg' || userProfile?.role === 'dg')
  );

  const permissions: MusalaPermission[] = useMemo(() => {
    if (sessionStatus !== 'active') return [];
    if (isPrimaryOwner || isDG) return DEFAULT_ROLE_PERMISSIONS.dg;
    if (!userProfile && !isAdmin) return [];
    const baseRole = isAdmin ? 'admin' : userProfile!.role;
    const base = new Set<MusalaPermission>(DEFAULT_ROLE_PERMISSIONS[baseRole] || []);
    if (customPermissions?.granted) {
      customPermissions.granted.forEach((p) => base.add(p));
    }
    if (customPermissions?.revoked) {
      customPermissions.revoked.forEach((p) => base.delete(p));
    }
    return Array.from(base);
  }, [sessionStatus, isPrimaryOwner, isDG, isAdmin, userProfile, customPermissions]);

  const canDerogateD2 = useMemo(
    () =>
      canAuthorizeD2Derogation({
        isPrimaryOwner,
        isDg: isDG,
        userRole: userProfile?.role,
        sessionStatus,
      }),
    [isPrimaryOwner, isDG, userProfile?.role, sessionStatus]
  );

  const hasPermission = (permission: MusalaPermission): boolean => {
    if (sessionStatus !== 'active') return false;
    if (isPrimaryOwner || isDG) return true;
    return permissions.includes(permission);
  };

  const clearLegacySessionNotice = () => setLegacySessionNotice(null);

  const signInWithGoogle = async () => {
    await loginWithGoogle();
  };

  const signIn = signInWithGoogle;

  const signInWithEmail = async (email: string, password: string, rememberMe: boolean = true) => {
    await loginWithEmail(email, password, rememberMe);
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

  const updateMyUserProfile = async (input: UserSelfEditablePayload) => {
    if (!user) throw new Error('Vous devez être connecté pour modifier votre profil.');
    if (sessionStatus !== 'active') {
      throw new Error('Votre compte doit être actif pour modifier votre profil.');
    }
    const check = buildUserSelfUpdatePayload(input as Record<string, unknown>);
    if (!check.ok) {
      throw new Error(check.error);
    }
    const cleanPayload = omitUndefined(check.payload);
    if (Object.keys(cleanPayload).length === 0) return;

    try {
      await updateDoc(doc(db, 'users', user.uid), {
        ...cleanPayload,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  /**
   * Atomically updates `users/{uid}` and (when linked & owned) `musala_workers/{workerId}`
   * inside a single Firestore writeBatch so both collections commit or roll back together.
   */
  const syncOwnProfileAtomic = async (params: {
    userPatch?: UserSelfEditablePayload;
    workerId?: string | null;
    workerPatch?: WorkerSelfEditablePayload;
  }) => {
    if (!user) throw new Error('Vous devez être connecté pour modifier votre profil.');
    if (sessionStatus !== 'active') {
      throw new Error('Votre compte doit être actif pour modifier votre profil.');
    }

    const batch = writeBatch(db);
    let hasWrites = false;

    if (params.userPatch && Object.keys(params.userPatch).length > 0) {
      const uCheck = buildUserSelfUpdatePayload(params.userPatch as Record<string, unknown>);
      if (!uCheck.ok) throw new Error(uCheck.error || 'Données de profil utilisateur invalides.');
      const cleanUser = omitUndefined(uCheck.payload);
      if (Object.keys(cleanUser).length > 0) {
        batch.update(doc(db, 'users', user.uid), {
          ...cleanUser,
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }

    if (params.workerId && params.workerPatch && Object.keys(params.workerPatch).length > 0) {
      const wCheck = buildWorkerSelfUpdatePayload(params.workerPatch as Record<string, unknown>);
      if (!wCheck.ok) throw new Error(wCheck.error || 'Données de profil travailleur invalides.');
      const cleanWorker = omitUndefined(wCheck.payload);
      if (Object.keys(cleanWorker).length > 0) {
        batch.update(doc(db, 'musala_workers', params.workerId), {
          ...cleanWorker,
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }

    if (!hasWrites) return;
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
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
        isPrimaryOwner,
        isDG,
        canDerogateD2,
        adminDocRole,
        ownerAdminDocExists,
        adminCheckLoading,
        sessionStatus,
        profileError,
        permissions,
        explicitGrantedPermissions: customPermissions?.granted || [],
        revokedPermissions: customPermissions?.revoked || [],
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
        updateMyUserProfile,
        syncOwnProfileAtomic,
        toggleFavorite,
        isFavorite,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

import { useState, useEffect } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  serverTimestamp,
  query,
  limit,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { PRIMARY_OWNER_UID, useAuth } from '../context/AuthContext';
import { MusalaProjectMedia, MusalaSettings, SecondaryAdminDoc } from '../types/musala';
import { logMusalaActivity } from './useMusala';
import { omitUndefined } from './firestoreClean';
import { requestPhysicalMediaDeletion } from './clientPortalService';

export const DEFAULT_MUSALA_SETTINGS: MusalaSettings = {
  orgName: 'ICDD.company — Décoration & Aménagement',
  orgPhone: '+243 81 000 0000',
  orgEmail: 'contact@icdd.company',
  orgCity: 'Kinshasa, RDC',
  constatDays: ['Mardi', 'Jeudi', 'Samedi'],
  defaultClientTokenDays: 60,
  orderToProjectRule: 'manual_pm_only',
  defaultDepositPercent: 50,
  idPrefixes: {
    worker: 'ICDD-W',
    team: 'ICDD-T',
    order: 'ICDD-C',
    project: 'ICDD-P',
    mission: 'ICDD-M',
    quote: 'ICDD-D',
  },
  notificationsEnabled: true,
  autoPublishWarning: true,
};

/**
 * Secondary administrators manager — STRICTLY reserved for the Primary Owner UID.
 * Enforced server-side in firestore.rules (/admins/{uid}).
 */
export function useSecondaryAdmins(enabled = true) {
  const { user, isPrimaryOwner, sessionStatus } = useAuth();
  const [admins, setAdmins] = useState<SecondaryAdminDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user || !isPrimaryOwner) {
      setAdmins([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'admins'), limit(50)),
      (snap) => {
        const list: SecondaryAdminDoc[] = snap.docs.map((d) => {
          const data = d.data() as Partial<SecondaryAdminDoc>;
          return {
            uid: d.id,
            email: data.email || '',
            displayName: data.displayName || '',
            role: d.id === PRIMARY_OWNER_UID ? 'owner' : (data.role === 'dg' ? 'dg' : 'admin'),
            active: Boolean(data.active),
            updatedAt: data.updatedAt,
          };
        });
        list.sort((a, b) => (a.uid === PRIMARY_OWNER_UID ? -1 : b.uid === PRIMARY_OWNER_UID ? 1 : a.uid.localeCompare(b.uid)));
        setAdmins(list);
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(
          (err as { code?: string })?.code === 'permission-denied'
            ? 'Accès réservé au propriétaire principal.'
            : err.message
        );
        setAdmins([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled, sessionStatus, user?.uid, isPrimaryOwner]);

  const upsertSecondaryAdmin = async (params: {
    uid: string;
    email?: string;
    displayName?: string;
    role?: 'admin' | 'dg';
    active: boolean;
  }) => {
    const cleanUid = params.uid.trim();
    if (!cleanUid || cleanUid.length < 6) {
      throw new Error('Veuillez saisir un UID Firebase valide.');
    }
    if (cleanUid === PRIMARY_OWNER_UID) {
      throw new Error('Le compte propriétaire principal est protégé et ne peut pas être rétrogradé ni désactivé.');
    }
    if (!isPrimaryOwner) {
      throw new Error('Seul le propriétaire principal peut gérer les administrateurs secondaires.');
    }
    const targetRole: 'admin' | 'dg' = params.role === 'dg' ? 'dg' : 'admin';
    await setDoc(
      doc(db, 'admins', cleanUid),
      {
        uid: cleanUid,
        email: (params.email || '').trim().slice(0, 150),
        displayName: (params.displayName || '').trim().slice(0, 120),
        role: targetRole,
        active: Boolean(params.active),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await logMusalaActivity({
      action: params.active ? 'admin.grant_or_activate' : 'admin.suspend',
      resourceType: 'admins',
      resourceId: cleanUid,
      details: `Admin secondaire ${cleanUid} (${params.email || 'sans email'}) → role=${targetRole}, active=${params.active}`,
      actorRole: 'owner',
    });
  };

  return { admins, loading, error, upsertSecondaryAdmin };
}

/**
 * Musala & ICDD operational settings stored in app_settings/musala_config.
 */
export function useMusalaSettings(enabled = true) {
  const { user, isAdmin, isPrimaryOwner, sessionStatus } = useAuth();
  const [settings, setSettings] = useState<MusalaSettings>(DEFAULT_MUSALA_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [rulesError, setRulesError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      doc(db, 'app_settings', 'musala_config'),
      (snap) => {
        setRulesError(null);
        if (snap.exists()) {
          setSettings({
            ...DEFAULT_MUSALA_SETTINGS,
            ...(snap.data() as Partial<MusalaSettings>),
            idPrefixes: {
              ...DEFAULT_MUSALA_SETTINGS.idPrefixes,
              ...((snap.data() as Partial<MusalaSettings>)?.idPrefixes || {}),
            },
          });
        } else {
          setSettings(DEFAULT_MUSALA_SETTINGS);
        }
        setLoading(false);
      },
      (err) => {
        setRulesError(
          (err as { code?: string })?.code === 'permission-denied'
            ? "La collection 'app_settings' nécessite le déploiement des nouvelles règles Firestore."
            : err.message
        );
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled, sessionStatus, user?.uid, isAdmin]);

  const saveSettings = async (next: MusalaSettings) => {
    if (!isPrimaryOwner) {
      throw new Error('Action réservée au propriétaire principal (protégé côté serveur dans firestore.rules).');
    }
    await setDoc(
      doc(db, 'app_settings', 'musala_config'),
      omitUndefined({
        ...next,
        updatedBy: auth.currentUser?.uid || PRIMARY_OWNER_UID,
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
    await logMusalaActivity({
      action: 'settings.update',
      resourceType: 'app_settings',
      resourceId: 'musala_config',
      details: `Mise à jour paramètres (constats: ${next.constatDays.join(', ')}, durée jeton client: ${next.defaultClientTokenDays}j, seuil acompte: ${next.defaultDepositPercent ?? 50}%)`,
      actorRole: 'owner',
    });
  };

  return { settings, loading, rulesError, saveSettings };
}

/**
 * Musala project media registry (musala_project_media).
 */
export function useMusalaMedia(enabled = true) {
  const { user, sessionStatus } = useAuth();
  const [media, setMedia] = useState<MusalaProjectMedia[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || sessionStatus !== 'active' || !user) {
      setMedia([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      query(collection(db, 'musala_project_media'), limit(150)),
      (snap) => {
        setMedia(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MusalaProjectMedia, 'id'>),
          }))
        );
        setError(null);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setMedia([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled, sessionStatus, user?.uid]);

  const addMediaRecord = async (params: {
    projectId: string;
    title: string;
    url: string;
    storageBucket?: string;
    storagePath?: string;
    visibility: MusalaProjectMedia['visibility'];
  }) => {
    if (!auth.currentUser) throw new Error('Authentification requise.');
    const id = `med_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await setDoc(
      doc(db, 'musala_project_media', id),
      omitUndefined({
        id,
        projectId: params.projectId || 'general',
        title: params.title.trim().slice(0, 160),
        url: params.url.trim(),
        storageBucket: params.storageBucket,
        storagePath: params.storagePath,
        visibility: params.visibility,
        category: params.visibility === 'client_approved' ? 'client_approved' : 'internal',
        uploadedBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
      })
    );
    await logMusalaActivity({
      action: 'media.create',
      resourceType: 'musala_project_media',
      resourceId: id,
      details: `Média "${params.title}" (visibilité=${params.visibility})`,
      actorRole: 'admin',
    });
    return id;
  };

  const deleteMediaRecord = async (mediaId: string) => {
    const target = media.find((m) => m.id === mediaId);
    if (auth.currentUser && (target?.url || (target?.storageBucket && target?.storagePath))) {
      const idToken = await auth.currentUser.getIdToken();
      const res = await requestPhysicalMediaDeletion({
        mediaId,
        url: target?.url,
        bucket: target?.storageBucket,
        objectPath: target?.storagePath,
        idToken,
      });
      if (res.deletedPhysically) {
        // Cloud Function already deleted both physical Supabase object, Firestore doc & wrote audit log
        return;
      }
    }
    await deleteDoc(doc(db, 'musala_project_media', mediaId));
    await logMusalaActivity({
      action: 'media.delete',
      resourceType: 'musala_project_media',
      resourceId: mediaId,
      details: `Suppression logique entrée média ${mediaId} (mode transitoire sans backend)`,
      actorRole: 'admin',
    });
  };

  return { media, loading, error, addMediaRecord, deleteMediaRecord };
}


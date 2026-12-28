import { useState, useEffect, useMemo, useRef } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  deleteField,
  runTransaction,
  serverTimestamp,
  query,
  orderBy,
  limit,
  writeBatch,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  CatalogMeta,
  ShopProduct,
  StaffMember,
  ServiceItem,
  Project,
  ClientQuote,
  QuoteStatus,
  ClientMessage,
  DirectOrder,
  DirectOrderStatus,
  HomepageConfig,
  HomepageDomainKey,
  HomepageHeroSlide,
  SiteSlide,
} from '../types';
import { ICDD_SHOP_PRODUCTS } from '../data/shop';
import { INITIAL_STAFF_MEMBERS } from '../data/staff';
import { ICDD_SERVICES } from '../data/services';
import { ICDD_ASSETS, ICDD_PROJECTS } from '../data/projects';
import icddDecoBg from '../assets/realisations/icdd_realisation_19.jpg';
import { logMusalaActivity } from './useMusala';
import { omitUndefined } from './firestoreClean';

const CATALOG_META_REF = () => doc(db, 'app_settings', 'catalog_meta');
const COUNTERS_REF = () => doc(db, 'app_settings', 'counters');

// In-memory lock to block concurrent duplicate migrations
const activeSeedLocks: Record<string, boolean> = {};

/**
 * Non-destructive catalog seeder: inspects existing document IDs first and
 * ONLY inserts missing documents so customized/edited records are never overwritten.
 */
async function seedMissingDocs<T extends { id: string }>(
  collectionName: string,
  items: T[],
  buildPayload: (item: T, idx: number) => Record<string, unknown>
): Promise<{ created: number; skipped: number }> {
  if (activeSeedLocks[collectionName]) {
    throw new Error('Une migration est déjà en cours pour cette collection. Veuillez patienter.');
  }
  activeSeedLocks[collectionName] = true;
  try {
    const existingSnap = await getDocs(collection(db, collectionName));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    let created = 0;
    let skipped = 0;

    items.forEach((item, idx) => {
      if (existingIds.has(item.id)) {
        skipped += 1;
        return;
      }
      batch.set(doc(db, collectionName, item.id), omitUndefined(buildPayload(item, idx)));
      created += 1;
    });

    if (created > 0) {
      await batch.commit();
    }
    return { created, skipped };
  } finally {
    activeSeedLocks[collectionName] = false;
  }
}

function formatYearlyOrderCode(year: number, seq: number): string {
  return `ICDD-C-${year}-${String(seq).padStart(3, '0')}`;
}

// Shared singleton listener so mounting multiple catalog hooks only opens ONE Firestore stream
let sharedMeta: CatalogMeta = {};
let sharedMetaLoaded = false;
let sharedMetaUnsub: (() => void) | null = null;
const sharedMetaListeners = new Set<(m: CatalogMeta, loaded: boolean) => void>();

function subscribeCatalogMeta(cb: (m: CatalogMeta, loaded: boolean) => void): () => void {
  sharedMetaListeners.add(cb);
  if (sharedMetaLoaded) {
    cb(sharedMeta, true);
  }
  if (!sharedMetaUnsub) {
    sharedMetaUnsub = onSnapshot(
      CATALOG_META_REF(),
      (snap) => {
        sharedMeta = snap.exists() ? (snap.data() as CatalogMeta) : {};
        sharedMetaLoaded = true;
        sharedMetaListeners.forEach((fn) => fn(sharedMeta, true));
      },
      () => {
        sharedMeta = {};
        sharedMetaLoaded = true;
        sharedMetaListeners.forEach((fn) => fn(sharedMeta, true));
      }
    );
  }
  return () => {
    sharedMetaListeners.delete(cb);
    if (sharedMetaListeners.size === 0 && sharedMetaUnsub) {
      sharedMetaUnsub();
      sharedMetaUnsub = null;
    }
  };
}

export function useCatalogMeta() {
  const [meta, setMeta] = useState<CatalogMeta>(sharedMeta);
  const [loaded, setLoaded] = useState(sharedMetaLoaded);

  useEffect(() => {
    return subscribeCatalogMeta((nextMeta, isLoaded) => {
      setMeta(nextMeta);
      setLoaded(isLoaded);
    });
  }, []);

  const markSeeded = async (key: keyof Pick<CatalogMeta, 'shopSeeded' | 'staffSeeded' | 'servicesSeeded' | 'projectsSeeded'>) => {
    try {
      await setDoc(CATALOG_META_REF(), { [key]: true, updatedAt: serverTimestamp() }, { merge: true });
    } catch (err) {
      console.error(`Failed to persist catalog_meta.${key}:`, err);
      throw new Error(
        `Impossible d'enregistrer le marqueur de migration (catalog_meta.${key}). Vérifiez le déploiement des règles Firestore.`
      );
    }
  };

  return { meta, loaded, markSeeded };
}

// ============================================================================
// SHOP PRODUCTS (No silent fallback after explicit migration/empty flag)
// ============================================================================
export function useShopProducts(options?: { includeUnpublished?: boolean; enabled?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const enabled = options?.enabled ?? true;
  const { meta, markSeeded } = useCatalogMeta();
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const [rawProducts, setRawProducts] = useState<ShopProduct[]>(ICDD_SHOP_PRODUCTS);
  const [isUsingStaticFallback, setIsUsingStaticFallback] = useState(false);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const colRef = query(collection(db, 'shop_products'), limit(150));
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: ShopProduct[] = snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ShopProduct, 'id'>),
          }));
          list.sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
          setRawProducts(list);
          setIsUsingStaticFallback(false);
        } else if (metaRef.current.shopSeeded) {
          // Collection was migrated/managed — empty MUST stay empty!
          setRawProducts([]);
          setIsUsingStaticFallback(false);
        } else {
          setRawProducts(ICDD_SHOP_PRODUCTS);
          setIsUsingStaticFallback(true);
        }
        setLoading(false);
      },
      (error) => {
        const code = (error as { code?: string })?.code;
        if (code === 'unavailable' || code === 'failed-precondition') {
          console.warn('shop_products temporarily offline, keeping local fallback.');
          setLoading(false);
          return;
        }
        handleFirestoreError(error, OperationType.GET, 'shop_products');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [enabled]);

  const products = includeUnpublished
    ? rawProducts
    : rawProducts.filter((p) => p.published !== false && !p.archived);

  const saveProduct = async (product: ShopProduct) => {
    const docId = product.id || 'p_' + Date.now();
    const docRef = doc(db, 'shop_products', docId);
    await setDoc(
      docRef,
      omitUndefined({
        ...product,
        id: docId,
        published: product.published !== false,
        archived: Boolean(product.archived),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
    await markSeeded('shopSeeded');
    await logMusalaActivity({
      action: 'product.save',
      resourceType: 'shop_products',
      resourceId: docId,
      details: `Produit "${product.name}" (${product.category})`,
      actorRole: 'admin',
    });
    return docId;
  };

  const deleteProduct = async (productId: string) => {
    await deleteDoc(doc(db, 'shop_products', productId));
    await markSeeded('shopSeeded');
    await logMusalaActivity({
      action: 'product.delete',
      resourceType: 'shop_products',
      resourceId: productId,
      details: `Suppression produit ${productId}`,
      actorRole: 'admin',
    });
  };

  const seedInitialProducts = async () => {
    const { created, skipped } = await seedMissingDocs(
      'shop_products',
      ICDD_SHOP_PRODUCTS,
      (p, idx) => ({
        ...p,
        published: true,
        archived: false,
        displayOrder: idx + 1,
        updatedAt: serverTimestamp(),
      })
    );
    await markSeeded('shopSeeded');
    await logMusalaActivity({
      action: 'product.seed_initial',
      resourceType: 'shop_products',
      resourceId: 'batch',
      details: `Migration non destructive produits : ${created} ajouté(s), ${skipped} existant(s) préservé(s)`,
      actorRole: 'admin',
    });
  };

  return {
    products,
    allProducts: rawProducts,
    isUsingStaticFallback,
    loading,
    saveProduct,
    deleteProduct,
    seedInitialProducts,
  };
}

// ============================================================================
// PUBLIC STAFF MEMBERS (No silent fallback after explicit migration/empty flag)
// ============================================================================
export function useStaffMembers(options?: { includeUnpublished?: boolean; enabled?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const enabled = options?.enabled ?? true;
  const { meta, markSeeded } = useCatalogMeta();
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const [rawStaff, setRawStaff] = useState<StaffMember[]>(INITIAL_STAFF_MEMBERS);
  const [isUsingStaticFallback, setIsUsingStaticFallback] = useState(false);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const colRef = query(collection(db, 'staff_members'), limit(100));
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: StaffMember[] = snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StaffMember, 'id'>),
          }));
          list.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
          setRawStaff(list);
          setIsUsingStaticFallback(false);
        } else if (metaRef.current.staffSeeded) {
          setRawStaff([]);
          setIsUsingStaticFallback(false);
        } else {
          setRawStaff(INITIAL_STAFF_MEMBERS);
          setIsUsingStaticFallback(true);
        }
        setLoading(false);
      },
      (error) => {
        const code = (error as { code?: string })?.code;
        if (code === 'unavailable' || code === 'failed-precondition') {
          console.warn('staff_members temporarily offline, keeping local fallback.');
          setLoading(false);
          return;
        }
        handleFirestoreError(error, OperationType.GET, 'staff_members');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [enabled]);

  const staff = includeUnpublished
    ? rawStaff
    : rawStaff.filter((m) => m.published !== false && !m.archived);

  const saveStaffMember = async (member: StaffMember) => {
    const docId = member.id || 'staff_' + Date.now();
    const isExisting = Boolean(member.id);
    const shouldUnlink = member.musalaWorkerId === '';
    const { musalaWorkerId, musalaProfessionalId, ...rest } = member;
    const payload: Record<string, unknown> = omitUndefined({
      ...rest,
      id: docId,
      published: member.published !== false,
      archived: Boolean(member.archived),
      updatedAt: serverTimestamp(),
    });
    if (shouldUnlink) {
      if (isExisting) {
        payload.musalaWorkerId = deleteField();
        payload.musalaProfessionalId = deleteField();
      }
    } else {
      if (musalaWorkerId) payload.musalaWorkerId = musalaWorkerId;
      if (musalaProfessionalId) payload.musalaProfessionalId = musalaProfessionalId;
    }
    await setDoc(doc(db, 'staff_members', docId), payload, { merge: true });
    await markSeeded('staffSeeded');
    await logMusalaActivity({
      action: 'staff.save',
      resourceType: 'staff_members',
      resourceId: docId,
      details: `Membre public "${member.name}" (${member.role})`,
      actorRole: 'admin',
    });
    return docId;
  };

  const deleteStaffMember = async (memberId: string) => {
    await deleteDoc(doc(db, 'staff_members', memberId));
    await markSeeded('staffSeeded');
    await logMusalaActivity({
      action: 'staff.delete',
      resourceType: 'staff_members',
      resourceId: memberId,
      details: `Suppression membre public ${memberId}`,
      actorRole: 'admin',
    });
  };

  const seedInitialStaff = async () => {
    const { created, skipped } = await seedMissingDocs(
      'staff_members',
      INITIAL_STAFF_MEMBERS,
      (m, idx) => ({
        ...m,
        order: m.order ?? idx + 1,
        published: true,
        archived: false,
        updatedAt: serverTimestamp(),
      })
    );
    await markSeeded('staffSeeded');
    await logMusalaActivity({
      action: 'staff.seed_initial',
      resourceType: 'staff_members',
      resourceId: 'batch',
      details: `Migration non destructive équipe : ${created} ajouté(s), ${skipped} existant(s) préservé(s)`,
      actorRole: 'admin',
    });
  };

  return {
    staff,
    allStaff: rawStaff,
    isUsingStaticFallback,
    loading,
    saveStaffMember,
    deleteStaffMember,
    seedInitialStaff,
  };
}

// ============================================================================
// PUBLIC SERVICES (Firestore icdd_services with explicit migration sentinel)
// ============================================================================
export function useServices(options?: { includeUnpublished?: boolean; enabled?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const enabled = options?.enabled ?? true;
  const { meta, markSeeded } = useCatalogMeta();
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const [rawServices, setRawServices] = useState<ServiceItem[]>(ICDD_SERVICES);
  const [isUsingStaticFallback, setIsUsingStaticFallback] = useState(true);
  const [loading, setLoading] = useState(enabled);
  const [rulesError, setRulesError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const colRef = query(collection(db, 'icdd_services'), limit(100));
    const unsub = onSnapshot(
      colRef,
      (snapshot) => {
        setRulesError(null);
        if (!snapshot.empty) {
          const list: ServiceItem[] = snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ServiceItem, 'id'>),
          }));
          list.sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
          setRawServices(list);
          setIsUsingStaticFallback(false);
        } else if (metaRef.current.servicesSeeded) {
          setRawServices([]);
          setIsUsingStaticFallback(false);
        } else {
          setRawServices(ICDD_SERVICES);
          setIsUsingStaticFallback(true);
        }
        setLoading(false);
      },
      (err) => {
        setRulesError(
          (err as { code?: string })?.code === 'permission-denied'
            ? "La collection Firestore 'icdd_services' nécessite le déploiement des nouvelles règles Firestore."
            : err.message
        );
        setRawServices(ICDD_SERVICES);
        setIsUsingStaticFallback(true);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled]);

  const services = includeUnpublished
    ? rawServices
    : rawServices.filter((s) => s.published !== false && !s.archived);

  const saveService = async (service: ServiceItem) => {
    const docId = service.id || 'srv_' + Date.now();
    await setDoc(
      doc(db, 'icdd_services', docId),
      omitUndefined({
        ...service,
        id: docId,
        published: service.published !== false,
        archived: Boolean(service.archived),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
    await markSeeded('servicesSeeded');
    await logMusalaActivity({
      action: 'service.save',
      resourceType: 'icdd_services',
      resourceId: docId,
      details: `Service "${service.title}"`,
      actorRole: 'admin',
    });
    return docId;
  };

  const deleteService = async (serviceId: string) => {
    await deleteDoc(doc(db, 'icdd_services', serviceId));
    await markSeeded('servicesSeeded');
    await logMusalaActivity({
      action: 'service.delete',
      resourceType: 'icdd_services',
      resourceId: serviceId,
      details: `Suppression service ${serviceId}`,
      actorRole: 'admin',
    });
  };

  const seedInitialServices = async () => {
    const { created, skipped } = await seedMissingDocs(
      'icdd_services',
      ICDD_SERVICES,
      (s, idx) => ({
        ...s,
        displayOrder: idx + 1,
        published: true,
        archived: false,
        updatedAt: serverTimestamp(),
      })
    );
    await markSeeded('servicesSeeded');
    await logMusalaActivity({
      action: 'service.seed_initial',
      resourceType: 'icdd_services',
      resourceId: 'batch',
      details: `Migration non destructive services : ${created} ajouté(s), ${skipped} existant(s) préservé(s)`,
      actorRole: 'admin',
    });
  };

  return {
    services,
    allServices: rawServices,
    isUsingStaticFallback,
    rulesError,
    loading,
    saveService,
    deleteService,
    seedInitialServices,
  };
}

// ============================================================================
// PUBLIC REALISATIONS (Firestore icdd_realisations with explicit migration sentinel)
// ============================================================================
export function useRealisations(options?: { includeUnpublished?: boolean; enabled?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const enabled = options?.enabled ?? true;
  const { meta, markSeeded } = useCatalogMeta();
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const [rawItems, setRawItems] = useState<Project[]>(ICDD_PROJECTS);
  const [isUsingStaticFallback, setIsUsingStaticFallback] = useState(true);
  const [loading, setLoading] = useState(enabled);
  const [rulesError, setRulesError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const colRef = query(collection(db, 'icdd_realisations'), limit(200));
    const unsub = onSnapshot(
      colRef,
      (snapshot) => {
        setRulesError(null);
        if (!snapshot.empty) {
          const list: Project[] = snapshot.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Project, 'id'>),
          }));
          list.sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
          setRawItems(list);
          setIsUsingStaticFallback(false);
        } else if (metaRef.current.projectsSeeded) {
          setRawItems([]);
          setIsUsingStaticFallback(false);
        } else {
          setRawItems(ICDD_PROJECTS);
          setIsUsingStaticFallback(true);
        }
        setLoading(false);
      },
      (err) => {
        setRulesError(
          (err as { code?: string })?.code === 'permission-denied'
            ? "La collection Firestore 'icdd_realisations' nécessite le déploiement des nouvelles règles Firestore."
            : err.message
        );
        setRawItems(ICDD_PROJECTS);
        setIsUsingStaticFallback(true);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled]);

  const realisations = includeUnpublished
    ? rawItems
    : rawItems.filter((r) => r.published !== false && !r.archived);

  const saveRealisation = async (item: Project) => {
    const docId = item.id || 'real_' + Date.now();
    await setDoc(
      doc(db, 'icdd_realisations', docId),
      omitUndefined({
        ...item,
        id: docId,
        published: item.published !== false,
        archived: Boolean(item.archived),
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
    await markSeeded('projectsSeeded');
    await logMusalaActivity({
      action: 'realisation.save',
      resourceType: 'icdd_realisations',
      resourceId: docId,
      details: `Réalisation "${item.title}" (${item.mainCategory})`,
      actorRole: 'admin',
    });
    return docId;
  };

  const deleteRealisation = async (id: string) => {
    await deleteDoc(doc(db, 'icdd_realisations', id));
    await markSeeded('projectsSeeded');
    await logMusalaActivity({
      action: 'realisation.delete',
      resourceType: 'icdd_realisations',
      resourceId: id,
      details: `Suppression réalisation ${id}`,
      actorRole: 'admin',
    });
  };

  const seedInitialRealisations = async () => {
    const { created, skipped } = await seedMissingDocs(
      'icdd_realisations',
      ICDD_PROJECTS,
      (p, idx) => ({
        ...p,
        displayOrder: idx + 1,
        published: true,
        archived: false,
        updatedAt: serverTimestamp(),
      })
    );
    await markSeeded('projectsSeeded');
    await logMusalaActivity({
      action: 'realisation.seed_initial',
      resourceType: 'icdd_realisations',
      resourceId: 'batch',
      details: `Migration non destructive réalisations : ${created} ajoutée(s), ${skipped} existante(s) préservée(s)`,
      actorRole: 'admin',
    });
  };

  return {
    realisations,
    allRealisations: rawItems,
    isUsingStaticFallback,
    rulesError,
    loading,
    saveRealisation,
    deleteRealisation,
    seedInitialRealisations,
  };
}

// ============================================================================
// COMMERCIAL QUOTES (Full CRUD + Duplicate + Transfer to Musala)
// ============================================================================
export function useQuotes(enabled = true) {
  const [quotes, setQuotes] = useState<ClientQuote[]>([]);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setQuotes([]);
      setLoading(false);
      return;
    }
    let active = true;
    let fallbackUnsubscribe: (() => void) | null = null;
    setLoading(true);
    const colRef = collection(db, 'quotes');
    const q = query(colRef, orderBy('createdAt', 'desc'), limit(150));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        const list: ClientQuote[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ClientQuote, 'id'>),
        }));
        setQuotes(list);
        setLoading(false);
      },
      (error) => {
        if (!active) return;
        if ((error as { code?: string })?.code === 'permission-denied') {
          console.warn('Quotes read denied:', error.message);
          setQuotes([]);
          setLoading(false);
          return;
        }
        fallbackUnsubscribe = onSnapshot(
          query(colRef, limit(150)),
          (fallbackSnapshot) => {
            if (!active) return;
            const list: ClientQuote[] = fallbackSnapshot.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ClientQuote, 'id'>),
            }));
            setQuotes(list);
            setLoading(false);
          },
          (fallbackError) => {
            if (!active) return;
            console.warn('Quotes fallback read error:', fallbackError.message);
            setQuotes([]);
            setLoading(false);
          }
        );
      }
    );

    return () => {
      active = false;
      unsubscribe();
      if (fallbackUnsubscribe) fallbackUnsubscribe();
    };
  }, [enabled]);

  const createAdminQuote = async (quote: Omit<ClientQuote, 'id' | 'createdAt'>) => {
    const id = `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const quoteCode =
      quote.quoteCode || `ICDD-D-${new Date().getFullYear()}-${String(Date.now()).slice(-3)}`;
    await setDoc(
      doc(db, 'quotes', id),
      omitUndefined({
        ...quote,
        userId: quote.userId || auth.currentUser?.uid || 'guest',
        quoteCode,
        clientEmail: quote.clientEmail || '',
        wallArea: Math.max(1, Number(quote.wallArea) || 1),
        currency: quote.currency || 'USD',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await logMusalaActivity({
      action: 'quote.create_admin',
      resourceType: 'quotes',
      resourceId: id,
      details: `Devis ${quoteCode} pour ${quote.clientName} (${quote.totalAmount ?? quote.estimatedBudgetMax ?? 0} USD)`,
      actorRole: 'staff',
    });
    return id;
  };

  const updateQuoteFull = async (quoteId: string, updates: Partial<ClientQuote>) => {
    const { id: _ignore, createdAt: _ignoreCreated, ...rest } = updates;
    await updateDoc(
      doc(db, 'quotes', quoteId),
      omitUndefined({
        ...rest,
        updatedAt: serverTimestamp(),
      })
    );
    await logMusalaActivity({
      action: 'quote.update',
      resourceType: 'quotes',
      resourceId: quoteId,
      details: `Mise à jour devis ${quoteId} (statut=${updates.status || 'inchangé'})`,
      actorRole: 'staff',
    });
  };

  const updateQuoteStatus = async (quoteId: string, status: QuoteStatus) => {
    await updateDoc(doc(db, 'quotes', quoteId), {
      status,
      archived: status === 'archived',
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'quote.status',
      resourceType: 'quotes',
      resourceId: quoteId,
      details: `Statut devis → ${status}`,
      actorRole: 'staff',
    });
  };

  const duplicateQuote = async (source: ClientQuote) => {
    const {
      id: _id,
      createdAt: _c,
      updatedAt: _u,
      musalaOrderId: _mo,
      musalaOrderCode: _mc,
      transferredAt: _ta,
      transferredBy: _tb,
      ...rest
    } = source;
    return createAdminQuote({
      ...rest,
      quoteCode: `ICDD-D-${new Date().getFullYear()}-${String(Date.now()).slice(-3)}`,
      status: 'draft',
      archived: false,
    });
  };

  const deleteQuote = async (quoteId: string) => {
    await deleteDoc(doc(db, 'quotes', quoteId));
    await logMusalaActivity({
      action: 'quote.delete',
      resourceType: 'quotes',
      resourceId: quoteId,
      details: `Suppression définitive devis ${quoteId}`,
      actorRole: 'admin',
    });
  };

  const transferQuoteToMusala = async (quote: ClientQuote) => {
    if (!auth.currentUser) throw new Error('Authentification requise.');
    const safeSourceId = quote.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
    const musalaId = `musala_quote_${safeSourceId}`;
    const year = new Date().getFullYear();
    const seqField = `orderSeq_${year}`;
    const actorUid = auth.currentUser.uid;
    const actorName = auth.currentUser.displayName || auth.currentUser.email || 'Administrateur';
    const nowIso = new Date().toISOString();

    const quoteRef = doc(db, 'quotes', quote.id);
    const targetRef = doc(db, 'musala_orders', musalaId);
    const counterRef = COUNTERS_REF();

    const orderCode = await runTransaction(db, async (tx) => {
      const [sourceSnap, targetSnap, counterSnap] = await Promise.all([
        tx.get(quoteRef),
        tx.get(targetRef),
        tx.get(counterRef),
      ]);

      if (!sourceSnap.exists()) {
        throw new Error('Devis source introuvable dans Firestore.');
      }
      const existingMusalaId = sourceSnap.data()?.musalaOrderId;
      if (existingMusalaId || targetSnap.exists()) {
        const existingCode =
          sourceSnap.data()?.musalaOrderCode || targetSnap.data()?.orderCode || existingMusalaId || musalaId;
        throw new Error(`Ce devis a déjà été transféré vers Musala (${existingCode}).`);
      }

      const prevSeq = Number(counterSnap.exists() ? counterSnap.data()?.[seqField] || 0 : 0);
      const nextSeq = prevSeq + 1;
      const generatedCode = formatYearlyOrderCode(year, nextSeq);

      const estimated = Number(quote.totalAmount ?? quote.estimatedBudgetMax ?? 0) || 0;
      const musalaPayload = omitUndefined({
        id: musalaId,
        orderCode: generatedCode,
        clientName: quote.clientName,
        clientPhone: quote.clientPhone || '',
        clientEmail: quote.clientEmail || '',
        clientAddress: quote.clientAddress || '',
        siteLocation: quote.siteLocation || quote.roomType || 'Kinshasa',
        preferredContact: 'whatsapp',
        serviceType: quote.selectedOffer || 'Décoration intérieure',
        category: quote.roomType || 'Décoration',
        description: quote.clientMessage || `Devis ${quote.quoteCode || quote.id} — ${quote.wallArea} m²`,
        additionalNotes: quote.internalNotes || '',
        receivedDate: nowIso.slice(0, 10),
        ownerUid: actorUid,
        ownerName: actorName,
        quoteReference: quote.quoteCode || quote.id,
        estimatedAmount: estimated,
        ...(quote.status === 'accepted' ? { acceptedAmount: estimated } : {}),
        currency: quote.currency || 'USD',
        status: quote.status === 'accepted' ? 'quote_accepted' : 'constat_to_schedule',
        sourceQuoteId: quote.id,
        constatAppointments: [],
        activeAccessTokenHash: null,
        exchangeHistory: [
          {
            date: nowIso.slice(0, 10),
            author: actorName,
            note: `Transféré atomiquement depuis le devis commercial ${quote.quoteCode || quote.id}.`,
          },
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(counterRef, { [seqField]: nextSeq, updatedAt: serverTimestamp() }, { merge: true });
      tx.set(targetRef, musalaPayload);
      tx.update(quoteRef, {
        musalaOrderId: musalaId,
        musalaOrderCode: generatedCode,
        transferredBy: actorName,
        transferredAt: nowIso,
        updatedAt: serverTimestamp(),
      });

      return generatedCode;
    });

    await logMusalaActivity({
      action: 'quote.transfer_to_musala',
      resourceType: 'quotes',
      resourceId: quote.id,
      details: `Devis ${quote.quoteCode || quote.id} transféré vers Musala (${orderCode})`,
      afterSummary: `musalaOrderId=${musalaId}, orderCode=${orderCode}`,
      result: 'success',
      actorRole: 'admin',
    });

    return { musalaId, orderCode };
  };

  return {
    quotes,
    loading,
    createAdminQuote,
    updateQuoteFull,
    updateQuoteStatus,
    duplicateQuote,
    deleteQuote,
    transferQuoteToMusala,
  };
}

// ============================================================================
// CONTACT MESSAGES
// ============================================================================
export function useContactMessages(enabled = true) {
  const [messages, setMessages] = useState<ClientMessage[]>([]);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setMessages([]);
      setLoading(false);
      return;
    }
    let active = true;
    let fallbackUnsubscribe: (() => void) | null = null;
    setLoading(true);
    const colRef = collection(db, 'messages');
    const q = query(colRef, orderBy('createdAt', 'desc'), limit(150));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        const list: ClientMessage[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ClientMessage, 'id'>),
        }));
        setMessages(list);
        setLoading(false);
      },
      (error) => {
        if (!active) return;
        if ((error as { code?: string })?.code === 'permission-denied') {
          console.warn('Messages read denied:', error.message);
          setMessages([]);
          setLoading(false);
          return;
        }
        fallbackUnsubscribe = onSnapshot(
          query(colRef, limit(150)),
          (fallbackSnapshot) => {
            if (!active) return;
            const list: ClientMessage[] = fallbackSnapshot.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ClientMessage, 'id'>),
            }));
            setMessages(list);
            setLoading(false);
          },
          (fallbackError) => {
            if (!active) return;
            console.warn('Messages fallback read error:', fallbackError.message);
            setMessages([]);
            setLoading(false);
          }
        );
      }
    );

    return () => {
      active = false;
      unsubscribe();
      if (fallbackUnsubscribe) fallbackUnsubscribe();
    };
  }, [enabled]);

  const updateMessageStatus = async (messageId: string, status: 'unread' | 'read' | 'archived') => {
    await updateDoc(doc(db, 'messages', messageId), { status });
    await logMusalaActivity({
      action: 'message.status',
      resourceType: 'messages',
      resourceId: messageId,
      details: `Statut message contact → ${status}`,
      afterSummary: `status=${status}`,
      result: 'success',
      actorRole: 'admin',
    });
  };

  const deleteMessage = async (messageId: string) => {
    await deleteDoc(doc(db, 'messages', messageId));
    await logMusalaActivity({
      action: 'message.delete',
      resourceType: 'messages',
      resourceId: messageId,
      details: `Suppression message contact ${messageId}`,
      actorRole: 'admin',
    });
  };

  return { messages, loading, updateMessageStatus, deleteMessage };
}

// ============================================================================
// PUBLIC DIRECT ORDER CREATION (Preserved for public Shop / Realisations)
// ============================================================================
export async function createDirectOrder(params: {
  orderId?: string;
  userId?: string;
  itemId: string;
  title: string;
  category: string;
  imageUrl: string;
  clientName: string;
  clientPhone: string;
  commune: string;
  notes?: string;
  estimatedPrice?: number;
}): Promise<string> {
  const orderId = params.orderId || `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const docRef = doc(db, 'direct_orders', orderId);

  const payload: Record<string, unknown> = {
    userId: params.userId || 'guest',
    itemId: params.itemId.slice(0, 128),
    title: params.title.trim().slice(0, 200),
    category: params.category.trim().slice(0, 100),
    imageUrl: (params.imageUrl || '').slice(0, 500),
    clientName: params.clientName.trim().slice(0, 100),
    clientPhone: params.clientPhone.trim().slice(0, 50),
    commune: params.commune.trim().slice(0, 100),
    status: 'pending',
    createdAt: serverTimestamp(),
  };

  if (params.notes && params.notes.trim()) {
    payload.notes = params.notes.trim().slice(0, 1000);
  }
  if (typeof params.estimatedPrice === 'number' && params.estimatedPrice >= 0) {
    payload.estimatedPrice = params.estimatedPrice;
  }

  try {
    await setDoc(docRef, payload);
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `direct_orders/${orderId}`);
    throw error;
  }
}

// ============================================================================
// ADMIN DIRECT ORDERS (Full CRUD + Financials + Cancel/Archive + Transfer Musala)
// ============================================================================
export function useDirectOrders(enabled = true) {
  const [orders, setOrders] = useState<DirectOrder[]>([]);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) {
      setOrders([]);
      setLoading(false);
      return;
    }
    let active = true;
    let fallbackUnsubscribe: (() => void) | null = null;
    setLoading(true);
    const colRef = collection(db, 'direct_orders');
    const q = query(colRef, orderBy('createdAt', 'desc'), limit(150));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        const list: DirectOrder[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DirectOrder, 'id'>),
        }));
        setOrders(list);
        setLoading(false);
      },
      (error) => {
        if (!active) return;
        if ((error as { code?: string })?.code === 'permission-denied') {
          console.warn('Direct orders read denied:', error.message);
          setOrders([]);
          setLoading(false);
          return;
        }
        fallbackUnsubscribe = onSnapshot(
          query(colRef, limit(150)),
          (fallbackSnapshot) => {
            if (!active) return;
            const list: DirectOrder[] = fallbackSnapshot.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<DirectOrder, 'id'>),
            }));
            setOrders(list);
            setLoading(false);
          },
          (fallbackError) => {
            if (!active) return;
            console.warn('Direct orders fallback read error:', fallbackError.message);
            setOrders([]);
            setLoading(false);
          }
        );
      }
    );

    return () => {
      active = false;
      unsubscribe();
      if (fallbackUnsubscribe) fallbackUnsubscribe();
    };
  }, [enabled]);

  const createAdminDirectOrder = async (order: Omit<DirectOrder, 'id' | 'createdAt'>) => {
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const orderCode =
      order.orderCode || `ICDD-CD-${new Date().getFullYear()}-${String(Date.now()).slice(-3)}`;
    const actor = auth.currentUser?.displayName || auth.currentUser?.email || 'Admin';
    await setDoc(
      doc(db, 'direct_orders', orderId),
      omitUndefined({
        ...order,
        orderCode,
        userId: order.userId || auth.currentUser?.uid || 'guest',
        itemId: order.itemId || 'manual_admin',
        imageUrl: order.imageUrl || '',
        currency: order.currency || 'USD',
        history: [
          ...(order.history || []),
          { date: new Date().toISOString().slice(0, 10), author: actor, note: 'Commande créée depuis l’administration.' },
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await logMusalaActivity({
      action: 'direct_order.create_admin',
      resourceType: 'direct_orders',
      resourceId: orderId,
      details: `Commande ${orderCode} — ${order.clientName} (${order.title})`,
      actorRole: 'admin',
    });
    return orderId;
  };

  const updateDirectOrderFull = async (orderId: string, updates: Partial<DirectOrder>) => {
    const { id: _id, createdAt: _c, ...rest } = updates;
    await updateDoc(
      doc(db, 'direct_orders', orderId),
      omitUndefined({
        ...rest,
        updatedAt: serverTimestamp(),
      })
    );
    await logMusalaActivity({
      action: 'direct_order.update',
      resourceType: 'direct_orders',
      resourceId: orderId,
      details: `Mise à jour commande ${orderId} (statut=${updates.status || 'inchangé'})`,
      actorRole: 'admin',
    });
  };

  const updateOrderStatus = async (orderId: string, status: DirectOrderStatus) => {
    await updateDoc(doc(db, 'direct_orders', orderId), {
      status,
      archived: status === 'archived',
      cancelled: status === 'cancelled',
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'direct_order.status',
      resourceType: 'direct_orders',
      resourceId: orderId,
      details: `Statut commande → ${status}`,
      actorRole: 'admin',
    });
  };

  const deleteOrder = async (orderId: string) => {
    await deleteDoc(doc(db, 'direct_orders', orderId));
    await logMusalaActivity({
      action: 'direct_order.delete',
      resourceType: 'direct_orders',
      resourceId: orderId,
      details: `Suppression définitive commande ${orderId}`,
      actorRole: 'admin',
    });
  };

  const transferOrderToMusala = async (order: DirectOrder) => {
    if (!auth.currentUser) throw new Error('Authentification requise.');
    const safeSourceId = order.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
    const musalaId = `musala_ord_${safeSourceId}`;
    const year = new Date().getFullYear();
    const seqField = `orderSeq_${year}`;
    const actorUid = auth.currentUser.uid;
    const actorName = auth.currentUser.displayName || auth.currentUser.email || 'Administrateur';
    const nowIso = new Date().toISOString();

    const orderRef = doc(db, 'direct_orders', order.id);
    const targetRef = doc(db, 'musala_orders', musalaId);
    const counterRef = COUNTERS_REF();

    const orderCode = await runTransaction(db, async (tx) => {
      const [sourceSnap, targetSnap, counterSnap] = await Promise.all([
        tx.get(orderRef),
        tx.get(targetRef),
        tx.get(counterRef),
      ]);

      if (!sourceSnap.exists()) {
        throw new Error('Commande source introuvable dans Firestore.');
      }
      const existingMusalaId = sourceSnap.data()?.musalaOrderId;
      if (existingMusalaId || targetSnap.exists()) {
        const existingCode =
          sourceSnap.data()?.musalaOrderCode || targetSnap.data()?.orderCode || existingMusalaId || musalaId;
        throw new Error(`Cette commande a déjà été transférée vers Musala (${existingCode}).`);
      }

      const prevSeq = Number(counterSnap.exists() ? counterSnap.data()?.[seqField] || 0 : 0);
      const nextSeq = prevSeq + 1;
      const generatedCode = formatYearlyOrderCode(year, nextSeq);

      const depositVal = order.expectedDeposit ?? order.receivedDeposit;
      const musalaPayload = omitUndefined({
        id: musalaId,
        orderCode: generatedCode,
        clientName: order.clientName,
        clientPhone: order.clientPhone,
        clientEmail: order.clientEmail || '',
        clientAddress: order.address || '',
        siteLocation: order.commune || 'Kinshasa',
        preferredContact: order.preferredContact || 'whatsapp',
        serviceType: order.serviceType || order.title,
        category: order.category || 'Décoration',
        description: order.description || order.notes || order.title,
        additionalNotes: order.internalNotes || '',
        mediaUrls: order.attachments || (order.imageUrl ? [order.imageUrl] : []),
        receivedDate: nowIso.slice(0, 10),
        ownerUid: actorUid,
        ownerName: actorName,
        quoteReference: order.quoteRef || order.orderCode || order.id,
        estimatedAmount: order.estimatedPrice ?? 0,
        ...(typeof order.acceptedPrice === 'number' && Number.isFinite(order.acceptedPrice)
          ? { acceptedAmount: order.acceptedPrice }
          : {}),
        ...(typeof depositVal === 'number' && Number.isFinite(depositVal)
          ? { depositAmount: depositVal }
          : {}),
        depositPaid:
          order.paymentStatus === 'paid' ||
          (Number(order.receivedDeposit) > 0 &&
            Number(order.receivedDeposit) >= Number(order.expectedDeposit || 0)),
        currency: order.currency || 'USD',
        status: 'new_request',
        sourceDirectOrderId: order.id,
        constatAppointments: [],
        activeAccessTokenHash: null,
        exchangeHistory: [
          {
            date: nowIso.slice(0, 10),
            author: actorName,
            note: `Transférée atomiquement depuis la commande commerciale ${order.orderCode || order.id} (${order.title}).`,
          },
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const prevHistory = Array.isArray(sourceSnap.data()?.history) ? sourceSnap.data()?.history : [];
      tx.set(counterRef, { [seqField]: nextSeq, updatedAt: serverTimestamp() }, { merge: true });
      tx.set(targetRef, musalaPayload);
      tx.update(orderRef, {
        musalaOrderId: musalaId,
        musalaOrderCode: generatedCode,
        transferredBy: actorName,
        transferredAt: nowIso,
        history: [
          ...prevHistory,
          {
            date: nowIso.slice(0, 10),
            author: actorName,
            note: `Transférée vers Musala (${generatedCode}).`,
          },
        ],
        updatedAt: serverTimestamp(),
      });

      return generatedCode;
    });

    await logMusalaActivity({
      action: 'direct_order.transfer_to_musala',
      resourceType: 'direct_orders',
      resourceId: order.id,
      details: `Commande ${order.orderCode || order.id} transférée vers Musala (${orderCode})`,
      afterSummary: `musalaOrderId=${musalaId}, orderCode=${orderCode}`,
      result: 'success',
      actorRole: 'admin',
    });

    return { musalaId, orderCode };
  };

  return {
    orders,
    loading,
    createAdminDirectOrder,
    updateDirectOrderFull,
    updateOrderStatus,
    deleteOrder,
    transferOrderToMusala,
  };
}

// ============================================================================
// HOMEPAGE CONFIGURATION (app_settings/homepage_config)
// ============================================================================
const HOMEPAGE_CONFIG_REF = () => doc(db, 'app_settings', 'homepage_config');

export const DEFAULT_HERO_SLIDES: HomepageHeroSlide[] = [
  {
    id: 'hero-icdd-real-19',
    title: 'Salon Contemporain & Lignes Épurées',
    subtitle: 'Harmonie des enduits fins, éclairage indirect tamisé et agencement sur mesure.',
    category: 'Déco Maison • Appartement',
    location: 'Kinshasa, Gombe',
    image: ICDD_ASSETS.r19,
    projectId: 'appartement-moderne-kinshasa',
  },
  {
    id: 'hero-icdd-real-16',
    title: 'Habillage Mural Tasseaux & Marbre Noir',
    subtitle: 'Combinaison raffinée de tasseaux de bois nobles, marbre sombre poli et rubans LED intégrés.',
    category: 'Déco Maison • Habillage Mural',
    location: 'Kinshasa, Ngaliema',
    image: ICDD_ASSETS.r16,
    projectId: 'realisation-suite-moderne-kinshasa',
  },
  {
    id: 'hero-icdd-bureau-1',
    title: 'Bureau Exécutif & Espace de Direction',
    subtitle: 'Agencement professionnel contemporain, habillage mural acoustique et éclairage ergonomique.',
    category: 'Déco Bureau',
    location: 'Kinshasa, Gombe',
    image: ICDD_ASSETS.bureau1,
    projectId: 'bureau-direction-moderne-kinshasa',
  },
  {
    id: 'hero-icdd-cuisine-1',
    title: 'Cuisine Moderne Américaine & Îlot Central',
    subtitle: 'Conception sur-mesure haut de gamme, placards intégrés et finitions laquées.',
    category: 'Déco Cuisine',
    location: 'Kinshasa, Gombe',
    image: ICDD_ASSETS.cuisine1,
    projectId: 'cuisine-moderne-sur-mesure-kinshasa',
  },
  {
    id: 'hero-icdd-real-22',
    title: 'Espace de Vie & Décoration Contemporaine',
    subtitle: 'Harmonie des volumes, boiseries décoratives et finitions soignées.',
    category: 'Déco Maison • Séjour',
    location: 'Kinshasa, Macampagne',
    image: ICDD_ASSETS.r22,
    projectId: 'appartement-lounge-ngaliema',
  },
  {
    id: 'hero-icdd-chambre-2',
    title: 'Suite Parentale & Staff Profilé Lumineux',
    subtitle: 'Ambiance reposante, tête de lit sur-mesure et éclairage d’ambiance indirect.',
    category: 'Déco Maison • Chambre',
    location: 'Kinshasa, Mont-Fleury',
    image: ICDD_ASSETS.chambre2,
    projectId: 'chambre-suite-royale-gombe',
  },
];

export const DEFAULT_HOMEPAGE_CONFIG: Required<
  Pick<
    HomepageConfig,
    | 'accueilBackgroundImage'
    | 'mobileHeroMainImage'
    | 'heroSlides'
    | 'universeOverrides'
    | 'savoirFaireImages'
    | 'shopPreviewImages'
  >
> & { featuredProjectId?: string } = {
  accueilBackgroundImage: icddDecoBg,
  mobileHeroMainImage: '/IMG_0385.png',
  heroSlides: DEFAULT_HERO_SLIDES,
  universeOverrides: {
    Décoration: {
      kicker: 'Salons & Réceptions',
      title: 'Salons Contemporains & Royaux',
      shortDesc: 'Stuc vénitien, marbre et gorges LED sur mesure pour vos espaces de vie.',
      craftDetails: 'Stuc vénitien · Gorges LED · Marbre',
      startingLabel: 'Dès 350 $',
      image: ICDD_ASSETS.r7,
    },
    Cuisines: {
      kicker: 'Art Culinaire',
      title: 'Cuisines Épurées sur Mesure',
      shortDesc: 'Plans en quartz, îlots rétroéclairés et caissons hydrofuges haute densité.',
      craftDetails: 'Plans Quartz · Îlot central · Soft-close',
      startingLabel: 'Dès 500 $',
      image: ICDD_ASSETS.cuisine3,
    },
    Staff: {
      kicker: 'Art du Plâtre',
      title: 'Staff, Rosaces & Faux-Plafonds',
      shortDesc: 'Moulage manuel, corniches sculptées et gorges lumineuses invisibles.',
      craftDetails: 'Plâtre fibré · Corniches · LED doubles',
      startingLabel: 'Dès 250 $',
      image: ICDD_ASSETS.sp3,
    },
    Portes: {
      kicker: 'Menuiserie Noble',
      title: 'Blocs-Portes Isophoniques',
      shortDesc: 'Vantaux pleins acoustiques, charnières 3D invisibles et serrures magnétiques.',
      craftDetails: 'Âme acoustique · Rainurages · Pose précise',
      startingLabel: 'Dès 290 $',
      image: ICDD_ASSETS.porte2,
    },
    Chambres: {
      kicker: 'Espace Nuit',
      title: 'Suites & Têtes de Lit Déco',
      shortDesc: 'Panneaux velours, tasseaux bois et dressings rétroéclairés du sol au plafond.',
      craftDetails: 'Têtes de lit · Tasseaux chêne · Dressing LED',
      startingLabel: 'Dès 350 $',
      image: ICDD_ASSETS.chambre5,
    },
    Bureaux: {
      kicker: 'Espaces Pro',
      title: 'Cabinets & Bureaux Dirigeants',
      shortDesc: 'Claustras bois, habillage acoustique feutré et agencement corporate.',
      craftDetails: 'Claustras bois · Acoustique · Lumière',
      startingLabel: 'Dès 350 $',
      image: ICDD_ASSETS.bureau2,
    },
    Appartements: {
      kicker: 'Résidences Clé en Main',
      title: 'Appartements & Villas Standing',
      shortDesc: 'Restructuration complète, décoration murale et éclairage architectural.',
      craftDetails: 'Rénovation globale · Stuc · Éclairage',
      startingLabel: 'Dès 500 $',
      image: ICDD_ASSETS.r19,
    },
    Meubles: {
      kicker: 'Mobilier sur Mesure',
      title: 'Meubles TV, Dressings & Buffets',
      shortDesc: 'Meubles suspendus, dressings vitrés et buffets cannelés fabriqués sur mesure.',
      craftDetails: 'Meuble TV · Dressing · Buffet',
      startingLabel: 'Dès 450 $',
      image: ICDD_ASSETS.r17,
    },
  },
  savoirFaireImages: {
    salon: ICDD_ASSETS.r21,
    cuisine: ICDD_ASSETS.cuisine1,
    staff: ICDD_ASSETS.sp2,
    portes: ICDD_ASSETS.porte1,
  },
  shopPreviewImages: {
    peintures: ICDD_ASSETS.r26,
    portes: ICDD_ASSETS.porte1,
    cuisines: ICDD_ASSETS.cuisine2,
    staff: ICDD_ASSETS.sp8,
  },
};

export function mergeHomepageConfig(raw?: HomepageConfig | null) {
  const src = raw || {};
  const mergedUniverses: Partial<Record<HomepageDomainKey, NonNullable<HomepageConfig['universeOverrides']>[HomepageDomainKey]>> = {};
  (Object.keys(DEFAULT_HOMEPAGE_CONFIG.universeOverrides) as HomepageDomainKey[]).forEach((key) => {
    mergedUniverses[key] = {
      ...(DEFAULT_HOMEPAGE_CONFIG.universeOverrides[key] || {}),
      ...(src.universeOverrides?.[key] || {}),
    };
  });

  return {
    accueilBackgroundImage: src.accueilBackgroundImage || DEFAULT_HOMEPAGE_CONFIG.accueilBackgroundImage,
    mobileHeroMainImage: src.mobileHeroMainImage || DEFAULT_HOMEPAGE_CONFIG.mobileHeroMainImage,
    heroSlides:
      Array.isArray(src.heroSlides) && src.heroSlides.length > 0
        ? src.heroSlides
        : DEFAULT_HOMEPAGE_CONFIG.heroSlides,
    universeOverrides: mergedUniverses,
    savoirFaireImages: {
      ...DEFAULT_HOMEPAGE_CONFIG.savoirFaireImages,
      ...(src.savoirFaireImages || {}),
    },
    shopPreviewImages: {
      ...DEFAULT_HOMEPAGE_CONFIG.shopPreviewImages,
      ...(src.shopPreviewImages || {}),
    },
    featuredProjectId: src.featuredProjectId,
  };
}

export function useHomepageConfig(enabled = true) {
  const [rawConfig, setRawConfig] = useState<HomepageConfig | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [isUsingDefault, setIsUsingDefault] = useState(true);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const unsub = onSnapshot(
      HOMEPAGE_CONFIG_REF(),
      (snap) => {
        setRulesError(null);
        if (snap.exists()) {
          setRawConfig(snap.data() as HomepageConfig);
          setIsUsingDefault(false);
        } else {
          setRawConfig(null);
          setIsUsingDefault(true);
        }
        setLoading(false);
      },
      (err) => {
        setRulesError(
          (err as { code?: string })?.code === 'permission-denied'
            ? "Le document Firestore 'app_settings/homepage_config' nécessite le déploiement des nouvelles règles Firestore."
            : err.message
        );
        setRawConfig(null);
        setIsUsingDefault(true);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled]);

  const config = useMemo(() => mergeHomepageConfig(rawConfig), [rawConfig]);

  const saveHomepageConfig = async (next: HomepageConfig) => {
    const actorUid = auth.currentUser?.uid || '';
    const cleaned = omitUndefined({
      accueilBackgroundImage: next.accueilBackgroundImage,
      mobileHeroMainImage: next.mobileHeroMainImage,
      heroSlides: next.heroSlides,
      universeOverrides: next.universeOverrides,
      savoirFaireImages: next.savoirFaireImages,
      shopPreviewImages: next.shopPreviewImages,
      featuredProjectId: next.featuredProjectId,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await setDoc(HOMEPAGE_CONFIG_REF(), cleaned, { merge: true });
    logMusalaActivity({
      action: 'homepage_config.save',
      resourceType: 'app_settings',
      resourceId: 'homepage_config',
      details: "Mise à jour de la configuration visuelle de la page d'accueil",
      actorRole: 'admin',
    }).catch(() => {});
  };

  const resetHomepageConfig = async () => {
    const actorUid = auth.currentUser?.uid || '';
    await setDoc(HOMEPAGE_CONFIG_REF(), {
      accueilBackgroundImage: DEFAULT_HOMEPAGE_CONFIG.accueilBackgroundImage,
      mobileHeroMainImage: DEFAULT_HOMEPAGE_CONFIG.mobileHeroMainImage,
      heroSlides: DEFAULT_HOMEPAGE_CONFIG.heroSlides,
      universeOverrides: DEFAULT_HOMEPAGE_CONFIG.universeOverrides,
      savoirFaireImages: DEFAULT_HOMEPAGE_CONFIG.savoirFaireImages,
      shopPreviewImages: DEFAULT_HOMEPAGE_CONFIG.shopPreviewImages,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'homepage_config.reset',
      resourceType: 'app_settings',
      resourceId: 'homepage_config',
      details: "Réinitialisation des médias par défaut de la page d'accueil",
      actorRole: 'admin',
    });
  };

  return {
    config,
    rawConfig,
    loading,
    rulesError,
    isUsingDefault,
    saveHomepageConfig,
    resetHomepageConfig,
  };
}

// ============================================================================
// MULTI-PAGE CUSTOM SLIDES (site_slides collection)
// ============================================================================
export function useSiteSlides(options?: { includeUnpublished?: boolean; enabled?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const enabled = options?.enabled ?? true;
  const [rawSlides, setRawSlides] = useState<SiteSlide[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [rulesError, setRulesError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const colRef = query(collection(db, 'site_slides'), limit(100));
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        setRulesError(null);
        const list: SiteSlide[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SiteSlide, 'id'>),
        }));
        list.sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
        setRawSlides(list);
        setLoading(false);
      },
      (err) => {
        const code = (err as { code?: string })?.code;
        if (code === 'permission-denied') {
          setRulesError(
            "La collection 'site_slides' nécessite le déploiement des règles Firestore."
          );
          setLoading(false);
          return;
        }
        if (code === 'unavailable' || code === 'failed-precondition') {
          setLoading(false);
          return;
        }
        handleFirestoreError(err, OperationType.GET, 'site_slides');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [enabled]);

  const slides = includeUnpublished
    ? rawSlides
    : rawSlides.filter((s) => s.published !== false);

  const saveSlide = async (slide: Omit<SiteSlide, 'updatedAt' | 'updatedBy'>) => {
    const actorUid = auth.currentUser?.uid || '';
    const docId =
      slide.id && /^[a-zA-Z0-9_-]{1,128}$/.test(slide.id)
        ? slide.id
        : `slide_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const payload = omitUndefined({
      id: docId,
      title: slide.title.trim().slice(0, 140),
      subtitle: (slide.subtitle || '').trim().slice(0, 300),
      category: (slide.category || '').trim().slice(0, 80),
      location: (slide.location || '').trim().slice(0, 120),
      image: slide.image.trim(),
      placement: slide.placement,
      ctaLabel: slide.ctaLabel?.trim() ? slide.ctaLabel.trim().slice(0, 60) : undefined,
      ctaTarget: slide.ctaLabel?.trim() && slide.ctaTarget ? slide.ctaTarget : undefined,
      projectId: slide.projectId?.trim() || undefined,
      displayOrder: Number.isFinite(Number(slide.displayOrder)) ? Number(slide.displayOrder) : 0,
      published: slide.published !== false,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'site_slides', docId), payload);
    await logMusalaActivity({
      action: 'site_slide.save',
      resourceType: 'site_slides',
      resourceId: docId,
      details: `Slide "${payload.title}" (${payload.placement})`,
      actorRole: 'admin',
    });
    return docId;
  };

  const deleteSlide = async (slideId: string) => {
    await deleteDoc(doc(db, 'site_slides', slideId));
    await logMusalaActivity({
      action: 'site_slide.delete',
      resourceType: 'site_slides',
      resourceId: slideId,
      details: `Suppression slide ${slideId}`,
      actorRole: 'admin',
    });
  };

  return {
    slides,
    allSlides: rawSlides,
    loading,
    rulesError,
    saveSlide,
    deleteSlide,
  };
}



import { useState, useEffect } from 'react';
import {
  collection,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  serverTimestamp,
  query,
  orderBy,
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
} from '../types';
import { ICDD_SHOP_PRODUCTS } from '../data/shop';
import { INITIAL_STAFF_MEMBERS } from '../data/staff';
import { ICDD_SERVICES } from '../data/services';
import { ICDD_PROJECTS } from '../data/projects';
import { generateOrderCode } from './musalaHelpers';
import { logMusalaActivity } from './useMusala';

const CATALOG_META_REF = () => doc(db, 'app_settings', 'catalog_meta');

export function useCatalogMeta() {
  const [meta, setMeta] = useState<CatalogMeta>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      CATALOG_META_REF(),
      (snap) => {
        setMeta(snap.exists() ? (snap.data() as CatalogMeta) : {});
        setLoaded(true);
      },
      () => {
        // Fallback safely if rules for app_settings are not yet deployed
        setMeta({});
        setLoaded(true);
      }
    );
    return () => unsub();
  }, []);

  const markSeeded = async (key: keyof Pick<CatalogMeta, 'shopSeeded' | 'staffSeeded' | 'servicesSeeded' | 'projectsSeeded'>) => {
    try {
      await setDoc(CATALOG_META_REF(), { [key]: true, updatedAt: serverTimestamp() }, { merge: true });
    } catch (err) {
      console.warn(`Could not persist catalog_meta.${key}:`, err);
    }
  };

  return { meta, loaded, markSeeded };
}

// ============================================================================
// SHOP PRODUCTS (No silent fallback after explicit migration/empty flag)
// ============================================================================
export function useShopProducts(options?: { includeUnpublished?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const { meta, markSeeded } = useCatalogMeta();
  const [rawProducts, setRawProducts] = useState<ShopProduct[]>(ICDD_SHOP_PRODUCTS);
  const [isUsingStaticFallback, setIsUsingStaticFallback] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'shop_products');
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
        } else if (meta.shopSeeded) {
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
        handleFirestoreError(error, OperationType.GET, 'shop_products');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [meta.shopSeeded]);

  const products = includeUnpublished
    ? rawProducts
    : rawProducts.filter((p) => p.published !== false && !p.archived);

  const saveProduct = async (product: ShopProduct) => {
    const docId = product.id || 'p_' + Date.now();
    const docRef = doc(db, 'shop_products', docId);
    await setDoc(
      docRef,
      {
        ...product,
        id: docId,
        published: product.published !== false,
        archived: Boolean(product.archived),
        updatedAt: serverTimestamp(),
      },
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
    const batch = writeBatch(db);
    ICDD_SHOP_PRODUCTS.forEach((p, idx) => {
      batch.set(
        doc(db, 'shop_products', p.id),
        {
          ...p,
          published: true,
          archived: false,
          displayOrder: idx + 1,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
    await batch.commit();
    await markSeeded('shopSeeded');
    await logMusalaActivity({
      action: 'product.seed_initial',
      resourceType: 'shop_products',
      resourceId: 'batch',
      details: `Migration de ${ICDD_SHOP_PRODUCTS.length} produits initiaux vers Firestore`,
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
export function useStaffMembers(options?: { includeUnpublished?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const { meta, markSeeded } = useCatalogMeta();
  const [rawStaff, setRawStaff] = useState<StaffMember[]>(INITIAL_STAFF_MEMBERS);
  const [isUsingStaticFallback, setIsUsingStaticFallback] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'staff_members');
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
        } else if (meta.staffSeeded) {
          setRawStaff([]);
          setIsUsingStaticFallback(false);
        } else {
          setRawStaff(INITIAL_STAFF_MEMBERS);
          setIsUsingStaticFallback(true);
        }
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'staff_members');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [meta.staffSeeded]);

  const staff = includeUnpublished
    ? rawStaff
    : rawStaff.filter((m) => m.published !== false && !m.archived);

  const saveStaffMember = async (member: StaffMember) => {
    const docId = member.id || 'staff_' + Date.now();
    await setDoc(
      doc(db, 'staff_members', docId),
      {
        ...member,
        id: docId,
        published: member.published !== false,
        archived: Boolean(member.archived),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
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
    const batch = writeBatch(db);
    INITIAL_STAFF_MEMBERS.forEach((m, idx) => {
      batch.set(
        doc(db, 'staff_members', m.id),
        {
          ...m,
          order: m.order ?? idx + 1,
          published: true,
          archived: false,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
    await batch.commit();
    await markSeeded('staffSeeded');
    await logMusalaActivity({
      action: 'staff.seed_initial',
      resourceType: 'staff_members',
      resourceId: 'batch',
      details: `Migration de ${INITIAL_STAFF_MEMBERS.length} membres initiaux vers Firestore`,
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
export function useServices(options?: { includeUnpublished?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const { meta, markSeeded } = useCatalogMeta();
  const [rawServices, setRawServices] = useState<ServiceItem[]>(ICDD_SERVICES);
  const [isUsingStaticFallback, setIsUsingStaticFallback] = useState(true);
  const [loading, setLoading] = useState(true);
  const [rulesError, setRulesError] = useState<string | null>(null);

  useEffect(() => {
    const colRef = collection(db, 'icdd_services');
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
        } else if (meta.servicesSeeded) {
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
  }, [meta.servicesSeeded]);

  const services = includeUnpublished
    ? rawServices
    : rawServices.filter((s) => s.published !== false && !s.archived);

  const saveService = async (service: ServiceItem) => {
    const docId = service.id || 'srv_' + Date.now();
    await setDoc(
      doc(db, 'icdd_services', docId),
      {
        ...service,
        id: docId,
        published: service.published !== false,
        archived: Boolean(service.archived),
        updatedAt: serverTimestamp(),
      },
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
    const batch = writeBatch(db);
    ICDD_SERVICES.forEach((s, idx) => {
      batch.set(
        doc(db, 'icdd_services', s.id),
        {
          ...s,
          displayOrder: idx + 1,
          published: true,
          archived: false,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
    await batch.commit();
    await markSeeded('servicesSeeded');
    await logMusalaActivity({
      action: 'service.seed_initial',
      resourceType: 'icdd_services',
      resourceId: 'batch',
      details: `Migration de ${ICDD_SERVICES.length} services initiaux vers Firestore`,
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
export function useRealisations(options?: { includeUnpublished?: boolean }) {
  const includeUnpublished = options?.includeUnpublished ?? false;
  const { meta, markSeeded } = useCatalogMeta();
  const [rawItems, setRawItems] = useState<Project[]>(ICDD_PROJECTS);
  const [isUsingStaticFallback, setIsUsingStaticFallback] = useState(true);
  const [loading, setLoading] = useState(true);
  const [rulesError, setRulesError] = useState<string | null>(null);

  useEffect(() => {
    const colRef = collection(db, 'icdd_realisations');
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
        } else if (meta.projectsSeeded) {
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
  }, [meta.projectsSeeded]);

  const realisations = includeUnpublished
    ? rawItems
    : rawItems.filter((r) => r.published !== false && !r.archived);

  const saveRealisation = async (item: Project) => {
    const docId = item.id || 'real_' + Date.now();
    await setDoc(
      doc(db, 'icdd_realisations', docId),
      {
        ...item,
        id: docId,
        published: item.published !== false,
        archived: Boolean(item.archived),
        updatedAt: serverTimestamp(),
      },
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
    const batch = writeBatch(db);
    ICDD_PROJECTS.forEach((p, idx) => {
      batch.set(
        doc(db, 'icdd_realisations', p.id),
        {
          ...p,
          displayOrder: idx + 1,
          published: true,
          archived: false,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    });
    await batch.commit();
    await markSeeded('projectsSeeded');
    await logMusalaActivity({
      action: 'realisation.seed_initial',
      resourceType: 'icdd_realisations',
      resourceId: 'batch',
      details: `Migration de ${ICDD_PROJECTS.length} réalisations initiales vers Firestore`,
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
    const q = query(colRef, orderBy('createdAt', 'desc'));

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
          colRef,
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
    await setDoc(doc(db, 'quotes', id), {
      ...quote,
      userId: quote.userId || auth.currentUser?.uid || 'guest',
      quoteCode,
      clientEmail: quote.clientEmail || '',
      wallArea: Math.max(1, Number(quote.wallArea) || 1),
      currency: quote.currency || 'USD',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'quote.create_admin',
      resourceType: 'quotes',
      resourceId: id,
      details: `Devis ${quoteCode} pour ${quote.clientName} (${quote.totalAmount ?? quote.estimatedBudgetMax ?? 0} USD)`,
      actorRole: 'admin',
    });
    return id;
  };

  const updateQuoteFull = async (quoteId: string, updates: Partial<ClientQuote>) => {
    const { id: _ignore, createdAt: _ignoreCreated, ...rest } = updates;
    await updateDoc(doc(db, 'quotes', quoteId), {
      ...rest,
      updatedAt: serverTimestamp(),
    });
    await logMusalaActivity({
      action: 'quote.update',
      resourceType: 'quotes',
      resourceId: quoteId,
      details: `Mise à jour devis ${quoteId} (statut=${updates.status || 'inchangé'})`,
      actorRole: 'admin',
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
      actorRole: 'admin',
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
    const currentSnap = await getDoc(doc(db, 'quotes', quote.id));
    if (currentSnap.exists() && currentSnap.data()?.musalaOrderId) {
      throw new Error(
        `Ce devis a déjà été transféré vers Musala (${currentSnap.data()?.musalaOrderCode || currentSnap.data()?.musalaOrderId}).`
      );
    }
    const musalaId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const orderCode = generateOrderCode();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Administrateur';
    const nowIso = new Date().toISOString();

    await setDoc(doc(db, 'musala_orders', musalaId), {
      id: musalaId,
      orderCode,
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
      ownerUid: auth.currentUser?.uid || 'admin',
      ownerName: actorName,
      quoteReference: quote.quoteCode || quote.id,
      estimatedAmount: quote.totalAmount ?? quote.estimatedBudgetMax ?? 0,
      acceptedAmount: quote.status === 'accepted' ? (quote.totalAmount ?? quote.estimatedBudgetMax ?? 0) : undefined,
      currency: quote.currency || 'USD',
      status: quote.status === 'accepted' ? 'quote_accepted' : 'constat_to_schedule',
      sourceQuoteId: quote.id,
      constatAppointments: [],
      exchangeHistory: [
        {
          date: nowIso.slice(0, 10),
          author: actorName,
          note: `Transféré depuis le devis commercial ${quote.quoteCode || quote.id}.`,
        },
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'quotes', quote.id), {
      musalaOrderId: musalaId,
      musalaOrderCode: orderCode,
      transferredBy: actorName,
      transferredAt: nowIso,
      updatedAt: serverTimestamp(),
    });

    await logMusalaActivity({
      action: 'quote.transfer_to_musala',
      resourceType: 'quotes',
      resourceId: quote.id,
      details: `Devis ${quote.quoteCode || quote.id} transféré vers Musala (${orderCode})`,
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
    const q = query(colRef, orderBy('createdAt', 'desc'));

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
          colRef,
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
  const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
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
    const q = query(colRef, orderBy('createdAt', 'desc'));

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
          colRef,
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
    await setDoc(doc(db, 'direct_orders', orderId), {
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
    });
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
    await updateDoc(doc(db, 'direct_orders', orderId), {
      ...rest,
      updatedAt: serverTimestamp(),
    });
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
    // Duplicate guard from live Firestore document
    const currentSnap = await getDoc(doc(db, 'direct_orders', order.id));
    if (currentSnap.exists() && currentSnap.data()?.musalaOrderId) {
      throw new Error(
        `Cette commande a déjà été transférée vers Musala (${currentSnap.data()?.musalaOrderCode || currentSnap.data()?.musalaOrderId}).`
      );
    }

    const musalaId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const orderCode = generateOrderCode();
    const actorName = auth.currentUser?.displayName || auth.currentUser?.email || 'Administrateur';
    const nowIso = new Date().toISOString();

    await setDoc(doc(db, 'musala_orders', musalaId), {
      id: musalaId,
      orderCode,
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
      ownerUid: auth.currentUser?.uid || 'admin',
      ownerName: actorName,
      quoteReference: order.quoteRef || order.orderCode || order.id,
      estimatedAmount: order.estimatedPrice ?? 0,
      acceptedAmount: order.acceptedPrice ?? undefined,
      depositAmount: order.expectedDeposit ?? order.receivedDeposit ?? undefined,
      depositPaid: order.paymentStatus === 'paid' || (Number(order.receivedDeposit) > 0 && Number(order.receivedDeposit) >= Number(order.expectedDeposit || 0)),
      currency: order.currency || 'USD',
      status: 'new_request',
      sourceDirectOrderId: order.id,
      constatAppointments: [],
      exchangeHistory: [
        {
          date: nowIso.slice(0, 10),
          author: actorName,
          note: `Transférée depuis la commande commerciale ${order.orderCode || order.id} (${order.title}).`,
        },
      ],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'direct_orders', order.id), {
      musalaOrderId: musalaId,
      musalaOrderCode: orderCode,
      transferredBy: actorName,
      transferredAt: nowIso,
      history: [
        ...(order.history || []),
        {
          date: nowIso.slice(0, 10),
          author: actorName,
          note: `Transférée vers Musala (${orderCode}).`,
        },
      ],
      updatedAt: serverTimestamp(),
    });

    await logMusalaActivity({
      action: 'direct_order.transfer_to_musala',
      resourceType: 'direct_orders',
      resourceId: order.id,
      details: `Commande ${order.orderCode || order.id} transférée vers Musala (${orderCode})`,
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

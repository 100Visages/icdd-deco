import { useState, useEffect } from 'react';
import { 
  collection, 
  onSnapshot, 
  doc, 
  setDoc, 
  updateDoc,
  deleteDoc, 
  serverTimestamp,
  query,
  orderBy
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ShopProduct, StaffMember, ClientQuote, ClientMessage, DirectOrder } from '../types';
import { ICDD_SHOP_PRODUCTS } from '../data/shop';
import { INITIAL_STAFF_MEMBERS } from '../data/staff';

export function useShopProducts() {
  const [products, setProducts] = useState<ShopProduct[]>(ICDD_SHOP_PRODUCTS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'shop_products');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: ShopProduct[] = snapshot.docs.map(d => ({
            id: d.id,
            ...(d.data() as Omit<ShopProduct, 'id'>)
          }));
          setProducts(list);
        } else {
          // Fallback to initial catalogue if none created yet
          setProducts(ICDD_SHOP_PRODUCTS);
        }
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'shop_products');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const saveProduct = async (product: ShopProduct) => {
    const docId = product.id || 'p_' + Date.now();
    const docRef = doc(db, 'shop_products', docId);
    await setDoc(docRef, {
      ...product,
      id: docId,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    return docId;
  };

  const deleteProduct = async (productId: string) => {
    const docRef = doc(db, 'shop_products', productId);
    await deleteDoc(docRef);
  };

  return { products, loading, saveProduct, deleteProduct };
}

export function useStaffMembers() {
  const [staff, setStaff] = useState<StaffMember[]>(INITIAL_STAFF_MEMBERS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const colRef = collection(db, 'staff_members');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: StaffMember[] = snapshot.docs.map(d => ({
            id: d.id,
            ...(d.data() as Omit<StaffMember, 'id'>)
          }));
          list.sort((a, b) => (a.order || 99) - (b.order || 99));
          setStaff(list);
        } else {
          // Fallback to initial team
          setStaff(INITIAL_STAFF_MEMBERS);
        }
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'staff_members');
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const saveStaffMember = async (member: StaffMember) => {
    const docId = member.id || 'staff_' + Date.now();
    const docRef = doc(db, 'staff_members', docId);
    await setDoc(docRef, {
      ...member,
      id: docId,
      updatedAt: serverTimestamp(),
    }, { merge: true });
    return docId;
  };

  const deleteStaffMember = async (memberId: string) => {
    const docRef = doc(db, 'staff_members', memberId);
    await deleteDoc(docRef);
  };

  return { staff, loading, saveStaffMember, deleteStaffMember };
}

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
          ...(d.data() as Omit<ClientQuote, 'id'>)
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
              ...(d.data() as Omit<ClientQuote, 'id'>)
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

  const updateQuoteStatus = async (quoteId: string, status: 'pending' | 'in_review' | 'contacted') => {
    const docRef = doc(db, 'quotes', quoteId);
    await updateDoc(docRef, { status });
  };

  const deleteQuote = async (quoteId: string) => {
    const docRef = doc(db, 'quotes', quoteId);
    await deleteDoc(docRef);
  };

  return { quotes, loading, updateQuoteStatus, deleteQuote };
}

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
          ...(d.data() as Omit<ClientMessage, 'id'>)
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
              ...(d.data() as Omit<ClientMessage, 'id'>)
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

  const updateMessageStatus = async (messageId: string, status: 'unread' | 'read') => {
    const docRef = doc(db, 'messages', messageId);
    await updateDoc(docRef, { status });
  };

  const deleteMessage = async (messageId: string) => {
    const docRef = doc(db, 'messages', messageId);
    await deleteDoc(docRef);
  };

  return { messages, loading, updateMessageStatus, deleteMessage };
}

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

  const updateOrderStatus = async (
    orderId: string,
    status: 'pending' | 'in_review' | 'contacted' | 'completed'
  ) => {
    const docRef = doc(db, 'direct_orders', orderId);
    await updateDoc(docRef, { status });
  };

  const deleteOrder = async (orderId: string) => {
    const docRef = doc(db, 'direct_orders', orderId);
    await deleteDoc(docRef);
  };

  return { orders, loading, updateOrderStatus, deleteOrder };
}


export type NavTab = 'accueil' | 'realisations' | 'services' | 'shop' | 'contact' | 'connexion' | 'profil' | 'admin' | 'musala' | 'musala_client';

export type RealisationCategory = 'Tous' | 'Appartements' | 'Chambres' | 'Bureaux' | 'Cuisines' | 'Portes' | 'Décoration' | 'Staff' | 'Meubles';

export type ShopCategory = 'Tous' | 'Peintures' | 'Portes' | 'Cuisines' | 'Matériaux' | 'Meubles' | 'Tables';

export type DecorOffer = 
  | 'Décoration simple' 
  | 'Décoration classique' 
  | 'Décoration luxueuse' 
  | 'Décoration Gold' 
  | 'Décoration Top Modèle';

export interface Project {
  id: string;
  title: string;
  subtitle: string;
  location: string;
  area: number; // m² mural ou espace
  year: number;
  mainCategory: 'Appartements' | 'Chambres' | 'Bureaux' | 'Cuisines' | 'Portes' | 'Décoration' | 'Staff' | 'Meubles';
  category: DecorOffer;
  style: 'Moderne & Épuré' | 'Classique Élégant' | 'Luxe Contemporain' | 'Gold Prestige' | 'Haute Couture';
  budgetRange: '250 $ - 350 $' | '350 $ - 500 $' | '500 $ - 700 $' | '≥ 700 $';
  startingPrice: number; // in $
  priceEstimateLabel?: string; // ex: "Dès 750 $" ou "600 $ - 950 $"
  description: string;
  fullDescription: string;
  coverImage: string;
  galleryImages: string[];
  services: string[]; // e.g. ['Décoration', 'Staff', 'Peinture', 'Éclairage', 'Mobilier']
  specs: {
    duration: string;
    wallSurface: string;
    finishType: string;
    materials: string[];
    lighting: string;
  };
  features: string[];
  featured?: boolean;
  published?: boolean;
  archived?: boolean;
  displayOrder?: number;
  beforeAfter?: { beforeUrl: string; afterUrl: string; label?: string }[];
  updatedAt?: unknown;
}

export interface ServiceItem {
  id: string;
  title: string;
  shortDesc: string;
  fullDesc: string;
  iconName: string;
  tag: string;
  image: string;
  points: string[];
  published?: boolean;
  archived?: boolean;
  displayOrder?: number;
  updatedAt?: unknown;
}

export interface ShopProduct {
  id: string;
  name: string;
  category: 'Peintures' | 'Portes' | 'Cuisines' | 'Matériaux' | 'Meubles' | 'Tables';
  shortDesc: string;
  description: string;
  priceDisplay: string;
  priceValue?: number;
  availability: 'Disponible' | 'En stock à Kinshasa' | 'Sur commande / Sur mesure';
  image: string;
  badge?: string;
  specs?: string[];
  whatsappMessage: string;
  published?: boolean;
  archived?: boolean;
  displayOrder?: number;
  updatedAt?: unknown;
}

export interface StaffMember {
  id: string;
  name: string;
  role: string;
  department: string;
  badge: string;
  badgeColor?: 'sky' | 'emerald' | 'amber' | 'slate' | 'rose';
  description: string;
  photoUrl: string;
  phone?: string;
  whatsappMessage?: string;
  email?: string;
  order?: number;
  /** Optional controlled reference to a musala_workers doc ID (never exposes private HR data). */
  musalaWorkerId?: string;
  musalaProfessionalId?: string;
  published?: boolean;
  archived?: boolean;
  updatedAt?: unknown;
}

export interface CatalogMeta {
  shopSeeded?: boolean;
  staffSeeded?: boolean;
  servicesSeeded?: boolean;
  projectsSeeded?: boolean;
  updatedAt?: unknown;
}

export type HomepageDomainKey =
  | 'Décoration'
  | 'Cuisines'
  | 'Staff'
  | 'Portes'
  | 'Chambres'
  | 'Bureaux'
  | 'Appartements'
  | 'Meubles';

export interface HomepageHeroSlide {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  location: string;
  image: string;
  projectId?: string;
}

export type SiteSlidePlacement =
  | 'accueil_hero'
  | 'accueil_middle'
  | 'accueil_bottom'
  | 'realisations'
  | 'services'
  | 'shop'
  | 'contact'
  | 'all_pages';

export interface SiteSlide {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  location: string;
  image: string;
  placement: SiteSlidePlacement;
  ctaLabel?: string;
  ctaTarget?: NavTab;
  projectId?: string;
  displayOrder: number;
  published: boolean;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface HomepageUniverseOverride {
  title?: string;
  kicker?: string;
  shortDesc?: string;
  craftDetails?: string;
  startingLabel?: string;
  image?: string;
}

export interface HomepageConfig {
  accueilBackgroundImage?: string;
  mobileHeroMainImage?: string;
  heroSlides?: HomepageHeroSlide[];
  universeOverrides?: Partial<Record<HomepageDomainKey, HomepageUniverseOverride>>;
  savoirFaireImages?: {
    salon?: string;
    cuisine?: string;
    staff?: string;
    portes?: string;
  };
  shopPreviewImages?: {
    peintures?: string;
    portes?: string;
    cuisines?: string;
    staff?: string;
  };
  featuredProjectId?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface QuoteFormData {
  selectedOffer: DecorOffer;
  wallArea: number; // m² espace mural
  roomType: 'Salon' | 'Chambre' | 'Bureau' | 'Appartement complet' | 'Espace Commercial';
  preferredFinish: string;
  materialsIncluded: string[];
  estimatedBudgetMin: number; // in $
  estimatedBudgetMax: number; // in $
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  clientMessage: string;
  preferredDate?: string;
}

export interface QuoteLineItem {
  id: string;
  label: string;
  description?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
}

export type QuoteStatus =
  | 'draft'
  | 'pending'
  | 'in_review'
  | 'sent'
  | 'awaiting_client'
  | 'accepted'
  | 'refused'
  | 'expired'
  | 'contacted'
  | 'cancelled'
  | 'archived';

export interface ClientQuote {
  id: string;
  quoteCode?: string;
  userId?: string;
  clientName: string;
  clientEmail?: string;
  clientPhone: string;
  clientAddress?: string;
  siteLocation?: string;
  clientMessage?: string;
  selectedOffer: string;
  wallArea: number;
  roomType: string;
  materialsIncluded?: string[];
  estimatedBudgetMin?: number;
  estimatedBudgetMax?: number;
  lineItems?: QuoteLineItem[];
  subtotal?: number;
  discount?: number;
  extraFees?: number;
  totalAmount?: number;
  validUntil?: string;
  internalNotes?: string;
  currency?: string;
  laborIncluded?: boolean;
  preferredDate?: string;
  status: QuoteStatus;
  archived?: boolean;
  musalaOrderId?: string;
  musalaOrderCode?: string;
  projectId?: string;
  projectCode?: string;
  depositRequiredPercent?: number;
  transferredBy?: string;
  transferredAt?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface ClientMessage {
  id: string;
  userId?: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: 'unread' | 'read' | 'archived';
  createdAt?: any;
}

export type DirectOrderStatus =
  | 'pending'
  | 'in_review'
  | 'contacted'
  | 'confirmed'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'archived';

export type OrderPaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';

export interface DirectOrder {
  id: string;
  orderCode?: string;
  userId?: string;
  itemId: string;
  title: string;
  category: string;
  serviceType?: string;
  imageUrl: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  address?: string;
  commune: string;
  preferredContact?: 'whatsapp' | 'phone' | 'email' | 'other';
  description?: string;
  notes?: string;
  urgency?: 'normal' | 'high' | 'urgent';
  estimatedPrice?: number;
  acceptedPrice?: number;
  expectedDeposit?: number;
  receivedDeposit?: number;
  currency?: string;
  paymentStatus?: OrderPaymentStatus;
  quoteRef?: string;
  internalNotes?: string;
  nextAction?: string;
  assigneeName?: string;
  attachments?: string[];
  status: DirectOrderStatus;
  archived?: boolean;
  cancelled?: boolean;
  cancelReason?: string;
  musalaOrderId?: string;
  musalaOrderCode?: string;
  transferredBy?: string;
  transferredAt?: string;
  history?: { date: string; author: string; note: string }[];
  createdAt?: any;
  updatedAt?: any;
}

export interface FilterState {
  category: string;
  style: string;
  budget: string;
  searchQuery: string;
}

export type UserRole = 'admin' | 'dg' | 'project_manager' | 'customer_manager' | 'team_lead' | 'worker' | 'client';

export type UserProfileStatus = 'active' | 'inactive' | 'suspended';

export type SessionStatus =
  | 'loading'
  | 'unauthenticated'
  | 'active'
  | 'inactive'
  | 'suspended'
  | 'missing_profile'
  | 'error';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  photoUrl?: string;
  photoStoragePath?: string;
  bio?: string;
  preferredContact?: 'whatsapp' | 'phone' | 'email';
  emailNotifications?: boolean;
  role: UserRole;
  status: UserProfileStatus;
  workerId: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

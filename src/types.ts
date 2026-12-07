export type NavTab = 'accueil' | 'realisations' | 'services' | 'shop' | 'contact' | 'connexion' | 'admin' | 'musala' | 'musala_client';

export type RealisationCategory = 'Tous' | 'Appartements' | 'Chambres' | 'Bureaux' | 'Cuisines' | 'Portes' | 'Décoration' | 'Staff';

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
  mainCategory: 'Appartements' | 'Chambres' | 'Bureaux' | 'Cuisines' | 'Portes' | 'Décoration' | 'Staff';
  category: DecorOffer;
  style: 'Moderne & Épuré' | 'Classique Élégant' | 'Luxe Contemporain' | 'Gold Prestige' | 'Haute Couture';
  budgetRange: '250 $ - 350 $' | '350 $ - 500 $' | '500 $ - 700 $' | '≥ 700 $';
  startingPrice: number; // in $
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

export interface ClientQuote {
  id: string;
  userId?: string;
  clientName: string;
  clientEmail?: string;
  clientPhone: string;
  clientMessage?: string;
  selectedOffer: string;
  wallArea: number;
  roomType: string;
  materialsIncluded?: string[];
  estimatedBudgetMin?: number;
  estimatedBudgetMax?: number;
  currency?: string;
  laborIncluded?: boolean;
  status: 'pending' | 'in_review' | 'contacted';
  createdAt?: any;
}

export interface ClientMessage {
  id: string;
  userId?: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: 'unread' | 'read';
  createdAt?: any;
}

export interface DirectOrder {
  id: string;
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
  status: 'pending' | 'in_review' | 'contacted' | 'completed';
  createdAt?: any;
}

export interface FilterState {
  category: string;
  style: string;
  budget: string;
  searchQuery: string;
}

export type UserRole = 'admin' | 'project_manager' | 'customer_manager' | 'team_lead' | 'worker' | 'client';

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
  role: UserRole;
  status: UserProfileStatus;
  workerId: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

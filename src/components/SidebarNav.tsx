import React from 'react';
import { Home, ShoppingBag, Briefcase } from 'lucide-react';
import { NavTab } from '../types';

interface SidebarNavProps {
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  isActivelyScrolling?: boolean;
  isHidden?: boolean;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeTab,
  setActiveTab,
  isActivelyScrolling = false,
  isHidden = false,
}) => {
  const shouldShowMobileNav = !isHidden && !isActivelyScrolling;

  const navItems = [
    { id: 'accueil' as NavTab, label: 'Accueil', icon: Home },
    { id: 'shop' as NavTab, label: 'Shop', icon: ShoppingBag },
    { id: 'musala' as NavTab, label: 'Musala', icon: Briefcase },
  ];

  return (
    <nav
      id="mobile-bottom-navigation"
      className={`md:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 transition-all duration-300 ease-out transform ${
        shouldShowMobileNav
          ? 'translate-y-0 opacity-100 pointer-events-auto scale-100 shadow-2xl'
          : 'translate-y-20 opacity-0 pointer-events-none scale-95'
      }`}
      aria-label="Navigation mobile"
    >
      <div className="flex items-center justify-center gap-2 p-1.5 bg-slate-950/85 backdrop-blur-2xl rounded-full border border-white/20 shadow-[0_10px_35px_rgba(0,0,0,0.8)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              id={`mobile-nav-btn-${item.id}`}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-label={item.label}
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-all duration-300 cursor-pointer ${
                isActive
                  ? 'bg-[#005EA6] text-white shadow-[0_4px_16px_rgba(0,94,166,0.5)] border border-sky-400/50 scale-105'
                  : 'text-slate-300 hover:text-white hover:bg-white/10 active:scale-95'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-slate-300'}`} />
            </button>
          );
        })}
      </div>
    </nav>
  );
};

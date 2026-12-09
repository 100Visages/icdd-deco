import React, { useState } from 'react';
import { 
  Lock, 
  Mail, 
  User as UserIcon, 
  Eye, 
  EyeOff, 
  ArrowRight, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  Loader2, 
  LogOut, 
  Bookmark, 
  PhoneCall, 
  ArrowLeft,
  KeyRound
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getFirebaseAuthErrorMessage } from '../lib/firebase';
import { ICDD_PROJECTS } from '../data/projects';
import { Project, NavTab } from '../types';
import { MusalaInternalSpace } from '../utils/profileAccess';
import { UniversalProfileView } from './profile/UniversalProfileView';

interface LoginViewProps {
  onOpenQuoteModal?: () => void;
  onNavigate?: (tab: NavTab) => void;
  onOpenMusalaSpace?: (space: MusalaInternalSpace) => void;
  onSelectProject?: (project: Project) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onOpenQuoteModal,
  onNavigate,
  onOpenMusalaSpace,
  onSelectProject,
}) => {
  const { 
    user, 
    loading: authLoading, 
    favorites, 
    signInWithEmail, 
    signUpWithEmail, 
    resetPassword, 
    signInWithGoogle,
    legacySessionNotice,
    clearLegacySessionNotice,
    signOut 
  } = useAuth();

  // Mode: 'login' | 'register' | 'forgot'
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');

  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Status states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const resetFormFeedback = () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    clearLegacySessionNotice();
  };

  const handleModeChange = (newMode: 'login' | 'register' | 'forgot') => {
    resetFormFeedback();
    setMode(newMode);
  };

  // Submit Email Login
  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFormFeedback();

    if (!email.trim()) {
      setErrorMessage('Veuillez renseigner votre adresse email.');
      return;
    }
    if (!password) {
      setErrorMessage('Veuillez renseigner votre mot de passe.');
      return;
    }

    setIsSubmitting(true);
    try {
      await signInWithEmail(email, password);
      setSuccessMessage('Connexion réussie ! Bienvenue sur votre espace ICDD.');
    } catch (err) {
      console.error('Email login failed:', err);
      setErrorMessage(getFirebaseAuthErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Registration
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFormFeedback();

    if (!displayName.trim()) {
      setErrorMessage('Veuillez renseigner votre nom complet.');
      return;
    }
    if (!email.trim()) {
      setErrorMessage('Veuillez renseigner votre adresse email.');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMessage('Le mot de passe doit comporter au moins 6 caractères.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setIsSubmitting(true);
    try {
      await signUpWithEmail(email, password, displayName);
      setSuccessMessage('Votre compte ICDD a été créé avec succès !');
    } catch (err) {
      console.error('Registration failed:', err);
      setErrorMessage(getFirebaseAuthErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Forgot Password
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    resetFormFeedback();

    if (!email.trim()) {
      setErrorMessage('Veuillez renseigner votre adresse email.');
      return;
    }

    setIsSubmitting(true);
    try {
      await resetPassword(email);
      setSuccessMessage(
        `Un lien de réinitialisation a été envoyé à ${email.trim()}. Vérifiez votre boîte de réception (et vos spams).`
      );
    } catch (err) {
      console.error('Password reset failed:', err);
      setErrorMessage(getFirebaseAuthErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Google Sign-In helper
  const handleGoogleAuth = async () => {
    resetFormFeedback();
    setIsGoogleLoading(true);
    try {
      await signInWithGoogle();
      setSuccessMessage('Connexion Google réussie !');
    } catch (err) {
      console.error('Google auth failed:', err);
      setErrorMessage(getFirebaseAuthErrorMessage(err));
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      resetFormFeedback();
      setMode('login');
    } catch (err) {
      console.error('Sign out error:', err);
    }
  };

  const favoriteProjects = ICDD_PROJECTS.filter((p) => favorites.includes(p.id));

  return (
    <div 
      id="connexion-view-container"
      className="w-full h-full min-h-0 overflow-y-auto pt-20 sm:pt-24 md:pt-28 px-3.5 sm:px-6 md:px-8 lg:px-10 pb-6 custom-scrollbar bg-transparent"
    >
      <div className="w-full max-w-3xl mx-auto pb-28 sm:pb-20 text-white space-y-8 animate-in fade-in duration-200">

        {/* En-tête épuré intégré au flux */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-5">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
            {user 
              ? 'Votre Espace Personnel' 
              : mode === 'register' 
              ? 'Créer un Compte ICDD' 
              : mode === 'forgot'
              ? 'Mot de Passe Oublié'
              : 'Connexion Client'
            }
          </h1>

          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('accueil')}
              className="py-1.5 px-2.5 text-slate-300 hover:text-white text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Retour</span>
            </button>
          )}
        </div>

        {/* ========================================================= */}
        {/* STATE A: UTILISATEUR CONNECTÉ -> Profil Universel ICDD     */}
        {/* ========================================================= */}
        {user ? (
          <UniversalProfileView
            embedded
            onNavigate={(tab) => onNavigate?.(tab)}
            onOpenMusalaSpace={(space) => {
              if (onOpenMusalaSpace) onOpenMusalaSpace(space);
              else onNavigate?.('musala');
            }}
            onOpenQuoteModal={onOpenQuoteModal}
            onSelectProject={onSelectProject}
          />
        ) : (
          /* ========================================================= */
          /* STATE B: UTILISATEUR DÉCONNECTÉ (Formulaire Email / Pass)  */
          /* ========================================================= */
          <div className="max-w-md space-y-5">
            
            {/* Mode Switch Tabs: Se connecter vs Créer un compte */}
            {mode !== 'forgot' && (
              <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-950/60 backdrop-blur-md border border-white/10">
                <button
                  type="button"
                  onClick={() => handleModeChange('login')}
                  className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer text-center ${
                    mode === 'login'
                      ? 'bg-[#005EA6] text-white shadow-md'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Se connecter
                </button>
                <button
                  type="button"
                  onClick={() => handleModeChange('register')}
                  className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer text-center ${
                    mode === 'register'
                      ? 'bg-[#005EA6] text-white shadow-md'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Créer un compte
                </button>
              </div>
            )}

            {/* Feedback Banners */}
            {(errorMessage || legacySessionNotice) && (
              <div className="p-3.5 rounded-2xl bg-rose-950/75 backdrop-blur-md border border-rose-500/50 text-rose-200 text-xs flex items-center gap-2.5 animate-in fade-in duration-150">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="leading-snug">{errorMessage || legacySessionNotice}</span>
              </div>
            )}

            {successMessage && (
              <div className="p-3.5 rounded-2xl bg-emerald-950/75 backdrop-blur-md border border-emerald-500/50 text-emerald-200 text-xs flex items-center gap-2.5 animate-in fade-in duration-150">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="leading-snug">{successMessage}</span>
              </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* SUB-FORM 1: LOGIN AVEC EMAIL ET MOT DE PASSE                  */}
            {/* ------------------------------------------------------------- */}
            {mode === 'login' && (
              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-200 block mb-1.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-sky-400" />
                    <span>Adresse Email</span>
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="votre.email@domaine.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950/65 backdrop-blur-md text-white placeholder-slate-400 text-xs font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400 transition-all"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-sky-400" />
                      <span>Mot de passe</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleModeChange('forgot')}
                      className="text-[11px] text-sky-300 hover:text-white font-medium transition-colors cursor-pointer"
                    >
                      Mot de passe oublié ?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="••••••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-4 py-3 pr-11 rounded-2xl bg-slate-950/65 backdrop-blur-md text-white placeholder-slate-400 text-xs font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded-md accent-[#005EA6] cursor-pointer"
                    />
                    <span>Se souvenir de moi</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || authLoading}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#005EA6] via-[#0072c4] to-[#0089e0] hover:from-[#005291] text-white font-extrabold text-xs uppercase tracking-wider shadow-lg shadow-[#005EA6]/30 border border-sky-400/40 transition-all active:scale-98 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Connexion en cours...</span>
                    </>
                  ) : (
                    <>
                      <span>Se connecter</span>
                      <ArrowRight className="w-4 h-4 text-sky-200" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* ------------------------------------------------------------- */}
            {/* SUB-FORM 2: INSCRIPTION NOUVEAU COMPTE                        */}
            {/* ------------------------------------------------------------- */}
            {mode === 'register' && (
              <form onSubmit={handleRegister} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-slate-200 block mb-1.5 flex items-center gap-1.5">
                    <UserIcon className="w-3.5 h-3.5 text-sky-400" />
                    <span>Nom et prénom</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="M. / Mme Prénom et Nom"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950/65 backdrop-blur-md text-white placeholder-slate-400 text-xs font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400 transition-all"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-200 block mb-1.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-sky-400" />
                    <span>Adresse Email</span>
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="votre.email@domaine.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950/65 backdrop-blur-md text-white placeholder-slate-400 text-xs font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400 transition-all"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-200 block mb-1.5 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-sky-400" />
                    <span>Créer un mot de passe (min. 6 caractères)</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      placeholder="Au moins 6 caractères"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-4 py-3 pr-11 rounded-2xl bg-slate-950/65 backdrop-blur-md text-white placeholder-slate-400 text-xs font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white transition-colors cursor-pointer"
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-200 block mb-1.5 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-sky-400" />
                    <span>Confirmer le mot de passe</span>
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Répétez le mot de passe"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950/65 backdrop-blur-md text-white placeholder-slate-400 text-xs font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400 transition-all"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || authLoading}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#005EA6] via-[#0072c4] to-[#0089e0] hover:from-[#005291] text-white font-extrabold text-xs uppercase tracking-wider shadow-lg shadow-[#005EA6]/30 border border-sky-400/40 transition-all active:scale-98 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Création de votre compte...</span>
                    </>
                  ) : (
                    <>
                      <span>Créer mon compte</span>
                      <ArrowRight className="w-4 h-4 text-sky-200" />
                    </>
                  )}
                </button>
              </form>
            )}

            {/* ------------------------------------------------------------- */}
            {/* SUB-FORM 3: RÉINITIALISATION MOT DE PASSE OUBLIÉ              */}
            {/* ------------------------------------------------------------- */}
            {mode === 'forgot' && (
              <form onSubmit={handleForgotPassword} className="space-y-4">
                <p className="text-xs text-slate-200 leading-relaxed">
                  Entrez l'adresse email liée à votre compte. Nous vous enverrons immédiatement un lien sécurisé pour redéfinir votre mot de passe.
                </p>

                <div>
                  <label className="text-xs font-bold text-slate-200 block mb-1.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-sky-400" />
                    <span>Votre Adresse Email</span>
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="votre.email@domaine.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-4 py-3 rounded-2xl bg-slate-950/65 backdrop-blur-md text-white placeholder-slate-400 text-xs font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-sky-400/40 focus:border-sky-400 transition-all"
                  />
                </div>

                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleModeChange('login')}
                    className="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-slate-200 hover:text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    Retour
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-3 px-4 rounded-2xl bg-[#005EA6] hover:bg-[#004f8c] text-white font-extrabold text-xs uppercase tracking-wider shadow-md transition-all active:scale-98 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                    ) : (
                      <>
                        <span>Envoyer le lien</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {/* Separator OR */}
            {mode !== 'forgot' && (
              <div className="relative my-4 flex items-center gap-3">
                <div className="flex-1 border-t border-white/15" />
                <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  ou
                </span>
                <div className="flex-1 border-t border-white/15" />
              </div>
            )}

            {/* Google Authentication Option */}
            {mode !== 'forgot' && (
              <div>
                <button
                  type="button"
                  onClick={handleGoogleAuth}
                  disabled={isGoogleLoading || authLoading}
                  className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-100 active:scale-98 text-slate-900 font-extrabold text-xs shadow-lg flex items-center justify-center gap-3 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isGoogleLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-slate-900" />
                      <span>Connexion Google...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                      <span>
                        {mode === 'register' ? "S'inscrire avec Google" : 'Continuer avec Google'}
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Security Guarantee Footer */}
            <div className="pt-2 text-[11px] text-slate-400 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-400 flex-shrink-0" />
                <span>Vos données sont protégées et cryptées selon les normes ICDD.</span>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="text-slate-400 hover:text-white transition-colors p-1 cursor-pointer"
                  title="Accès Administrateur"
                >
                  <Lock className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

          </div>
        )}

      </div>
    </div>
  );
};

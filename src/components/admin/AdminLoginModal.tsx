import React, { useState } from 'react';
import {
  Lock,
  Mail,
  Key,
  ShieldCheck,
  AlertCircle,
  X,
  Sparkles,
  UserPlus,
  Building,
  Phone,
  MapPin,
  Briefcase,
  User,
  ArrowRight,
  ArrowLeft,
  Check,
  Crown,
  Users,
  ChevronDown,
  ChevronUp,
  Send,
  CheckCircle2,
  Wrench,
} from 'lucide-react';
import { useAdminStore } from '../../store/adminStore';
import { useSupabaseAuthStore } from '../../store/supabaseAuthStore';
import { useUltraTeamStore } from '../../store/ultraTeamStore';
import { isSupabaseConfigured } from '../../lib/supabase';
import {
  SUBSCRIPTION_PLANS,
  ULTRA_TEAM_ROLES,
  SubscriptionPlanId,
  BuildContactRequest,
  getSubscriptionPlan,
} from '../../types/subscriptionPlans';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  initialMode?: 'login' | 'register_free' | 'provider';
  promptTitle?: string;
}

export function AdminLoginModal({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'login',
  promptTitle,
}: AdminLoginModalProps) {
  const [mode, setMode] = useState<'login' | 'register_free' | 'provider'>(initialMode);
  const [registerStep, setRegisterStep] = useState<'select_plan' | 'form' | 'build_contact'>('select_plan');
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlanId>('pro');
  const [showUltraRoles, setShowUltraRoles] = useState(false);

  // Build Contact Request fields
  const [buildFullName, setBuildFullName] = useState('');
  const [buildEmail, setBuildEmail] = useState('');
  const [buildPhone, setBuildPhone] = useState('');
  const [buildCompany, setBuildCompany] = useState('');
  const [buildMessage, setBuildMessage] = useState('');
  const [buildSubmitted, setBuildSubmitted] = useState(false);
  
  // Login fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Free User Registration Fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [commune, setCommune] = useState('');
  const [country, setCountry] = useState('Chile');
  const [rubro, setRubro] = useState<'Diseñador' | 'Arquitecto' | 'Mueblista' | 'Inmobiliaria / Constructora'>('Diseñador');

  // Provider signup field
  const [tenantName, setTenantName] = useState('');

  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const localLogin = useAdminStore((state) => state.login);
  const registerFreeUser = useAdminStore((state) => state.registerFreeUser);
  const supabaseLogin = useSupabaseAuthStore((state) => state.loginWithPassword);
  const supabaseSignUp = useSupabaseAuthStore((state) => state.signUpWithTenant);
  const isCloudConfigured = isSupabaseConfigured();

  if (!isOpen) return null;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);

    const cleanId = loginIdentifier.trim();
    const cleanPass = loginPassword.trim();

    if (!cleanId) {
      setErrorMsg('Por favor ingresa tu nombre o correo electrónico.');
      setIsLoading(false);
      return;
    }

    // Probar primero login en nube si es correo y hay Supabase
    if (isCloudConfigured && cleanId.includes('@')) {
      try {
        const cloudRes = await supabaseLogin(cleanId, cleanPass);
        if (cloudRes.success) {
          setIsLoading(false);
          onSuccess();
          return;
        }
      } catch (e) {
        console.warn('Supabase login fallback:', e);
      }
    }

    // Login en store local (Superadmin, Free User o Proveedor)
    const res = localLogin(cleanId, cleanPass);
    setIsLoading(false);
    if (res.success) {
      onSuccess();
    } else {
      setErrorMsg(res.error || 'Credenciales inválidas. Verifica tu correo/nombre y contraseña.');
    }
  };

  const handleRegisterFreeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsLoading(true);

    if (!firstName.trim() || !lastName.trim() || !regEmail.trim()) {
      setErrorMsg('Por favor completa tu nombre, apellido y correo.');
      setIsLoading(false);
      return;
    }

    if (!phone.trim() || !address.trim() || !city.trim() || !commune.trim()) {
      setErrorMsg('Por favor completa teléfono, dirección, ciudad y comuna para activar tu cuenta.');
      setIsLoading(false);
      return;
    }

    // Registrar en adminStore con el plan seleccionado y persistir
    const res = registerFreeUser({
      firstName,
      lastName,
      email: regEmail,
      phone,
      address,
      city,
      commune,
      country,
      rubro,
      password: regPassword || '123456',
      plan: selectedPlan,
      ultraTeamRole: selectedPlan === 'ultra' ? 'superadmin_dueno' : undefined,
    });

    setIsLoading(false);
    if (res.success) {
      if (selectedPlan === 'ultra') {
        const cleanOwnerEmail = regEmail.trim().toLowerCase();
        useUltraTeamStore
          .getState()
          .ensureOwnerInitialized(
            cleanOwnerEmail,
            `${firstName.trim()} ${lastName.trim()}`.trim(),
            cleanOwnerEmail
          );
      }
      onSuccess();
    } else {
      setErrorMsg(res.error || 'No se pudo completar el registro. Intente nuevamente.');
    }
  };

  const handleBuildContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!buildFullName.trim() || !buildEmail.trim() || !buildPhone.trim()) {
      setErrorMsg('Por favor completa tu nombre, correo y teléfono para contactarte.');
      return;
    }

    const request: BuildContactRequest = {
      id: `build-req-${Date.now()}`,
      fullName: buildFullName.trim(),
      email: buildEmail.trim().toLowerCase(),
      phone: buildPhone.trim(),
      companyOrIndustry: buildCompany.trim() || 'No especificada',
      message: buildMessage.trim() || 'Solicitud de información para Plan Build a medida.',
      createdAt: new Date().toISOString(),
    };

    try {
      const raw = localStorage.getItem('arquify_build_contact_requests');
      const existing: BuildContactRequest[] = raw ? JSON.parse(raw) : [];
      localStorage.setItem('arquify_build_contact_requests', JSON.stringify([request, ...existing].slice(0, 200)));
    } catch (err) {
      console.warn('Error guardando solicitud de contacto Build:', err);
    }

    setBuildSubmitted(true);
  };

  const handleFillDemoAdmin = () => {
    setLoginIdentifier('marcelo@robfu.cl');
    setLoginPassword('Robfu2026@');
    setErrorMsg('');
  };

  const handleFillDemoFreeUser = () => {
    setFirstName('Camila');
    setLastName('Valenzuela');
    setRegEmail('camila.diseno@estudio.cl');
    setRegPassword('123456');
    setPhone('+56 9 8765 4321');
    setAddress('Av. Providencia 1240, Of. 602');
    setCity('Santiago');
    setCommune('Providencia');
    setCountry('Chile');
    setRubro('Diseñador');
    setErrorMsg('');
  };

  const activePlanDef = getSubscriptionPlan(selectedPlan);
  const isWidePlanGrid = mode === 'register_free' && registerStep === 'select_plan';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
      <div
        className={`relative w-full ${
          isWidePlanGrid ? 'max-w-5xl' : 'max-w-lg'
        } bg-zinc-950 border border-orange-500/30 rounded-2xl shadow-2xl shadow-orange-500/10 overflow-hidden text-slate-200 my-auto transition-all duration-200`}
      >
        {/* Glow Header */}
        <div className="absolute top-0 right-0 w-48 h-48 bg-orange-500/15 rounded-full blur-3xl -mr-12 -mt-12 pointer-events-none" />

        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-zinc-800/80 flex items-center justify-between relative z-10">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-orange-500/10 border border-orange-500/30 rounded-xl text-orange-400">
              <Lock size={20} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-white flex flex-wrap items-center gap-2">
                {mode === 'login'
                  ? 'Acceso al Configurador'
                  : mode === 'register_free'
                  ? registerStep === 'select_plan'
                    ? 'Elige tu Plan de Acceso'
                    : registerStep === 'build_contact'
                    ? 'Contacto Plan Build (A Medida)'
                    : `Crear Cuenta · Plan ${activePlanDef.name}`
                  : 'Portal Proveedores & Admin'}
                <span className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest bg-orange-500/20 text-orange-400 border border-orange-500/30 rounded">
                  {mode === 'register_free'
                    ? registerStep === 'select_plan'
                      ? '4 Planes'
                      : registerStep === 'build_contact'
                      ? 'Build · Contactar'
                      : activePlanDef.priceLabel
                    : 'Arquify'}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                {promptTitle ||
                  (mode === 'register_free'
                    ? registerStep === 'select_plan'
                      ? 'Compara los 4 planes del configurador y selecciona el que mejor se adapta a tu operación'
                      : registerStep === 'build_contact'
                      ? 'Cuéntanos sobre tu industria, muebles especiales y flujo de usuarios para cotizar tu desarrollo'
                      : 'Completa tus datos para activar tu cuenta de inmediato'
                    : 'Ingresa para diseñar, guardar tus proyectos y descargar cotizaciones')}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Selector de Pestañas: Login vs Registro */}
        <div className="flex border-b border-zinc-800 bg-zinc-900/50">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg('');
            }}
            className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border-b-2 transition-all cursor-pointer ${
              mode === 'login'
                ? 'border-orange-500 text-orange-400 bg-orange-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <User size={14} />
            <span>Iniciar Sesión</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register_free');
              setRegisterStep('select_plan');
              setBuildSubmitted(false);
              setErrorMsg('');
            }}
            className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 border-b-2 transition-all cursor-pointer ${
              mode === 'register_free'
                ? 'border-orange-500 text-orange-400 bg-orange-500/5'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserPlus size={14} />
            <span>Crear Cuenta</span>
          </button>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="mx-6 mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-start gap-2.5 text-xs text-red-300">
            <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Formulario 1: Iniciar Sesión (Rápido con Nombre o Mail) */}
        {mode === 'login' && (
          <form onSubmit={handleLoginSubmit} className="p-5 sm:p-6 space-y-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                Nombre de Usuario o Correo Electrónico
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Mail size={16} />
                </div>
                <input
                  type="text"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="tu nombre o tu@correo.cl"
                  className="w-full pl-10 pr-4 py-2.5 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all font-mono"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Contraseña
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-[10px] text-orange-400 hover:text-orange-300 font-semibold cursor-pointer"
                >
                  {showPassword ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Key size={16} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full pl-10 pr-10 py-2.5 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-orange-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <span>Ingresando...</span>
              ) : (
                <>
                  <ArrowRight size={16} />
                  <span>Ingresar al Configurador</span>
                </>
              )}
            </button>

            {/* Accesos rápidos Demo */}
            <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <button
                type="button"
                onClick={handleFillDemoAdmin}
                className="text-slate-400 hover:text-orange-400 flex items-center gap-1 cursor-pointer"
              >
                <ShieldCheck size={12} className="text-orange-400" />
                <span>Superadmin</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register_free');
                  setRegisterStep('select_plan');
                  setBuildSubmitted(false);
                  setErrorMsg('');
                }}
                className="text-orange-400 hover:text-orange-300 font-semibold cursor-pointer"
              >
                ¿No tienes cuenta? Ver planes y registrarme
              </button>
            </div>
          </form>
        )}

        {/* Paso 1 del Registro: Tarjetas comparativas de los 4 planes */}
        {mode === 'register_free' && registerStep === 'select_plan' && (
          <div className="p-5 sm:p-6 space-y-5 max-h-[78vh] overflow-y-auto">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 items-stretch">
              {SUBSCRIPTION_PLANS.map((plan) => {
                const isPro = plan.id === 'pro';
                const isUltra = plan.id === 'ultra';
                const isBuild = plan.id === 'build';

                return (
                  <div
                    key={plan.id}
                    className={`relative flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                      isPro
                        ? 'bg-gradient-to-b from-orange-500/15 via-zinc-900 to-zinc-950 border-orange-500/60 shadow-lg shadow-orange-500/10'
                        : isUltra
                        ? 'bg-gradient-to-b from-violet-500/15 via-zinc-900 to-zinc-950 border-violet-500/50'
                        : isBuild
                        ? 'bg-gradient-to-b from-sky-500/12 via-zinc-900 to-zinc-950 border-sky-500/40'
                        : 'bg-zinc-900/70 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-extrabold text-white tracking-tight flex items-center gap-1.5">
                            {isPro && <Sparkles size={15} className="text-orange-400" />}
                            {isUltra && <Crown size={15} className="text-violet-400" />}
                            {isBuild && <Wrench size={15} className="text-sky-400" />}
                            <span>{plan.name}</span>
                          </h3>
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">{plan.tagline}</p>
                        </div>
                        {plan.badge && (
                          <span
                            className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                              isPro
                                ? 'bg-orange-500/20 border-orange-500/40 text-orange-300'
                                : isUltra
                                ? 'bg-violet-500/20 border-violet-500/40 text-violet-300'
                                : isBuild
                                ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                                : 'bg-zinc-800 border-zinc-700 text-zinc-300'
                            }`}
                          >
                            {plan.badge}
                          </span>
                        )}
                      </div>

                      <div className="pt-2 pb-3 border-b border-zinc-800/80 flex items-baseline gap-1.5">
                        <span className="text-2xl font-black text-white font-mono">{plan.priceLabel}</span>
                        <span className="text-[11px] text-zinc-400">{plan.billingCycleLabel}</span>
                      </div>

                      <ul className="space-y-2 text-[11px]">
                        {plan.features.map((feat, idx) => (
                          <li key={idx} className="flex items-start gap-2 leading-snug">
                            {feat.included ? (
                              <span
                                className={`mt-0.5 p-0.5 rounded-full shrink-0 ${
                                  feat.highlight
                                    ? isUltra
                                      ? 'bg-violet-500/20 text-violet-300'
                                      : isBuild
                                      ? 'bg-sky-500/20 text-sky-300'
                                      : 'bg-orange-500/20 text-orange-300'
                                    : 'bg-emerald-500/15 text-emerald-400'
                                }`}
                              >
                                <Check size={10} />
                              </span>
                            ) : (
                              <span className="mt-0.5 p-0.5 rounded-full shrink-0 bg-red-500/15 text-red-400">
                                <X size={10} />
                              </span>
                            )}
                            <span
                              className={
                                !feat.included
                                  ? 'text-zinc-500 line-through decoration-red-400/50'
                                  : feat.highlight
                                  ? 'text-white font-semibold'
                                  : 'text-slate-300'
                              }
                            >
                              {feat.text}
                            </span>
                          </li>
                        ))}
                      </ul>

                      {isUltra && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => setShowUltraRoles((v) => !v)}
                            className="w-full py-1.5 px-2.5 rounded-lg bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/30 text-[10px] font-bold text-violet-300 flex items-center justify-between transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5">
                              <Users size={12} />
                              <span>Ver 7 funciones por usuario</span>
                            </span>
                            {showUltraRoles ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>

                          {showUltraRoles && (
                            <div className="mt-2 p-2.5 rounded-xl bg-zinc-950/90 border border-violet-500/25 space-y-1.5 max-h-48 overflow-y-auto text-[10px]">
                              {ULTRA_TEAM_ROLES.map((r) => {
                                const isInitialOwner = r.id === 'superadmin_dueno';
                                return (
                                  <div
                                    key={r.id}
                                    className={`border-b border-zinc-800/70 pb-1.5 last:border-b-0 last:pb-0 flex items-start justify-between gap-2 ${
                                      isInitialOwner ? '' : 'opacity-55'
                                    }`}
                                  >
                                    <div>
                                      <div className={`font-bold flex items-center gap-1 ${isInitialOwner ? 'text-violet-200' : 'text-zinc-400'}`}>
                                        {isInitialOwner ? <Crown size={10} className="text-violet-400 shrink-0" /> : <Lock size={9} className="text-zinc-500 shrink-0" />}
                                        <span>{r.label}</span>
                                      </div>
                                      <div className="text-zinc-400">{r.functions.join(' · ')}</div>
                                    </div>
                                    <span
                                      className={`shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border ${
                                        isInitialOwner
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                          : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                                      }`}
                                    >
                                      {isInitialOwner ? 'Inicial' : 'Apagado'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-4 mt-4 border-t border-zinc-800/70">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg('');
                          setSelectedPlan(plan.id);
                          if (plan.isContactOnly) {
                            setBuildSubmitted(false);
                            setRegisterStep('build_contact');
                          } else {
                            setRegisterStep('form');
                          }
                        }}
                        className={`w-full py-2.5 px-3 rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          isPro
                            ? 'bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 text-white shadow-lg shadow-orange-500/20'
                            : isUltra
                            ? 'bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-500/20'
                            : isBuild
                            ? 'bg-sky-600 hover:bg-sky-500 text-white shadow-lg shadow-sky-500/20'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700'
                        }`}
                      >
                        <span>{plan.ctaLabel}</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t border-zinc-800/80 text-[11px] text-slate-400">
              <span>Los tokens de AI Render y Ettore se descuentan 1 por cada acción ejecutada.</span>
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-orange-400 hover:text-orange-300 font-semibold cursor-pointer"
              >
                ¿Ya tienes cuenta? Inicia sesión aquí
              </button>
            </div>
          </div>
        )}

        {/* Paso Build: Contacto comercial para plan a medida */}
        {mode === 'register_free' && registerStep === 'build_contact' && (
          <div className="p-5 sm:p-6 space-y-4 max-h-[75vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                setRegisterStep('select_plan');
                setErrorMsg('');
              }}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Volver a los 4 planes</span>
            </button>

            {buildSubmitted ? (
              <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-3">
                <div className="w-11 h-11 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
                  <CheckCircle2 size={24} />
                </div>
                <h3 className="text-base font-bold text-white">Solicitud Plan Build recibida</h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Registramos tu solicitud para desarrollo a medida. Nuestro equipo te contactará a{' '}
                  <strong className="text-white font-mono">{buildEmail}</strong>.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <a
                    href={`mailto:marcelo@robfu.cl?subject=${encodeURIComponent(
                      `Solicitud Plan Build - ${buildCompany || buildFullName}`
                    )}&body=${encodeURIComponent(
                      `Nombre: ${buildFullName}\nCorreo: ${buildEmail}\nTeléfono: ${buildPhone}\nEmpresa/Industria: ${buildCompany}\n\nRequerimiento:\n${buildMessage}`
                    )}`}
                    className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Mail size={14} />
                    <span>Enviar también por correo</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setBuildSubmitted(false);
                      setRegisterStep('select_plan');
                    }}
                    className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Ver otros planes
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleBuildContactSubmit} className="space-y-3.5">
                <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/30 text-xs text-sky-200">
                  <strong>Plan Build (A medida):</strong> muebles especiales, otras industrias, perfiles de usuario
                  personalizados y desarrollo adaptado a tu operación.
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Nombre Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={buildFullName}
                    onChange={(e) => setBuildFullName(e.target.value)}
                    placeholder="Ej: Marcelo Torres"
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                      Correo Electrónico *
                    </label>
                    <input
                      type="email"
                      required
                      value={buildEmail}
                      onChange={(e) => setBuildEmail(e.target.value)}
                      placeholder="contacto@empresa.cl"
                      className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                      Teléfono / WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      value={buildPhone}
                      onChange={(e) => setBuildPhone(e.target.value)}
                      placeholder="+56 9 1234 5678"
                      className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    Empresa / Industria
                  </label>
                  <input
                    type="text"
                    value={buildCompany}
                    onChange={(e) => setBuildCompany(e.target.value)}
                    placeholder="Ej: Mobiliario comercial, clínicas, retail, carpintería especial..."
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                    ¿Qué necesitas desarrollar o adaptar?
                  </label>
                  <textarea
                    rows={3}
                    value={buildMessage}
                    onChange={(e) => setBuildMessage(e.target.value)}
                    placeholder="Describe tipos de muebles, usuarios o integraciones requeridas..."
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-sky-500 resize-none"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-sky-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send size={15} />
                  <span>Enviar Solicitud de Contacto</span>
                </button>
              </form>
            )}
          </div>
        )}

        {/* Paso 2 del Registro: Formulario Completo con Plan Seleccionado */}
        {mode === 'register_free' && registerStep === 'form' && (
          <form onSubmit={handleRegisterFreeSubmit} className="p-5 sm:p-6 space-y-3.5 max-h-[75vh] overflow-y-auto">
            {/* Resumen del Plan Seleccionado */}
            <div className="p-3 rounded-xl bg-zinc-900 border border-orange-500/30 flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-white">Plan {activePlanDef.name}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-orange-500/20 text-orange-300 border border-orange-500/30">
                    {activePlanDef.priceLabel} {activePlanDef.billingCycleLabel}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {selectedPlan === 'pro'
                    ? 'Incluye 14 días de prueba gratis y 100 tokens AI (1 por acción).'
                    : selectedPlan === 'ultra'
                    ? 'Incluye 200 tokens AI (1 por acción), multiusuario y marca blanca.'
                    : 'Acceso gratuito monousuario para diseñar y comprar fabricación.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRegisterStep('select_plan');
                  setErrorMsg('');
                }}
                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-orange-300 border border-zinc-700 flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft size={12} />
                <span>Cambiar plan</span>
              </button>
            </div>

            {selectedPlan === 'ultra' && (
              <div className="p-3.5 rounded-xl bg-violet-950/25 border border-violet-500/35 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-violet-300">
                      Perfiles de Equipo (Plan Ultra)
                    </label>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Tu cuenta siempre inicia como <strong className="text-white">Superadministrador / dueño</strong>. Los demás perfiles parten apagados y los activas luego desde tu panel de equipo.
                    </p>
                  </div>
                </div>

                {/* Perfil titular obligatorio activo */}
                {ULTRA_TEAM_ROLES.filter((r) => r.id === 'superadmin_dueno').map((ownerRole) => (
                  <div
                    key={ownerRole.id}
                    className="p-2.5 rounded-xl bg-violet-600/20 border border-violet-400/50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <Crown size={13} className="text-violet-300 shrink-0" />
                        <span>{ownerRole.label}</span>
                      </div>
                      <div className="text-[10px] text-violet-200/80 mt-0.5">
                        {ownerRole.functions.join(' · ')} · Activa los demás perfiles
                      </div>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      Activo
                    </span>
                  </div>
                ))}

                {/* Otros 6 perfiles visibles pero apagados / bloqueados */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-0.5">
                  {ULTRA_TEAM_ROLES.filter((r) => r.id !== 'superadmin_dueno').map((r) => (
                    <div
                      key={r.id}
                      aria-disabled="true"
                      className="p-2 rounded-lg bg-zinc-900/70 border border-zinc-800/90 opacity-55 select-none cursor-not-allowed flex items-start justify-between gap-1.5"
                      title="Este perfil parte apagado. El Superadministrador podrá activarlo al ingresar al panel Ultra."
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-zinc-300 flex items-center gap-1 truncate">
                          <Lock size={10} className="text-zinc-500 shrink-0" />
                          <span className="truncate">{r.label}</span>
                        </div>
                        <div className="text-[10px] text-zinc-500 truncate mt-0.5">
                          {r.functions.join(' · ')}
                        </div>
                      </div>
                      <span className="shrink-0 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-zinc-950 text-zinc-500 border border-zinc-800">
                        Apagado
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {/* Nombre y Apellido */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Nombre *
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Ej: Marcelo"
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Apellido *
                </label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Ej: Torres"
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all"
                />
              </div>
            </div>

            {/* Email y Contraseña */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Correo Electrónico *
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Mail size={14} />
                  </div>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="contacto@estudio.cl"
                    className="w-full pl-9 pr-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Contraseña de Acceso *
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Key size={14} />
                  </div>
                  <input
                    type="password"
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full pl-9 pr-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Teléfono y Rubro */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Teléfono / Móvil *
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Phone size={14} />
                  </div>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+56 9 1234 5678"
                    className="w-full pl-9 pr-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Rubro Profesional *
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Briefcase size={14} />
                  </div>
                  <select
                    value={rubro}
                    onChange={(e) => setRubro(e.target.value as any)}
                    className="w-full pl-9 pr-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white focus:outline-none focus:border-orange-500 transition-all cursor-pointer"
                  >
                    <option value="Diseñador">Diseñador / Interiorista</option>
                    <option value="Arquitecto">Arquitecto</option>
                    <option value="Mueblista">Mueblista / Fabricante</option>
                    <option value="Inmobiliaria / Constructora">Inmobiliaria / Constructora</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Dirección */}
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                Dirección *
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <MapPin size={14} />
                </div>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Av. Apoquindo 4500, Dpto / Of. 301"
                  className="w-full pl-9 pr-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all"
                />
              </div>
            </div>

            {/* Ciudad, Comuna y País */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Ciudad *
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Santiago"
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  Comuna *
                </label>
                <input
                  type="text"
                  required
                  value={commune}
                  onChange={(e) => setCommune(e.target.value)}
                  placeholder="Las Condes"
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
                  País *
                </label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="Chile"
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700/80 rounded-xl text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-orange-500 transition-all"
                />
              </div>
            </div>

            {/* Botón Auto-llenar demo para agilizar pruebas */}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleFillDemoFreeUser}
                className="text-[11px] text-orange-400 hover:text-orange-300 flex items-center gap-1 cursor-pointer"
              >
                <Sparkles size={12} /> Llenar datos de prueba
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-400 hover:to-amber-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-orange-500/20 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isLoading ? (
                <span>Creando tu cuenta...</span>
              ) : (
                <>
                  <UserPlus size={16} />
                  <span>Crear Cuenta e Ingresar al Configurador</span>
                </>
              )}
            </button>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-xs text-slate-400 hover:text-orange-400 transition-colors cursor-pointer"
              >
                ¿Ya estás registrado? Inicia sesión aquí
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

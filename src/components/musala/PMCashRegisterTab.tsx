import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  Download,
  Plus,
  Settings2,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  MusalaCashConfig,
  MusalaCashEntry,
  MusalaCashEntryType,
  MusalaCashPaymentMethod,
  MusalaCurrencyDef,
  MusalaOrder,
  MusalaProject,
} from '../../types/musala';
import { exportRowsToCsv } from '../../utils/csvExport';
import {
  AlertBanner,
  EmptyState,
  ICDD_INPUT_CLASS,
  ICDD_LABEL_CLASS,
  ICDD_SELECT_CLASS,
  ICDD_TEXTAREA_CLASS,
  ModalShell,
  SearchFilterBar,
  SectionCard,
  StatCard,
  StatusBadge,
} from '../shared/ui';

const PAYMENT_METHOD_LABELS: Record<MusalaCashPaymentMethod, string> = {
  cash: 'Espèces (Cash)',
  mobile_money: 'Mobile Money',
  bank_transfer: 'Virement bancaire',
  check: 'Chèque',
  other: 'Autre',
};

const IN_CATEGORIES = ['Acompte client', 'Solde chantier', 'Vente boutique', 'Autre entrée'];
const OUT_CATEGORIES = ['Matériaux', 'Main d’œuvre', 'Transport', 'Outillage', 'Frais bureau', 'Autre sortie'];

function formatMoney(amount: number, symbol: string): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${safe.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${symbol}`;
}

interface PMCashRegisterTabProps {
  entries: MusalaCashEntry[];
  config: MusalaCashConfig;
  loading: boolean;
  error: string | null;
  orders: MusalaOrder[];
  projects: MusalaProject[];
  onAddEntry: (input: {
    type: MusalaCashEntryType;
    amount: number;
    currency: string;
    category: string;
    paymentMethod: MusalaCashPaymentMethod;
    date: string;
    counterparty?: string;
    note: string;
    orderId?: string;
    orderCode?: string;
    projectId?: string;
    projectCode?: string;
  }) => Promise<string>;
  onDeleteEntry: (entry: MusalaCashEntry) => Promise<void>;
  onSaveConfig: (next: { baseCurrency: string; currencies: MusalaCurrencyDef[] }) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const PMCashRegisterTab: React.FC<PMCashRegisterTabProps> = ({
  entries,
  config,
  loading,
  error,
  orders,
  projects,
  onAddEntry,
  onDeleteEntry,
  onSaveConfig,
  onNotify,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | 'in' | 'out'>('all');
  const [currencyFilter, setCurrencyFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  // Add Entry Modal
  const [entryModalType, setEntryModalType] = useState<MusalaCashEntryType | null>(null);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(config.baseCurrency || 'USD');
  const [category, setCategory] = useState(IN_CATEGORIES[0]);
  const [paymentMethod, setPaymentMethod] = useState<MusalaCashPaymentMethod>('cash');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [counterparty, setCounterparty] = useState('');
  const [note, setNote] = useState('');
  const [linkedOrderId, setLinkedOrderId] = useState('');
  const [linkedProjectId, setLinkedProjectId] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);
  const [entryError, setEntryError] = useState<string | null>(null);

  // Currency Settings Modal
  const [isCurrenciesOpen, setIsCurrenciesOpen] = useState(false);
  const [draftBase, setDraftBase] = useState(config.baseCurrency || 'USD');
  const [draftCurrencies, setDraftCurrencies] = useState<MusalaCurrencyDef[]>(config.currencies);
  const [newCurCode, setNewCurCode] = useState('');
  const [newCurLabel, setNewCurLabel] = useState('');
  const [newCurSymbol, setNewCurSymbol] = useState('');
  const [newCurRate, setNewCurRate] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const baseCurDef = useMemo(
    () => config.currencies.find((c) => c.code === config.baseCurrency) || config.currencies[0],
    [config]
  );

  // Compute live balances per currency and consolidated base total
  const summary = useMemo(() => {
    const byCurrency: Record<string, { in: number; out: number; balance: number; symbol: string }> = {};
    for (const c of config.currencies) {
      byCurrency[c.code] = { in: 0, out: 0, balance: 0, symbol: c.symbol };
    }
    let totalInBase = 0;
    let totalOutBase = 0;

    for (const e of entries) {
      if (!byCurrency[e.currency]) {
        byCurrency[e.currency] = { in: 0, out: 0, balance: 0, symbol: e.currency };
      }
      if (e.type === 'in') {
        byCurrency[e.currency].in += e.amount;
        byCurrency[e.currency].balance += e.amount;
        totalInBase += e.baseAmount;
      } else {
        byCurrency[e.currency].out += e.amount;
        byCurrency[e.currency].balance -= e.amount;
        totalOutBase += e.baseAmount;
      }
    }

    return {
      byCurrency,
      totalInBase: Math.round(totalInBase * 100) / 100,
      totalOutBase: Math.round(totalOutBase * 100) / 100,
      balanceBase: Math.round((totalInBase - totalOutBase) * 100) / 100,
    };
  }, [entries, config.currencies]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (typeFilter !== 'all' && e.type !== typeFilter) return false;
      if (currencyFilter !== 'all' && e.currency !== currencyFilter) return false;
      if (!q) return true;
      return (
        e.entryCode.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.counterparty || '').toLowerCase().includes(q) ||
        (e.note || '').toLowerCase().includes(q) ||
        (e.orderCode || '').toLowerCase().includes(q) ||
        (e.projectCode || '').toLowerCase().includes(q)
      );
    });
  }, [entries, typeFilter, currencyFilter, search]);

  const openEntryModal = (type: MusalaCashEntryType) => {
    setEntryModalType(type);
    setAmount('');
    setCurrency(config.baseCurrency || 'USD');
    setCategory(type === 'in' ? IN_CATEGORIES[0] : OUT_CATEGORIES[0]);
    setPaymentMethod('cash');
    setDate(new Date().toISOString().slice(0, 10));
    setCounterparty('');
    setNote('');
    setLinkedOrderId('');
    setLinkedProjectId('');
    setEntryError(null);
  };

  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryModalType) return;
    setEntryError(null);
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setEntryError('Saisissez un montant valide strictement supérieur à 0.');
      return;
    }
    setSavingEntry(true);
    try {
      const ord = orders.find((o) => o.id === linkedOrderId);
      const proj = projects.find((p) => p.id === linkedProjectId);
      await onAddEntry({
        type: entryModalType,
        amount: num,
        currency,
        category,
        paymentMethod,
        date,
        counterparty: counterparty.trim() || undefined,
        note: note.trim(),
        orderId: ord?.id,
        orderCode: ord?.orderCode,
        projectId: proj?.id,
        projectCode: proj?.projectCode || proj?.id,
      });
      setEntryModalType(null);
      onNotify(
        entryModalType === 'in'
          ? `Entrée caisse de ${formatMoney(num, currency)} enregistrée.`
          : `Sortie caisse de ${formatMoney(num, currency)} enregistrée.`
      );
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSavingEntry(false);
    }
  };

  const openCurrenciesModal = () => {
    setDraftBase(config.baseCurrency || 'USD');
    setDraftCurrencies(config.currencies.map((c) => ({ ...c })));
    setNewCurCode('');
    setNewCurLabel('');
    setNewCurSymbol('');
    setNewCurRate('');
    setConfigError(null);
    setIsCurrenciesOpen(true);
  };

  const handleAddCurrencyDraft = () => {
    setConfigError(null);
    const code = newCurCode.trim().toUpperCase();
    const rate = Number(newCurRate);
    if (!/^[A-Z]{2,10}$/.test(code)) {
      setConfigError('Code devise invalide (ex. EUR, XAF, CDF).');
      return;
    }
    if (draftCurrencies.some((c) => c.code === code)) {
      setConfigError(`La devise ${code} existe déjà.`);
      return;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      setConfigError('Indiquez un taux de change supérieur à 0.');
      return;
    }
    setDraftCurrencies((prev) => [
      ...prev,
      {
        code,
        label: newCurLabel.trim() || code,
        symbol: newCurSymbol.trim() || code,
        ratePerBase: rate,
        isBase: false,
      },
    ]);
    setNewCurCode('');
    setNewCurLabel('');
    setNewCurSymbol('');
    setNewCurRate('');
  };

  const handleSaveCurrencies = async () => {
    setConfigError(null);
    setSavingConfig(true);
    try {
      await onSaveConfig({ baseCurrency: draftBase, currencies: draftCurrencies });
      setIsCurrenciesOpen(false);
      onNotify('Devises et taux de change enregistrés.');
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde.');
    } finally {
      setSavingConfig(false);
    }
  };

  const previewRate =
    config.currencies.find((c) => c.code === currency)?.ratePerBase || 1;
  const previewBaseAmount =
    Number(amount) > 0 && previewRate > 0 ? Number(amount) / previewRate : 0;

  return (
    <div className="space-y-4 text-xs">
      <SectionCard
        kicker="Trésorerie opérationnelle"
        title="Caisse & Devises"
        subtitle={`Suivez les entrées, sorties et soldes en multi-devises (référence : ${config.baseCurrency}).`}
        accent="indigo"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCurrenciesModal}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Devises &amp; Taux</span>
            </button>
            <button
              type="button"
              onClick={() => openEntryModal('out')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Sortie</span>
            </button>
            <button
              type="button"
              onClick={() => openEntryModal('in')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>Entrée</span>
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            accent="indigo"
            label={`Solde consolidé (${config.baseCurrency})`}
            value={formatMoney(summary.balanceBase, baseCurDef?.symbol || config.baseCurrency)}
            hint={`${entries.length} mouvement(s)`}
            tone={summary.balanceBase < 0 ? 'danger' : 'success'}
            icon={<Wallet className="w-4 h-4" />}
          />
          <StatCard
            accent="indigo"
            label="Total entrées"
            value={formatMoney(summary.totalInBase, baseCurDef?.symbol || config.baseCurrency)}
            hint="Encaissements convertis"
            tone="success"
            icon={<ArrowDownLeft className="w-4 h-4" />}
          />
          <StatCard
            accent="indigo"
            label="Total sorties"
            value={formatMoney(summary.totalOutBase, baseCurDef?.symbol || config.baseCurrency)}
            hint="Dépenses converties"
            tone={summary.totalOutBase > summary.totalInBase ? 'warning' : 'default'}
            icon={<ArrowUpRight className="w-4 h-4" />}
          />
          <div className="p-4 rounded-2xl bg-slate-950/65 border border-white/10 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400 font-semibold">
              <span>Soldes par devise</span>
              <Coins className="w-4 h-4 text-[#00D7FF]" />
            </div>
            <div className="space-y-1">
              {(
                Object.entries(summary.byCurrency) as Array<
                  [string, { in: number; out: number; balance: number; symbol: string }]
                >
              ).map(([code, stat]) => (
                <div key={code} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-slate-300 font-bold">{code}</span>
                  <span
                    className={`font-mono font-extrabold tabular-nums ${
                      stat.balance < 0 ? 'text-rose-300' : 'text-white'
                    }`}
                  >
                    {formatMoney(stat.balance, stat.symbol)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </SectionCard>

      {error && <AlertBanner tone="danger">{error}</AlertBanner>}

      {/* Active Exchange Rates Strip */}
      <div className="px-4 py-2.5 rounded-2xl bg-slate-950/70 border border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono uppercase text-[10px] font-bold text-[#00D7FF]">Taux actifs :</span>
          {config.currencies.map((c) => (
            <span key={c.code} className="font-mono tabular-nums text-white">
              {c.code === config.baseCurrency
                ? `1 ${c.code} (base)`
                : `1 ${config.baseCurrency} = ${c.ratePerBase.toLocaleString('fr-FR')} ${c.code}`}
            </span>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            exportRowsToCsv(
              `icdd-caisse-${new Date().toISOString().slice(0, 10)}.csv`,
              ['Code', 'Date', 'Type', 'Montant', 'Devise', `Éq. ${config.baseCurrency}`, 'Catégorie', 'Mode', 'Tiers', 'Dossier/Projet', 'Note'],
              filteredEntries.map((e) => [
                e.entryCode,
                e.date,
                e.type === 'in' ? 'Entrée' : 'Sortie',
                e.amount,
                e.currency,
                e.baseAmount,
                e.category,
                PAYMENT_METHOD_LABELS[e.paymentMethod] || e.paymentMethod,
                e.counterparty || '',
                e.projectCode || e.orderCode || '',
                e.note || '',
              ])
            )
          }
          className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-bold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Export CSV
        </button>
      </div>

      <SearchFilterBar
        value={search}
        onChange={setSearch}
        placeholder="Rechercher un mouvement, tiers, catégorie, dossier ou projet..."
        ariaLabel="Rechercher dans la caisse"
      >
        {(['all', 'in', 'out'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer whitespace-nowrap ${
              typeFilter === t
                ? 'bg-indigo-600 text-white border-indigo-400/45'
                : 'bg-slate-950/75 text-slate-300 border-white/12 hover:bg-slate-900'
            }`}
          >
            {t === 'all' ? 'Toutes' : t === 'in' ? 'Entrées' : 'Sorties'}
          </button>
        ))}
        <select
          value={currencyFilter}
          onChange={(e) => setCurrencyFilter(e.target.value)}
          aria-label="Filtrer par devise"
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-950/85 border border-white/12 text-white text-xs font-semibold"
        >
          <option value="all">Toutes devises</option>
          {config.currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code}
            </option>
          ))}
        </select>
      </SearchFilterBar>

      {/* Ledger Table */}
      {loading ? (
        <div className="p-8 rounded-2xl bg-slate-950/75 border border-white/10 text-center text-slate-400">
          Chargement de la caisse…
        </div>
      ) : filteredEntries.length === 0 ? (
        <EmptyState
          icon={<Wallet className="w-5 h-5" />}
          title="Aucun mouvement enregistré"
          description="Ajoutez une entrée (acompte, paiement client) ou une sortie (dépense chantier) pour suivre votre caisse."
          action={
            <button
              type="button"
              onClick={() => openEntryModal('in')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Première entrée
            </button>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-[24px] bg-slate-950/80 border border-white/12">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="border-b border-white/10 text-[10px] font-mono uppercase tracking-[0.12em] text-slate-400">
                <th className="py-3 px-4">Date / Réf</th>
                <th className="py-3 px-4">Type &amp; Catégorie</th>
                <th className="py-3 px-4">Tiers / Lien</th>
                <th className="py-3 px-4">Mode</th>
                <th className="py-3 px-4 text-right">Montant</th>
                <th className="py-3 px-4 text-right">Éq. {config.baseCurrency}</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {filteredEntries.map((entry) => {
                const isIn = entry.type === 'in';
                return (
                  <tr key={entry.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-white font-bold tabular-nums">{entry.date}</div>
                      <div className="font-mono text-[10px] text-slate-400">{entry.entryCode}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <StatusBadge tone={isIn ? 'success' : 'danger'}>
                          {isIn ? 'Entrée' : 'Sortie'}
                        </StatusBadge>
                        <span className="font-semibold text-white">{entry.category}</span>
                      </div>
                      {entry.note && (
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-xs">
                          {entry.note}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-200">{entry.counterparty || '—'}</div>
                      {(entry.projectCode || entry.orderCode) && (
                        <div className="font-mono text-[10px] text-[#00D7FF]">
                          {[entry.orderCode, entry.projectCode].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                      {PAYMENT_METHOD_LABELS[entry.paymentMethod] || entry.paymentMethod}
                    </td>
                    <td className={`py-3 px-4 text-right font-mono font-extrabold tabular-nums whitespace-nowrap ${isIn ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {isIn ? '+' : '-'}{formatMoney(entry.amount, entry.currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                      {isIn ? '+' : '-'}{formatMoney(entry.baseAmount, baseCurDef?.symbol || entry.baseCurrency)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(entry)}
                        className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-600/25 text-slate-400 hover:text-rose-200 inline-flex items-center justify-center cursor-pointer"
                        title="Supprimer ce mouvement"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ADD ENTRY MODAL */}
      {entryModalType && (
        <ModalShell
          kicker="Caisse · Mouvement"
          title={entryModalType === 'in' ? 'Enregistrer une entrée' : 'Enregistrer une sortie'}
          subtitle="Saisissez le montant dans la devise réelle : la conversion en devise de référence est automatique."
          onClose={() => setEntryModalType(null)}
          maxWidth="lg"
        >
          <form onSubmit={handleSubmitEntry} className="space-y-3.5 text-xs">
            {entryError && <AlertBanner tone="danger">{entryError}</AlertBanner>}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ICDD_LABEL_CLASS}>Montant *</label>
                <input
                  required
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Ex. 500"
                  className={`${ICDD_INPUT_CLASS} font-mono font-bold tabular-nums`}
                />
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Devise *</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className={ICDD_SELECT_CLASS}
                >
                  {config.currencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.label} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {currency !== config.baseCurrency && Number(amount) > 0 && (
              <div className="px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] text-slate-300 font-mono tabular-nums">
                Équivalent estimé :{' '}
                <strong className="text-[#00D7FF]">
                  {formatMoney(previewBaseAmount, baseCurDef?.symbol || config.baseCurrency)}
                </strong>{' '}
                (taux 1 {config.baseCurrency} = {previewRate} {currency})
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ICDD_LABEL_CLASS}>Catégorie</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={ICDD_SELECT_CLASS}
                >
                  {(entryModalType === 'in' ? IN_CATEGORIES : OUT_CATEGORIES).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Mode de paiement</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as MusalaCashPaymentMethod)}
                  className={ICDD_SELECT_CLASS}
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ICDD_LABEL_CLASS}>Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={ICDD_INPUT_CLASS}
                />
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>
                  {entryModalType === 'in' ? 'Payé par (Client / Tiers)' : 'Bénéficiaire / Fournisseur'}
                </label>
                <input
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  placeholder="Nom..."
                  className={ICDD_INPUT_CLASS}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={ICDD_LABEL_CLASS}>Lier à une commande (optionnel)</label>
                <select
                  value={linkedOrderId}
                  onChange={(e) => setLinkedOrderId(e.target.value)}
                  className={ICDD_SELECT_CLASS}
                >
                  <option value="">— Aucune —</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderCode} · {o.clientName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={ICDD_LABEL_CLASS}>Lier à un projet (optionnel)</label>
                <select
                  value={linkedProjectId}
                  onChange={(e) => setLinkedProjectId(e.target.value)}
                  className={ICDD_SELECT_CLASS}
                >
                  <option value="">— Aucun —</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode || p.id} · {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className={ICDD_LABEL_CLASS}>Libellé / Note</label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Détails de l’opération..."
                className={ICDD_TEXTAREA_CLASS}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setEntryModalType(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] text-slate-200 font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={savingEntry}
                className={`min-h-[42px] px-5 py-2 rounded-xl text-white font-bold cursor-pointer disabled:opacity-50 ${
                  entryModalType === 'in'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-rose-600 hover:bg-rose-500'
                }`}
              >
                {savingEntry ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* CURRENCIES & EXCHANGE RATES MODAL */}
      {isCurrenciesOpen && (
        <ModalShell
          kicker="Paramètres devises"
          title="Gérer les devises & taux de change"
          subtitle="Définissez la devise de référence et combien d’unités de chaque devise valent 1 unité de référence."
          onClose={() => setIsCurrenciesOpen(false)}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs">
            {configError && <AlertBanner tone="danger">{configError}</AlertBanner>}

            <div>
              <label className={ICDD_LABEL_CLASS}>Devise de référence (Base)</label>
              <select
                value={draftBase}
                onChange={(e) => setDraftBase(e.target.value)}
                className={ICDD_SELECT_CLASS}
              >
                {draftCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.02] border border-white/10 overflow-hidden">
              {draftCurrencies.map((c, idx) => {
                const isBase = c.code === draftBase;
                return (
                  <div key={c.code} className="p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-white">
                        {c.code} <span className="text-slate-400">({c.symbol})</span>
                      </div>
                      <div className="text-[11px] text-slate-400">{c.label}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      {isBase ? (
                        <StatusBadge tone="info">Base (1.0)</StatusBadge>
                      ) : (
                        <>
                          <span className="text-[11px] text-slate-400">1 {draftBase} =</span>
                          <input
                            type="number"
                            min={0.0001}
                            step="any"
                            value={c.ratePerBase}
                            onChange={(e) => {
                              const nextVal = Number(e.target.value);
                              setDraftCurrencies((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, ratePerBase: nextVal } : item))
                              );
                            }}
                            className="w-24 min-h-[36px] px-2.5 rounded-lg bg-slate-950 border border-white/15 text-white font-mono text-right tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraftCurrencies((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="min-h-[34px] min-w-[34px] p-1.5 rounded-lg bg-white/[0.04] hover:bg-rose-600/25 text-slate-400 hover:text-rose-200 inline-flex items-center justify-center cursor-pointer"
                            title="Retirer cette devise"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
              <div className="font-mono text-[10px] uppercase font-bold text-[#00D7FF]">
                Ajouter une devise
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <input
                  value={newCurCode}
                  onChange={(e) => setNewCurCode(e.target.value.toUpperCase())}
                  placeholder="Code (EUR)"
                  className={`${ICDD_INPUT_CLASS} font-mono`}
                />
                <input
                  value={newCurLabel}
                  onChange={(e) => setNewCurLabel(e.target.value)}
                  placeholder="Nom (Euro)"
                  className={ICDD_INPUT_CLASS}
                />
                <input
                  value={newCurSymbol}
                  onChange={(e) => setNewCurSymbol(e.target.value)}
                  placeholder="Symbole (€)"
                  className={ICDD_INPUT_CLASS}
                />
                <input
                  type="number"
                  min={0.0001}
                  step="any"
                  value={newCurRate}
                  onChange={(e) => setNewCurRate(e.target.value)}
                  placeholder={`Taux / ${draftBase}`}
                  className={`${ICDD_INPUT_CLASS} font-mono tabular-nums`}
                />
              </div>
              <button
                type="button"
                onClick={handleAddCurrencyDraft}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter à la liste</span>
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsCurrenciesOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/[0.06] text-slate-200 font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={savingConfig}
                onClick={handleSaveCurrencies}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {savingConfig ? 'Enregistrement…' : 'Enregistrer les devises'}
              </button>
            </div>
          </div>
        </ModalShell>
      )}
    </div>
  );
};

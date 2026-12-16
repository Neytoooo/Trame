'use client'

import { useMemo, useState } from 'react'
import {
    AlertTriangle,
    Calculator,
    Clock,
    Loader2,
    Plus,
    Trash2,
    TrendingDown,
    TrendingUp,
    Wallet,
} from 'lucide-react'
import {
    EXPENSE_CATEGORY_META,
    type ChantierExpense,
    type ExpenseCategory,
} from '@/lib/chantierExpensesTypes'
import {
    addChantierExpenseAction,
    deleteChantierExpenseAction,
} from '@/app/actions/chantierExpenses'

interface ChantierProfitabilityPanelProps {
    chantierId: string
    initialExpenses: ChantierExpense[]
    devisList: any[]
    facturesList: any[]
}

const CATEGORIES: ExpenseCategory[] = [
    'materiaux',
    'fournisseur',
    'sous_traitance',
    'main_oeuvre',
    'location',
    'autre',
]

export default function ChantierProfitabilityPanel({
    chantierId,
    initialExpenses,
    devisList,
    facturesList,
}: ChantierProfitabilityPanelProps) {
    const [expenses, setExpenses] = useState<ChantierExpense[]>(initialExpenses)
    const [category, setCategory] = useState<ExpenseCategory>('materiaux')
    const [label, setLabel] = useState('')
    const [supplierName, setSupplierName] = useState('')
    const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10))
    const [hours, setHours] = useState('')
    const [hourlyRate, setHourlyRate] = useState('45')
    const [amountHt, setAmountHt] = useState('')
    const [notes, setNotes] = useState('')
    const [saving, setSaving] = useState(false)
    const [deletingId, setDeletingId] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [filterCat, setFilterCat] = useState<ExpenseCategory | 'all'>('all')

    // CA de référence HT : priorité aux devis acceptés/signés, sinon total devis HT, sinon total facturé HT
    const revenueMetrics = useMemo(() => {
        const acceptedDevis = devisList.filter((d) =>
            ['accepte', 'signe', 'valide', 'gagne'].includes(String(d.status || '').toLowerCase())
        )
        const baseDevis = acceptedDevis.length > 0 ? acceptedDevis : devisList
        const devisHt = baseDevis.reduce((acc, d) => {
            const ht = Number(d.total_ht)
            if (!Number.isNaN(ht) && ht > 0) return acc + ht
            const ttc = Number(d.total_ttc)
            return acc + (!Number.isNaN(ttc) && ttc > 0 ? ttc / 1.2 : 0)
        }, 0)

        const facturedHt = facturesList
            .filter((f) => f.status !== 'annulee')
            .reduce((acc, f) => {
                const ht = Number(f.total_ht)
                if (!Number.isNaN(ht) && ht !== 0) return acc + ht
                const ttc = Number(f.total_ttc)
                return acc + (!Number.isNaN(ttc) ? ttc / 1.2 : 0)
            }, 0)

        const referenceHt = devisHt > 0 ? devisHt : facturedHt
        return {
            referenceHt,
            devisHt,
            facturedHt,
            sourceLabel:
                acceptedDevis.length > 0
                    ? `${acceptedDevis.length} devis accepté(s)`
                    : devisHt > 0
                    ? `${devisList.length} devis chiffré(s)`
                    : 'Total facturé HT',
        }
    }, [devisList, facturesList])

    const totalExpensesHt = useMemo(
        () => expenses.reduce((acc, e) => acc + (Number(e.amount_ht) || 0), 0),
        [expenses]
    )

    const totalHours = useMemo(
        () => expenses.reduce((acc, e) => acc + (Number(e.hours) || 0), 0),
        [expenses]
    )

    const netMarginEur = revenueMetrics.referenceHt - totalExpensesHt
    const marginPct =
        revenueMetrics.referenceHt > 0
            ? Math.round((netMarginEur / revenueMetrics.referenceHt) * 1000) / 10
            : 0
    const costRatioPct =
        revenueMetrics.referenceHt > 0
            ? Math.min(100, Math.round((totalExpensesHt / revenueMetrics.referenceHt) * 100))
            : totalExpensesHt > 0
            ? 100
            : 0

    const byCategory = useMemo(() => {
        const totals: Record<ExpenseCategory, number> = {
            materiaux: 0,
            fournisseur: 0,
            sous_traitance: 0,
            main_oeuvre: 0,
            location: 0,
            autre: 0,
        }
        for (const e of expenses) {
            const cat = (e.category in totals ? e.category : 'autre') as ExpenseCategory
            totals[cat] += Number(e.amount_ht) || 0
        }
        return totals
    }, [expenses])

    const computedLaborAmount =
        category === 'main_oeuvre' && Number(hours) > 0 && Number(hourlyRate) > 0
            ? Math.round(Number(hours) * Number(hourlyRate) * 100) / 100
            : null

    const handleAddExpense = async (e: React.FormEvent) => {
        e.preventDefault()
        setError(null)
        const finalAmount =
            category === 'main_oeuvre' && computedLaborAmount && !amountHt
                ? computedLaborAmount
                : Number(amountHt)

        if (!label.trim()) {
            setError('Renseignez un libellé pour la dépense.')
            return
        }
        if (!finalAmount || finalAmount <= 0) {
            setError('Indiquez un montant HT supérieur à 0 € (ou heures × taux horaire).')
            return
        }

        setSaving(true)
        try {
            const res = await addChantierExpenseAction({
                chantierId,
                category,
                label,
                supplierName,
                expenseDate,
                hours: category === 'main_oeuvre' && hours ? Number(hours) : null,
                hourlyRate: category === 'main_oeuvre' && hourlyRate ? Number(hourlyRate) : null,
                amountHt: finalAmount,
                notes,
            })

            if (!res.success || !res.expense) {
                setError(res.error || "Impossible d'enregistrer la dépense.")
            } else {
                setExpenses((prev) => [res.expense!, ...prev])
                setLabel('')
                setSupplierName('')
                setHours('')
                setAmountHt('')
                setNotes('')
            }
        } catch (err: any) {
            setError(err?.message || 'Erreur inattendue.')
        } finally {
            setSaving(false)
        }
    }

    const handleDelete = async (id: string) => {
        setDeletingId(id)
        try {
            const res = await deleteChantierExpenseAction(id, chantierId)
            if (res.success) {
                setExpenses((prev) => prev.filter((item) => item.id !== id))
            }
        } finally {
            setDeletingId(null)
        }
    }

    const filteredExpenses =
        filterCat === 'all' ? expenses : expenses.filter((e) => e.category === filterCat)

    const marginTone =
        revenueMetrics.referenceHt === 0
            ? 'text-slate-600 dark:text-slate-300'
            : marginPct < 0
            ? 'text-rose-600 dark:text-rose-400'
            : marginPct < 15
            ? 'text-amber-600 dark:text-amber-400'
            : 'text-emerald-600 dark:text-emerald-400'

    return (
        <div className="space-y-5">
            {/* Alerte dérive budgétaire */}
            {revenueMetrics.referenceHt > 0 && marginPct < 15 && (
                <div
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-xs leading-relaxed ${
                        marginPct < 0
                            ? 'border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                            : 'border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                    }`}
                >
                    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                    <div>
                        <p className="font-bold">
                            {marginPct < 0
                                ? 'Alerte déficit chantier : vos coûts réels dépassent le montant devis HT.'
                                : 'Vigilance marge : la marge nette réelle est passée sous 15 %.'}
                        </p>
                        <p className="opacity-90 mt-0.5">
                            Vérifiez si des travaux supplémentaires doivent faire l’objet d’un devis avenant.
                        </p>
                    </div>
                </div>
            )}

            {/* 4 KPIs Rentabilité */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-4 shadow-xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        CA Référence HT
                    </span>
                    <p className="mt-1.5 text-xl font-black text-slate-900 dark:text-white">
                        {revenueMetrics.referenceHt.toLocaleString('fr-FR', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                        })}{' '}
                        €
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">{revenueMetrics.sourceLabel}</p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-4 shadow-xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Coûts Réels HT
                    </span>
                    <p className="mt-1.5 text-xl font-black text-slate-900 dark:text-white">
                        {totalExpensesHt.toLocaleString('fr-FR', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                        })}{' '}
                        €
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                        {expenses.length} poste{expenses.length > 1 ? 's' : ''}
                        {totalHours > 0 ? ` • ${totalHours} h` : ''}
                    </p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-4 shadow-xs">
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                            Marge Nette Réelle
                        </span>
                        {netMarginEur >= 0 ? (
                            <TrendingUp size={15} className="text-emerald-500" />
                        ) : (
                            <TrendingDown size={15} className="text-rose-500" />
                        )}
                    </div>
                    <p className={`mt-1.5 text-xl font-black ${marginTone}`}>
                        {netMarginEur >= 0 ? '+' : ''}
                        {netMarginEur.toLocaleString('fr-FR', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                        })}{' '}
                        €
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">Devis HT − Dépenses HT</p>
                </div>

                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-4 shadow-xs">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Taux de Marge
                    </span>
                    <p className={`mt-1.5 text-xl font-black ${marginTone}`}>
                        {revenueMetrics.referenceHt > 0 ? `${marginPct.toFixed(1)} %` : '—'}
                    </p>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                            className={`h-full rounded-full transition-all ${
                                costRatioPct >= 100
                                    ? 'bg-rose-500'
                                    : costRatioPct >= 85
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                            }`}
                            style={{ width: `${costRatioPct}%` }}
                        />
                    </div>
                </div>
            </div>

            {/* Barre de répartition des coûts par catégorie */}
            {totalExpensesHt > 0 && (
                <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                            Répartition des déboursés réels
                        </span>
                        <span className="text-slate-500">
                            {costRatioPct}% du budget HT engagé
                        </span>
                    </div>
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        {CATEGORIES.map((cat) => {
                            const val = byCategory[cat]
                            if (val <= 0) return null
                            const pct = (val / totalExpensesHt) * 100
                            return (
                                <div
                                    key={cat}
                                    className={`${EXPENSE_CATEGORY_META[cat].bg} h-full transition-all`}
                                    style={{ width: `${pct}%` }}
                                    title={`${EXPENSE_CATEGORY_META[cat].label}: ${val.toFixed(2)} € HT`}
                                />
                            )
                        })}
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px]">
                        {CATEGORIES.map((cat) => {
                            const val = byCategory[cat]
                            if (val <= 0) return null
                            return (
                                <span
                                    key={cat}
                                    className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium"
                                >
                                    <span
                                        className={`h-2.5 w-2.5 rounded-full ${EXPENSE_CATEGORY_META[cat].bg}`}
                                    />
                                    {EXPENSE_CATEGORY_META[cat].label} :{' '}
                                    <strong>{val.toFixed(2)} €</strong>
                                </span>
                            )
                        })}
                    </div>
                </div>
            )}

            {/* Formulaire d'ajout + Liste */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
                {/* Ajout d'une dépense */}
                <form
                    onSubmit={handleAddExpense}
                    className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-5 space-y-3.5 shadow-xs"
                >
                    <div className="flex items-center gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
                            <Calculator size={15} />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                Enregistrer une dépense
                            </h3>
                            <p className="text-[11px] text-slate-500">
                                Achat matériaux, sous-traitant ou heures équipe
                            </p>
                        </div>
                    </div>

                    {error && (
                        <p className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 p-2.5 text-xs text-rose-700 dark:text-rose-300">
                            {error}
                        </p>
                    )}

                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Catégorie
                        </label>
                        <select
                            value={category}
                            onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                        >
                            {CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                    {EXPENSE_CATEGORY_META[cat].label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Libellé *
                        </label>
                        <input
                            type="text"
                            value={label}
                            onChange={(e) => setLabel(e.target.value)}
                            required
                            placeholder={
                                category === 'main_oeuvre'
                                    ? 'Ex: Pose placo semaine 42'
                                    : 'Ex: Facture Point.P isolant + rails'
                            }
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                        <div>
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                {category === 'main_oeuvre' ? 'Équipe / Salarié' : 'Fournisseur'}
                            </label>
                            <input
                                type="text"
                                value={supplierName}
                                onChange={(e) => setSupplierName(e.target.value)}
                                placeholder={category === 'main_oeuvre' ? 'Ex: Équipe A' : 'Ex: Point.P'}
                                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                            />
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                                Date
                            </label>
                            <input
                                type="date"
                                value={expenseDate}
                                onChange={(e) => setExpenseDate(e.target.value)}
                                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-indigo-500"
                            />
                        </div>
                    </div>

                    {category === 'main_oeuvre' && (
                        <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/40 p-2.5">
                            <div>
                                <label className="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                                    Heures passées
                                </label>
                                <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    value={hours}
                                    onChange={(e) => {
                                        setHours(e.target.value)
                                        const h = Number(e.target.value)
                                        const r = Number(hourlyRate)
                                        if (h > 0 && r > 0) setAmountHt(String((h * r).toFixed(2)))
                                    }}
                                    placeholder="16"
                                    className="w-full rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                                />
                            </div>
                            <div>
                                <label className="block text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                                    Coût horaire (€ HT)
                                </label>
                                <input
                                    type="number"
                                    step="0.5"
                                    min="0"
                                    value={hourlyRate}
                                    onChange={(e) => {
                                        setHourlyRate(e.target.value)
                                        const h = Number(hours)
                                        const r = Number(e.target.value)
                                        if (h > 0 && r > 0) setAmountHt(String((h * r).toFixed(2)))
                                    }}
                                    placeholder="45"
                                    className="w-full rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-[#0E1524] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100"
                                />
                            </div>
                        </div>
                    )}

                    <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Montant HT (€) *
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={amountHt}
                            onChange={(e) => setAmountHt(e.target.value)}
                            required={!computedLaborAmount}
                            placeholder={computedLaborAmount ? String(computedLaborAmount) : '0.00'}
                            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1524] px-3 py-2 text-sm font-bold text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={saving}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-indigo-500/20 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 cursor-pointer"
                    >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                        {saving ? 'Enregistrement...' : 'Ajouter au déboursé chantier'}
                    </button>
                </form>

                {/* Liste des dépenses */}
                <div className="lg:col-span-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#131B2A] p-5 space-y-4 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                            <Wallet size={16} className="text-indigo-500" />
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                                Journal des dépenses réelles ({filteredExpenses.length})
                            </h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                onClick={() => setFilterCat('all')}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                                    filterCat === 'all'
                                        ? 'bg-indigo-600 text-white'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                            >
                                Tout
                            </button>
                            {CATEGORIES.map((cat) => (
                                <button
                                    key={cat}
                                    type="button"
                                    onClick={() => setFilterCat(cat)}
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                                        filterCat === cat
                                            ? 'bg-indigo-600 text-white'
                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                    }`}
                                >
                                    {EXPENSE_CATEGORY_META[cat].label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {filteredExpenses.length === 0 ? (
                        <div className="text-center py-10 px-4 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0E1524]/40">
                            <Wallet size={22} className="mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                                Aucune dépense enregistrée sur ce chantier
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                                Ajoutez vos achats matériaux, sous-traitants et heures passées pour suivre votre marge nette réelle.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
                            {filteredExpenses.map((exp) => {
                                const meta =
                                    EXPENSE_CATEGORY_META[exp.category] || EXPENSE_CATEGORY_META.autre
                                return (
                                    <div
                                        key={exp.id}
                                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1524] p-3.5"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span
                                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${meta.bg}`}
                                                >
                                                    {meta.label}
                                                </span>
                                                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                                    {exp.label}
                                                </p>
                                            </div>
                                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                                <span>
                                                    {new Date(exp.expense_date).toLocaleDateString('fr-FR')}
                                                </span>
                                                {exp.supplier_name && <span>• {exp.supplier_name}</span>}
                                                {exp.hours ? (
                                                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                                                        <Clock size={11} />
                                                        {exp.hours} h
                                                        {exp.hourly_rate ? ` × ${exp.hourly_rate} €/h` : ''}
                                                    </span>
                                                ) : null}
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-3 shrink-0">
                                            <span className="text-sm font-black text-slate-900 dark:text-white">
                                                {Number(exp.amount_ht).toLocaleString('fr-FR', {
                                                    minimumFractionDigits: 2,
                                                    maximumFractionDigits: 2,
                                                })}{' '}
                                                € HT
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(exp.id)}
                                                disabled={deletingId === exp.id}
                                                title="Supprimer cette dépense"
                                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                            >
                                                {deletingId === exp.id ? (
                                                    <Loader2 size={14} className="animate-spin" />
                                                ) : (
                                                    <Trash2 size={14} />
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

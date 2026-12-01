import React, { useState, useEffect } from 'react';
import {
  Building2,
  Plus,
  Search,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Edit2,
  Phone,
  Mail,
  MapPin,
  FileText,
  Power,
  X,
  Package,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import type {
  InventoryBatch,
  Product,
  Supplier,
  SupplierDocumentRef,
  SupplierType,
  SupplierVerificationStatus,
} from '../types';
import {
  ALLOWED_SUPPLIER_VERIFICATION_TRANSITIONS,
  SUPPLIER_TYPES,
  SUPPLIER_VERIFICATION_STATUSES,
} from '../shared/inventoryConstants';
import {
  createAdminSupplier,
  CreateSupplierPayload,
  fetchAdminSupplierDetail,
  fetchAdminSuppliers,
  SupplierDetailResult,
  SupplierMutationResult,
  SuppliersListResult,
  updateAdminSupplier,
  UpdateSupplierPayload,
  verifyAdminSupplier,
  VerifySupplierPayload,
} from '../services/inventoryApiService';

export interface SuppliersTabProps {
  products: Product[];
  searchQuery?: string;
  onShowToast: (msg: string) => void;
  onSuppliersUpdated?: (suppliers: Supplier[]) => void;
  onNavigateToProductBatches?: (productId: string) => void;
  initialSuppliers?: Supplier[];
  initialSelectedDetail?: { supplier: Supplier; batches: InventoryBatch[] } | null;
  loadSuppliersImpl?: () => Promise<SuppliersListResult>;
  loadSupplierDetailImpl?: (supplierId: string) => Promise<SupplierDetailResult>;
  createSupplierImpl?: (payload: CreateSupplierPayload) => Promise<SupplierMutationResult>;
  updateSupplierImpl?: (
    supplierId: string,
    payload: UpdateSupplierPayload
  ) => Promise<SupplierMutationResult>;
  verifySupplierImpl?: (
    supplierId: string,
    payload: VerifySupplierPayload
  ) => Promise<SupplierMutationResult>;
}

const SUPPLIER_TYPE_LABELS: Record<SupplierType, string> = {
  brand_official: 'Official Brand Partner',
  authorized_distributor: 'Authorized Distributor',
  pharmacy_wholesaler: 'Pharmacy Wholesaler',
  importer: 'Licensed Importer',
  other: 'Other Verified Source',
};

const VERIFICATION_BADGE_CLASSES: Record<SupplierVerificationStatus, string> = {
  verified: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  pending_review: 'bg-sky-50 text-sky-800 border border-sky-200',
  unverified: 'bg-amber-50 text-amber-800 border border-amber-200',
  rejected: 'bg-rose-50 text-rose-700 border border-rose-200',
  inactive: 'bg-slate-100 text-slate-600 border border-slate-200',
};

const VERIFICATION_LABELS: Record<SupplierVerificationStatus, string> = {
  unverified: 'Unverified',
  pending_review: 'Pending Review',
  verified: 'Verified',
  rejected: 'Rejected',
  inactive: 'Inactive',
};

interface DocumentDraft {
  id: string;
  title: string;
  referenceNumber: string;
  url: string;
  notes: string;
}

export const SuppliersTab: React.FC<SuppliersTabProps> = ({
  products,
  searchQuery = '',
  onShowToast,
  onSuppliersUpdated,
  onNavigateToProductBatches,
  initialSuppliers,
  initialSelectedDetail,
  loadSuppliersImpl,
  loadSupplierDetailImpl,
  createSupplierImpl,
  updateSupplierImpl,
  verifySupplierImpl,
}) => {
  const [suppliers, setSuppliers] = useState<Supplier[]>(initialSuppliers ?? []);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [iamLimitation, setIamLimitation] = useState<boolean>(false);
  const [localSearch, setLocalSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | SupplierVerificationStatus>('all');
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(
    initialSelectedDetail?.supplier.id ??
      (initialSuppliers && initialSuppliers.length > 0 ? initialSuppliers[0].id : null)
  );
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailBatches, setDetailBatches] = useState<InventoryBatch[]>(
    initialSelectedDetail?.batches ?? []
  );

  // Add/Edit Supplier Modal state
  const [isFormModalOpen, setIsFormModalOpen] = useState<boolean>(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [formName, setFormName] = useState<string>('');
  const [formBusinessName, setFormBusinessName] = useState<string>('');
  const [formContactPerson, setFormContactPerson] = useState<string>('');
  const [formPhone, setFormPhone] = useState<string>('');
  const [formEmail, setFormEmail] = useState<string>('');
  const [formAddress, setFormAddress] = useState<string>('');
  const [formType, setFormType] = useState<SupplierType>('authorized_distributor');
  const [formNotes, setFormNotes] = useState<string>('');
  const [formIsActive, setFormIsActive] = useState<boolean>(true);
  const [formDocuments, setFormDocuments] = useState<DocumentDraft[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState<boolean>(false);

  // Verification transition draft state
  const [verifyDraftStatus, setVerifyDraftStatus] =
    useState<SupplierVerificationStatus>('pending_review');
  const [verifyDraftNotes, setVerifyDraftNotes] = useState<string>('');
  const [verifyDraftActive, setVerifyDraftActive] = useState<boolean>(true);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [togglingActive, setTogglingActive] = useState<boolean>(false);

  const productsById = React.useMemo(
    () => new Map<string, Product>(products.map((p) => [p.id, p])),
    [products]
  );

  const loadSuppliers = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    setIamLimitation(false);
    const loader = loadSuppliersImpl ?? (() => fetchAdminSuppliers());
    const res = await loader();
    if (res.ok) {
      setSuppliers(res.suppliers);
      onSuppliersUpdated?.(res.suppliers);
      setSelectedSupplierId((prev) =>
        prev && res.suppliers.some((s) => s.id === prev)
          ? prev
          : res.suppliers[0]?.id ?? null
      );
    } else {
      setError(res.messageEn || 'Failed to load private supplier directory.');
      setIamLimitation(Boolean(res.iamLimitation));
    }
    setLoading(false);
  }, [loadSuppliersImpl, onSuppliersUpdated]);

  const loadDetail = React.useCallback(
    async (supplierId: string) => {
      if (initialSelectedDetail && initialSelectedDetail.supplier.id === supplierId && !loadSupplierDetailImpl) {
        return;
      }
      setDetailLoading(true);
      const loader =
        loadSupplierDetailImpl ?? ((id: string) => fetchAdminSupplierDetail(id));
      const res = await loader(supplierId);
      setDetailLoading(false);
      if (res.ok && res.supplier) {
        setSuppliers((prev) =>
          prev.map((s) => (s.id === res.supplier!.id ? res.supplier! : s))
        );
        setDetailBatches(res.batches);
      }
    },
    [initialSelectedDetail, loadSupplierDetailImpl]
  );

  useEffect(() => {
    if (initialSuppliers !== undefined) return;
    if (typeof window === 'undefined') return;
    void loadSuppliers();
  }, [initialSuppliers, loadSuppliers]);

  useEffect(() => {
    if (!selectedSupplierId) {
      setDetailBatches([]);
      return;
    }
    if (initialSuppliers !== undefined && !loadSupplierDetailImpl) {
      return;
    }
    void loadDetail(selectedSupplierId);
  }, [selectedSupplierId, initialSuppliers, loadSupplierDetailImpl, loadDetail]);

  const selectedSupplier = React.useMemo(
    () => suppliers.find((s) => s.id === selectedSupplierId) ?? null,
    [suppliers, selectedSupplierId]
  );

  useEffect(() => {
    if (!selectedSupplier) return;
    const allowedNext = ALLOWED_SUPPLIER_VERIFICATION_TRANSITIONS[selectedSupplier.verificationStatus];
    setVerifyDraftStatus(allowedNext[0] ?? selectedSupplier.verificationStatus);
    setVerifyDraftNotes(selectedSupplier.verificationNotes || '');
    setVerifyDraftActive(selectedSupplier.isActive);
  }, [selectedSupplier?.id, selectedSupplier?.verificationStatus, selectedSupplier?.isActive]);

  const combinedQuery = (localSearch || searchQuery).trim().toLowerCase();

  const filteredSuppliers = React.useMemo(() => {
    return suppliers.filter((s) => {
      if (statusFilter !== 'all' && s.verificationStatus !== statusFilter) return false;
      if (activeFilter === 'active' && !s.isActive) return false;
      if (activeFilter === 'inactive' && s.isActive) return false;
      if (!combinedQuery) return true;
      return (
        s.name.toLowerCase().includes(combinedQuery) ||
        s.businessName.toLowerCase().includes(combinedQuery) ||
        s.contactPerson.toLowerCase().includes(combinedQuery) ||
        s.phone.toLowerCase().includes(combinedQuery) ||
        s.email.toLowerCase().includes(combinedQuery) ||
        s.address.toLowerCase().includes(combinedQuery)
      );
    });
  }, [suppliers, statusFilter, activeFilter, combinedQuery]);

  const openCreateModal = () => {
    setEditingSupplier(null);
    setFormName('');
    setFormBusinessName('');
    setFormContactPerson('');
    setFormPhone('');
    setFormEmail('');
    setFormAddress('');
    setFormType('authorized_distributor');
    setFormNotes('');
    setFormIsActive(true);
    setFormDocuments([]);
    setFormError(null);
    setIsFormModalOpen(true);
  };

  const openEditModal = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setFormName(supplier.name);
    setFormBusinessName(supplier.businessName);
    setFormContactPerson(supplier.contactPerson);
    setFormPhone(supplier.phone);
    setFormEmail(supplier.email);
    setFormAddress(supplier.address);
    setFormType(supplier.supplierType);
    setFormNotes(supplier.verificationNotes || '');
    setFormIsActive(supplier.isActive);
    setFormDocuments(
      (supplier.documents || []).map((d) => ({
        id: d.id,
        title: d.title,
        referenceNumber: d.referenceNumber || '',
        url: d.url || '',
        notes: d.notes || '',
      }))
    );
    setFormError(null);
    setIsFormModalOpen(true);
  };

  const handleAddDocumentRow = () => {
    setFormDocuments((prev) => [
      ...prev,
      {
        id: `doc_${Date.now()}_${prev.length + 1}`,
        title: '',
        referenceNumber: '',
        url: '',
        notes: '',
      },
    ]);
  };

  const handleUpdateDocumentRow = (
    idx: number,
    field: keyof DocumentDraft,
    value: string
  ) => {
    setFormDocuments((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveDocumentRow = (idx: number) => {
    setFormDocuments((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (formName.trim().length < 2) {
      setFormError('Supplier name is required (min 2 characters).');
      return;
    }
    if (formContactPerson.trim().length < 2) {
      setFormError('Contact person is required.');
      return;
    }
    if (formPhone.trim().length < 6) {
      setFormError('Valid supplier phone is required.');
      return;
    }
    if (formAddress.trim().length < 4) {
      setFormError('Supplier address is required.');
      return;
    }

    const cleanedDocs: Array<Omit<SupplierDocumentRef, 'uploadedBy'>> = [];
    for (let i = 0; i < formDocuments.length; i += 1) {
      const d = formDocuments[i];
      if (!d.title.trim()) {
        setFormError(`Document #${i + 1} requires a title.`);
        return;
      }
      if (d.url.trim() && !d.url.trim().startsWith('https://')) {
        setFormError(`Document #${i + 1} URL must start with https://`);
        return;
      }
      cleanedDocs.push({
        id: d.id || `doc_${i + 1}`,
        title: d.title.trim(),
        ...(d.referenceNumber.trim() ? { referenceNumber: d.referenceNumber.trim() } : {}),
        ...(d.url.trim() ? { url: d.url.trim() } : {}),
        ...(d.notes.trim() ? { notes: d.notes.trim() } : {}),
        uploadedAt: new Date().toISOString(),
      });
    }

    setSavingForm(true);

    if (editingSupplier) {
      const payload: UpdateSupplierPayload = {
        name: formName.trim(),
        businessName: formBusinessName.trim() || formName.trim(),
        contactPerson: formContactPerson.trim(),
        phone: formPhone.trim(),
        email: formEmail.trim(),
        address: formAddress.trim(),
        supplierType: formType,
        ...(formNotes.trim() ? { verificationNotes: formNotes.trim() } : { verificationNotes: '' }),
        documents: cleanedDocs,
        isActive: formIsActive,
      };
      const updater =
        updateSupplierImpl ??
        ((id: string, body: UpdateSupplierPayload) => updateAdminSupplier(id, body));
      const res = await updater(editingSupplier.id, payload);
      setSavingForm(false);
      if (!res.ok || !res.supplier) {
        setFormError(res.messageEn || 'Could not update supplier.');
        return;
      }
      const nextList = suppliers.map((s) => (s.id === res.supplier!.id ? res.supplier! : s));
      setSuppliers(nextList);
      onSuppliersUpdated?.(nextList);
      setIsFormModalOpen(false);
      onShowToast(`Updated supplier ${res.supplier.name}.`);
      return;
    }

    const payload: CreateSupplierPayload = {
      name: formName.trim(),
      businessName: formBusinessName.trim() || formName.trim(),
      contactPerson: formContactPerson.trim(),
      phone: formPhone.trim(),
      email: formEmail.trim(),
      address: formAddress.trim(),
      supplierType: formType,
      ...(formNotes.trim() ? { verificationNotes: formNotes.trim() } : {}),
      documents: cleanedDocs,
      isActive: formIsActive,
    };

    const creator = createSupplierImpl ?? ((body: CreateSupplierPayload) => createAdminSupplier(body));
    const res = await creator(payload);
    setSavingForm(false);
    if (!res.ok || !res.supplier) {
      setFormError(res.messageEn || 'Could not create supplier.');
      return;
    }

    const nextList = [res.supplier, ...suppliers];
    setSuppliers(nextList);
    onSuppliersUpdated?.(nextList);
    setSelectedSupplierId(res.supplier.id);
    setIsFormModalOpen(false);
    onShowToast(`Added supplier ${res.supplier.name} (starts Unverified).`);
  };

  const handleVerifyTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier) return;
    setVerifying(true);
    const verifier =
      verifySupplierImpl ??
      ((id: string, body: VerifySupplierPayload) => verifyAdminSupplier(id, body));
    const res = await verifier(selectedSupplier.id, {
      verificationStatus: verifyDraftStatus,
      ...(verifyDraftNotes.trim() ? { verificationNotes: verifyDraftNotes.trim() } : {}),
      isActive: verifyDraftActive,
    });
    setVerifying(false);
    if (!res.ok || !res.supplier) {
      onShowToast(res.messageEn || 'Could not update supplier verification status.');
      return;
    }
    const nextList = suppliers.map((s) => (s.id === res.supplier!.id ? res.supplier! : s));
    setSuppliers(nextList);
    onSuppliersUpdated?.(nextList);
    onShowToast(
      `Supplier ${res.supplier.name} marked ${VERIFICATION_LABELS[res.supplier.verificationStatus]}.`
    );
  };

  const handleToggleActive = async (supplier: Supplier) => {
    setTogglingActive(true);
    const updater =
      updateSupplierImpl ??
      ((id: string, body: UpdateSupplierPayload) => updateAdminSupplier(id, body));
    const res = await updater(supplier.id, { isActive: !supplier.isActive });
    setTogglingActive(false);
    if (!res.ok || !res.supplier) {
      onShowToast(res.messageEn || 'Could not toggle supplier active status.');
      return;
    }
    const nextList = suppliers.map((s) => (s.id === res.supplier!.id ? res.supplier! : s));
    setSuppliers(nextList);
    onSuppliersUpdated?.(nextList);
    onShowToast(
      `Supplier ${res.supplier.name} ${res.supplier.isActive ? 'activated' : 'deactivated'}.`
    );
  };

  const verifiedActiveCount = suppliers.filter(
    (s) => s.verificationStatus === 'verified' && s.isActive
  ).length;
  const pendingOrUnverifiedCount = suppliers.filter(
    (s) => s.verificationStatus === 'unverified' || s.verificationStatus === 'pending_review'
  ).length;
  const inactiveOrRejectedCount = suppliers.filter(
    (s) => !s.isActive || s.verificationStatus === 'rejected' || s.verificationStatus === 'inactive'
  ).length;

  const allowedTransitions = selectedSupplier
    ? ALLOWED_SUPPLIER_VERIFICATION_TRANSITIONS[selectedSupplier.verificationStatus]
    : [];

  return (
    <div className="p-4 sm:p-8 space-y-6" data-testid="admin-suppliers-panel">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-serif-brand text-slate-900">
            Suppliers & Verification
          </h1>
          <p className="text-xs text-slate-500">
            Authorized sourcing records, compliance verification, and supplier traceability for ZAWQ inventory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSuppliers()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            data-testid="add-supplier-btn"
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Supplier</span>
          </button>
        </div>
      </div>

      {/* Private Access Safeguard Banner */}
      <div className="p-3.5 rounded-2xl bg-slate-900 text-slate-100 text-xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span>
            <strong>Private Admin Directory:</strong> Supplier contacts, invoices, and verification documents are restricted to verified administrators and never exposed in storefront APIs.
          </span>
        </div>
        <span className="text-[11px] text-amber-300 font-semibold">
          New suppliers default to Unverified
        </span>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <span className="text-[11px] text-slate-500">Total Suppliers</span>
          <div className="text-2xl font-bold font-mono text-slate-900 mt-1">{suppliers.length}</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/30">
          <span className="text-[11px] text-emerald-700 font-semibold">Verified &amp; Active</span>
          <div className="text-2xl font-bold font-mono text-emerald-800 mt-1">
            {verifiedActiveCount}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/30">
          <span className="text-[11px] text-amber-800 font-semibold">Unverified / Pending</span>
          <div className="text-2xl font-bold font-mono text-amber-900 mt-1">
            {pendingOrUnverifiedCount}
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <span className="text-[11px] text-slate-500">Inactive / Rejected</span>
          <div className="text-2xl font-bold font-mono text-slate-700 mt-1">
            {inactiveOrRejectedCount}
          </div>
        </div>
      </div>

      {/* Filters Row */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search supplier name, contact, phone, address..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <select
            aria-label="Filter by verification status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | SupplierVerificationStatus)}
            className="py-1.5 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
          >
            <option value="all">All Verification Statuses</option>
            {SUPPLIER_VERIFICATION_STATUSES.map((st) => (
              <option key={st} value={st}>
                {VERIFICATION_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by active status"
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="py-1.5 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
          >
            <option value="all">Active &amp; Inactive</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive Only</option>
          </select>
        </div>

        <span className="text-slate-400 text-xs">{filteredSuppliers.length} suppliers shown</span>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="space-y-1">
              <div className="font-bold">{error}</div>
              {iamLimitation && (
                <div className="text-[11px] text-rose-700">
                  Firestore Admin IAM permissions (roles/datastore.user) are unavailable in this runtime.
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadSuppliers()}
            className="px-3.5 py-1.5 rounded-xl bg-rose-700 text-white font-bold cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
          <span>Loading supplier directory...</span>
        </div>
      ) : filteredSuppliers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800">No Matching Suppliers</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {suppliers.length === 0
              ? 'Add an authorized distributor, brand partner, or pharmacy wholesaler before receiving physical inventory batches.'
              : 'No suppliers match your current filter criteria.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Suppliers List */}
          <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Verification</th>
                    <th className="py-3 px-4">Active</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSuppliers.map((sup) => {
                    const isSelected = selectedSupplier?.id === sup.id;
                    return (
                      <tr
                        key={sup.id}
                        onClick={() => setSelectedSupplierId(sup.id)}
                        data-testid={`supplier-row-${sup.id}`}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{sup.name}</div>
                          <div className="text-[10px] text-slate-500">{sup.businessName}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600 text-[11px]">
                          {SUPPLIER_TYPE_LABELS[sup.supplierType]}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800">{sup.contactPerson}</div>
                          <div className="text-[10px] font-mono text-slate-500">{sup.phone}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${
                              VERIFICATION_BADGE_CLASSES[sup.verificationStatus]
                            }`}
                          >
                            {VERIFICATION_LABELS[sup.verificationStatus]}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              sup.isActive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {sup.isActive ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(sup);
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                            title="Edit supplier"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Supplier Detail & Verification Panel */}
          {selectedSupplier && (
            <div
              data-testid="supplier-detail-panel"
              className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 text-xs min-w-0"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                    {SUPPLIER_TYPE_LABELS[selectedSupplier.supplierType]}
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{selectedSupplier.name}</h3>
                  <div className="text-[11px] text-slate-500">{selectedSupplier.businessName}</div>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                      VERIFICATION_BADGE_CLASSES[selectedSupplier.verificationStatus]
                    }`}
                  >
                    {VERIFICATION_LABELS[selectedSupplier.verificationStatus]}
                  </span>
                </div>
              </div>

              {/* Contact Details */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                <div className="font-bold text-slate-900">
                  Contact: {selectedSupplier.contactPerson}
                </div>
                <div className="flex items-center gap-1.5 font-mono text-slate-700">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>{selectedSupplier.phone}</span>
                </div>
                {selectedSupplier.email && (
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    <span>{selectedSupplier.email}</span>
                  </div>
                )}
                <div className="flex items-start gap-1.5 text-slate-600">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{selectedSupplier.address}</span>
                </div>
                {selectedSupplier.verificationNotes && (
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                    <strong>Notes:</strong> {selectedSupplier.verificationNotes}
                  </div>
                )}
              </div>

              {/* Quick Edit & Activation */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(selectedSupplier)}
                  className="flex-1 py-2 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit Profile &amp; Docs</span>
                </button>
                <button
                  type="button"
                  disabled={togglingActive}
                  onClick={() => void handleToggleActive(selectedSupplier)}
                  className={`py-2 px-3 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    selectedSupplier.isActive
                      ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  <span>{selectedSupplier.isActive ? 'Deactivate' : 'Activate'}</span>
                </button>
              </div>

              {/* Verification Workflow */}
              <form
                onSubmit={handleVerifyTransition}
                className="p-3.5 rounded-xl border border-slate-200 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 flex items-center gap-1.5">
                    {selectedSupplier.verificationStatus === 'verified' ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-amber-600" />
                    )}
                    <span>Verification Review</span>
                  </span>
                  {selectedSupplier.verifiedAt && (
                    <span className="text-[10px] font-mono text-slate-400">
                      Verified {selectedSupplier.verifiedAt.slice(0, 10)}
                    </span>
                  )}
                </div>

                {allowedTransitions.length > 0 ? (
                  <>
                    <select
                      aria-label="Next Supplier Verification Status"
                      data-testid="supplier-verify-select"
                      value={verifyDraftStatus}
                      onChange={(e) =>
                        setVerifyDraftStatus(e.target.value as SupplierVerificationStatus)
                      }
                      className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white cursor-pointer"
                    >
                      {allowedTransitions.map((st) => (
                        <option key={st} value={st}>
                          Transition to: {VERIFICATION_LABELS[st]}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={verifyDraftNotes}
                      onChange={(e) => setVerifyDraftNotes(e.target.value)}
                      placeholder="Verification evidence / commercial registration notes..."
                      className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 text-[11px]"
                    />

                    <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700">
                      <input
                        type="checkbox"
                        checked={verifyDraftActive}
                        onChange={(e) => setVerifyDraftActive(e.target.checked)}
                        className="rounded text-[#D4AF37]"
                      />
                      <span>Keep supplier active for batch allocation</span>
                    </label>

                    <button
                      type="submit"
                      disabled={verifying}
                      data-testid="supplier-verify-submit-btn"
                      className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50"
                    >
                      {verifying ? 'Updating Verification...' : 'Update Verification Status'}
                    </button>
                  </>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    No transitions available from current state.
                  </p>
                )}
              </form>

              {/* Supporting Documents */}
              <div className="space-y-2">
                <div className="font-bold text-slate-800 uppercase text-[10px] tracking-wider flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>Compliance Documents ({selectedSupplier.documents.length})</span>
                </div>
                {selectedSupplier.documents.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    No compliance certificates or distributor letters attached yet.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {selectedSupplier.documents.map((d) => (
                      <li
                        key={d.id}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{d.title}</div>
                          {d.referenceNumber && (
                            <div className="text-[10px] font-mono text-slate-500">
                              Ref: {d.referenceNumber}
                            </div>
                          )}
                          {d.notes && (
                            <div className="text-[10px] text-slate-500">{d.notes}</div>
                          )}
                        </div>
                        {d.url && (
                          <a
                            href={d.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 text-slate-500 hover:text-slate-900 shrink-0"
                            title="Open document URL"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Linked Inventory Batches */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="font-bold text-slate-800 uppercase text-[10px] tracking-wider flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Package className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Associated Batches ({detailBatches.length})</span>
                  </span>
                  {detailLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-400" />}
                </div>
                {detailBatches.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    No stock batches received from this supplier yet.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {detailBatches.map((b) => {
                      const prod = productsById.get(b.productId);
                      return (
                        <div
                          key={b.id}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">
                              {prod ? `${prod.brand} — ${prod.name}` : b.productId}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              Batch {b.batchNumber} · Avail {b.quantityAvailable} · Res{' '}
                              {b.quantityReserved} · Exp {b.expiryDate || 'N/A'}
                            </div>
                          </div>
                          {onNavigateToProductBatches && (
                            <button
                              type="button"
                              onClick={() => onNavigateToProductBatches(b.productId)}
                              className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 shrink-0 cursor-pointer"
                            >
                              View
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ADD / EDIT SUPPLIER MODAL */}
      {isFormModalOpen && (
        <div
          onClick={() => setIsFormModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white rounded-3xl border border-slate-200 shadow-2xl p-5 sm:p-6 max-h-[92vh] overflow-y-auto space-y-4 text-xs"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold font-serif-brand text-slate-900">
                {editingSupplier ? `Edit Supplier: ${editingSupplier.name}` : 'Add New Supplier'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormModalOpen(false)}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Supplier Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Cairo Derma Pharma Dist."
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Registered Business Name
                  </label>
                  <input
                    type="text"
                    value={formBusinessName}
                    onChange={(e) => setFormBusinessName(e.target.value)}
                    placeholder="Legal entity name"
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Contact Person <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formContactPerson}
                    onChange={(e) => setFormContactPerson(e.target.value)}
                    placeholder="Dr. Ahmed Hassan"
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Supplier Type <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as SupplierType)}
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer"
                  >
                    {SUPPLIER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {SUPPLIER_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Phone <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="+20 100 000 0000"
                    className="w-full py-2 px-3 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="orders@distributor.eg"
                    className="w-full py-2 px-3 rounded-xl border border-slate-200"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Warehouse / Office Address <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Street, District, Governorate"
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Internal Compliance Notes
                </label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Distributor license number, cold-chain notes, or contract reference..."
                  className="w-full py-2 px-3 rounded-xl border border-slate-200"
                />
              </div>

              {/* Documents */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">
                    Supporting Documents &amp; Invoice References
                  </span>
                  <button
                    type="button"
                    onClick={handleAddDocumentRow}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold text-[11px] cursor-pointer"
                  >
                    + Add Doc
                  </button>
                </div>

                {formDocuments.map((d, idx) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={d.title}
                        onChange={(e) => handleUpdateDocumentRow(idx, 'title', e.target.value)}
                        placeholder="Doc title (e.g. EDA Permit)"
                        className="py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white"
                      />
                      <input
                        type="text"
                        value={d.referenceNumber}
                        onChange={(e) =>
                          handleUpdateDocumentRow(idx, 'referenceNumber', e.target.value)
                        }
                        placeholder="Ref / Invoice #"
                        className="py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white font-mono"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        value={d.url}
                        onChange={(e) => handleUpdateDocumentRow(idx, 'url', e.target.value)}
                        placeholder="https://... (optional verification link)"
                        className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveDocumentRow(idx)}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-600 font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-semibold">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="rounded text-[#D4AF37]"
                />
                <span>Mark supplier record active</span>
              </label>

              {!editingSupplier && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Created suppliers always start as <strong>Unverified</strong> and require explicit review before batches can be allocated to COD orders.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingForm
                    ? 'Saving...'
                    : editingSupplier
                    ? 'Save Supplier Changes'
                    : 'Create Supplier'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

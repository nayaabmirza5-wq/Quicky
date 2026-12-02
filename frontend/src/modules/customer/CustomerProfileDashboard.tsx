import { useState, useEffect, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api';
import type { User, Order, CustomerBankAccount } from '../../types';
import { AddressBook, type ServiceLocality } from '../../AddressBook';
import {
  Package,
  MapPin,
  CreditCard,
  ShoppingBag,
  Sparkles,
  ChevronDown,
  Edit3,
  Phone,
  X,
  Check,
  Building2,
  ArrowRight,
  LogOut,
} from 'lucide-react';

interface CustomerProfileDashboardProps {
  user: User;
  reloadUser: () => Promise<void>;
  onSignOut?: () => Promise<void>;
}

function formatInr(paise?: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((paise ?? 0) / 100);
}

function maskAccountNumber(acc: string): string {
  if (!acc || acc.length <= 4) return acc || '';
  return `•••• ${acc.slice(-4)}`;
}

export function CustomerProfileDashboard({
  user,
  reloadUser,
  onSignOut,
}: CustomerProfileDashboardProps): ReactNode {
  const navigate = useNavigate();

  // The ONE main dropdown toggle
  const [isExpanded, setIsExpanded] = useState(true);

  // Modals for editing (kept out of the main card to avoid multiple dropdowns)
  const [modalOpen, setModalOpen] = useState<'address' | 'bank' | null>(null);

  // Data
  const [latestOrder, setLatestOrder] = useState<Order | null>(null);
  const [totalOrders, setTotalOrders] = useState(0);
  const [bankAccount, setBankAccount] = useState<CustomerBankAccount | null>(user.bankAccount || null);
  const [serviceLocalities, setServiceLocalities] = useState<ServiceLocality[]>([]);

  // Name edit inline
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(user.name || '');
  const [savingName, setSavingName] = useState(false);

  // Bank Form State
  const [accountHolderName, setAccountHolderName] = useState(user.bankAccount?.accountHolderName || user.name || '');
  const [accountNumber, setAccountNumber] = useState(user.bankAccount?.accountNumber || '');
  const [ifscCode, setIfscCode] = useState(user.bankAccount?.ifscCode || '');
  const [bankName, setBankName] = useState(user.bankAccount?.bankName || '');
  const [upiId, setUpiId] = useState(user.bankAccount?.upiId || '');
  const [savingBank, setSavingBank] = useState(false);
  const [bankError, setBankError] = useState('');

  useEffect(() => {
    setNameInput(user.name || '');
  }, [user.name]);

  useEffect(() => {
    let mounted = true;
    api.myOrders(1, 1)
      .then((res) => {
        if (mounted) {
          setLatestOrder(res.data?.[0] || null);
          setTotalOrders(res.pagination?.total ?? res.data?.length ?? 0);
        }
      })
      .catch(() => {});

    api.serviceArea()
      .then((data) => {
        if (mounted && data?.serviceableLocalities) {
          setServiceLocalities(data.serviceableLocalities);
        }
      })
      .catch(() => {});

    api.getCustomerBankAccount()
      .then((res) => {
        if (mounted && res.bankAccount?.accountNumber) {
          setBankAccount(res.bankAccount);
          setAccountHolderName(res.bankAccount.accountHolderName);
          setAccountNumber(res.bankAccount.accountNumber);
          setIfscCode(res.bankAccount.ifscCode);
          setBankName(res.bankAccount.bankName);
          setUpiId(res.bankAccount.upiId || '');
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [user.id]);

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    setSavingName(true);
    try {
      await api.updateMe({ name: nameInput.trim() });
      await reloadUser();
      setIsEditingName(false);
    } catch {
      // Ignore
    } finally {
      setSavingName(false);
    }
  };

  const handleSaveBank = async (e: FormEvent) => {
    e.preventDefault();
    setBankError('');
    if (!accountHolderName.trim() || !accountNumber.trim() || !ifscCode.trim() || !bankName.trim()) {
      setBankError('Please enter Account Holder, Bank Name, Account Number, and IFSC.');
      return;
    }
    setSavingBank(true);
    try {
      const res = await api.upsertCustomerBankAccount({
        accountHolderName: accountHolderName.trim(),
        accountNumber: accountNumber.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
        bankName: bankName.trim(),
        upiId: upiId.trim() || undefined,
      });
      setBankAccount(res.bankAccount);
      await reloadUser();
      setModalOpen(null);
    } catch (err) {
      setBankError(err instanceof Error ? err.message : 'Could not save bank details.');
    } finally {
      setSavingBank(false);
    }
  };

  const handleSignOut = async () => {
    if (onSignOut) {
      await onSignOut();
      navigate('/');
    } else {
      await api.logout();
      navigate('/');
    }
  };

  const primaryAddress = user.savedAddresses?.find((a) => a.isDefault) || user.savedAddresses?.[0];
  const userInitial = (user.name?.trim() ? user.name.trim().charAt(0) : 'U').toUpperCase();

  return (
    <div className="w-full max-w-lg mx-auto px-4 py-8 space-y-4 antialiased">
      {/* 1. CRISP & CUTE ALL-IN-ONE CARD */}
      <div className="bg-white rounded-3xl border border-purple-100 shadow-md p-6 space-y-5 transition-all">
        {/* Profile Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            {/* Cute Avatar */}
            <div className="relative">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 via-rose-300 to-purple-400 p-0.5 shadow-sm">
                <div className="w-full h-full rounded-[14px] bg-[#3B1242] flex items-center justify-center text-amber-200 font-serif text-2xl font-bold">
                  {userInitial}
                </div>
              </div>
              <span className="absolute -bottom-1 -right-1 text-xs bg-white rounded-full shadow-sm p-0.5" title="Verified Member">
                ✨
              </span>
            </div>

            {/* Name & Phone */}
            <div className="min-w-0">
              {isEditingName ? (
                <form onSubmit={handleSaveName} className="flex items-center gap-1.5 mt-0.5">
                  <input
                    type="text"
                    maxLength={60}
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="px-2.5 py-1 text-xs rounded-lg border border-purple-300 focus:outline-none focus:ring-1 focus:ring-purple-700 w-32"
                    placeholder="Your name"
                    autoFocus
                  />
                  <button
                    type="submit"
                    disabled={savingName}
                    className="p-1 rounded-md bg-purple-900 text-white text-xs hover:bg-purple-950"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingName(false);
                      setNameInput(user.name || '');
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-1.5">
                  <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                    {user.name || 'User'}
                  </h1>
                  <button
                    onClick={() => setIsEditingName(true)}
                    className="text-slate-400 hover:text-purple-900 transition-colors p-0.5"
                    title="Edit Name"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <p className="text-xs text-slate-500 font-mono">
                {user.phone || 'Phone verified'}
              </p>
            </div>
          </div>

          {/* THE SINGLE DROP-DOWN BUTTON */}
          <button
            onClick={() => setIsExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-purple-50 hover:bg-purple-100 text-purple-900 text-xs font-bold transition-all border border-purple-200/60 shrink-0"
          >
            <span>{isExpanded ? 'Hide details' : 'View details'}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* THE SINGLE EXPANDABLE CONTENT (All info in one clean place) */}
        {isExpanded && (
          <div className="pt-4 border-t border-purple-50 space-y-3.5 text-xs">
            {/* Section A: Delivery Address Mini-Card */}
            <div className="p-3.5 rounded-2xl bg-amber-50/50 border border-amber-100/80 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-3.5 h-3.5" />
                </div>
                <div className="space-y-0.5">
                  <span className="font-bold text-slate-800 text-xs block">Delivery Address</span>
                  {primaryAddress ? (
                    <p className="text-slate-600 text-[11px] leading-relaxed">
                      {primaryAddress.addressLine1}, {primaryAddress.locality}, {primaryAddress.city} - {primaryAddress.postalCode}
                    </p>
                  ) : (
                    <p className="text-slate-400 text-[11px]">No address saved yet</p>
                  )}
                </div>
              </div>
              <button
                onClick={() => setModalOpen('address')}
                className="text-[11px] font-bold text-amber-800 hover:underline shrink-0"
              >
                {primaryAddress ? 'Change' : '+ Add'}
              </button>
            </div>

            {/* Section B: Payment & Refund Bank Mini-Card */}
            <div className="p-3.5 rounded-2xl bg-emerald-50/50 border border-emerald-100/80 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 mt-0.5">
                  <CreditCard className="w-3.5 h-3.5" />
                </div>
                <div className="space-y-0.5">
                  <span className="font-bold text-slate-800 text-xs block">Refund Method (Bank/UPI)</span>
                  {bankAccount?.accountNumber ? (
                    <p className="text-slate-600 text-[11px]">
                      {bankAccount.bankName} ({maskAccountNumber(bankAccount.accountNumber)})
                      {bankAccount.upiId ? ` · ${bankAccount.upiId}` : ''}
                    </p>
                  ) : (
                    <p className="text-slate-400 text-[11px]">Add account for instant order refunds</p>
                  )}
                </div>
              </div>
              <button
                onClick={() => setModalOpen('bank')}
                className="text-[11px] font-bold text-emerald-800 hover:underline shrink-0"
              >
                {bankAccount?.accountNumber ? 'Change' : '+ Add'}
              </button>
            </div>

            {/* Section C: Latest Order Mini-Card */}
            <div className="p-3.5 rounded-2xl bg-purple-50/50 border border-purple-100/80 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-purple-100 text-purple-800 flex items-center justify-center shrink-0 mt-0.5">
                  <Package className="w-3.5 h-3.5" />
                </div>
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-slate-800 text-xs truncate">
                      {latestOrder ? latestOrder.items.map((i) => i.productName).join(', ') : 'No orders yet'}
                    </span>
                    {latestOrder && (
                      <span className="px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-purple-200/80 text-purple-900 uppercase">
                        {latestOrder.fulfilmentStatus}
                      </span>
                    )}
                  </div>
                  {latestOrder ? (
                    <p className="text-slate-500 text-[11px]">
                      Total: <strong className="text-slate-800 font-serif">{formatInr(latestOrder.totalPaise)}</strong> · {totalOrders} total purchases
                    </p>
                  ) : (
                    <p className="text-slate-400 text-[11px]">Discover handmade pieces from Damoh</p>
                  )}
                </div>
              </div>
              <Link
                to="/orders"
                className="text-[11px] font-bold text-purple-800 hover:underline shrink-0 flex items-center gap-0.5 mt-0.5"
              >
                <span>Orders</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {/* Quick Helper Chips */}
            <div className="flex items-center justify-between pt-1 px-1 text-[11px] text-slate-500">
              <Link to="/cart" className="hover:text-purple-900 flex items-center gap-1">
                <ShoppingBag className="w-3.5 h-3.5 text-rose-500" />
                <span>Your Bag</span>
              </Link>
              <div className="flex items-center gap-1">
                <Phone className="w-3 h-3 text-purple-700" />
                <span>Support: +91 91111 78530</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 2. CUTE BOTTOM ACTIONS */}
      <div className="flex items-center justify-center gap-3">
        <Link
          to="/shop"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-900 text-white text-xs font-bold hover:bg-purple-950 shadow-sm transition-all"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
          <span>Explore Handmade Finds</span>
        </Link>

        <button
          onClick={() => void handleSignOut()}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* MODAL 1: ADDRESS BOOK (Clean pop-up dialog, no page dropdown clutter) */}
      {modalOpen === 'address' && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-amber-600" />
                <h3 className="font-bold text-sm text-slate-900">Manage Delivery Address</h3>
              </div>
              <button
                onClick={() => setModalOpen(null)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <AddressBook
              addresses={user.savedAddresses ?? []}
              serviceLocalities={serviceLocalities}
              customerName={user.name ?? ''}
              customerPhone={user.phone ?? ''}
              onChanged={reloadUser}
            />
          </div>
        </div>
      )}

      {/* MODAL 2: BANK / UPI DETAILS (Clean pop-up dialog) */}
      {modalOpen === 'bank' && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900">Refund Bank / UPI Details</h3>
              </div>
              <button
                onClick={() => {
                  setModalOpen(null);
                  setBankError('');
                }}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBank} className="space-y-3 text-xs">
              {bankError && <p className="text-rose-600 font-medium">{bankError}</p>}

              <div>
                <label className="font-bold text-slate-700 block mb-1">Account Holder Name *</label>
                <input
                  type="text"
                  maxLength={120}
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  placeholder="As in bank passbook"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:border-purple-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Bank Name *</label>
                <input
                  type="text"
                  maxLength={120}
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. State Bank of India, HDFC"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:border-purple-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Account Number *</label>
                <input
                  type="text"
                  maxLength={32}
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="Account number"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono focus:outline-none focus:border-purple-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">IFSC Code *</label>
                <input
                  type="text"
                  maxLength={20}
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  placeholder="e.g. SBIN0000364"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono uppercase focus:outline-none focus:border-purple-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">UPI ID (Optional)</label>
                <input
                  type="text"
                  maxLength={120}
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="e.g. mobile@upi"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono focus:outline-none focus:border-purple-800"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 font-medium hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBank}
                  className="px-4 py-1.5 rounded-lg bg-purple-900 text-white font-bold hover:bg-purple-950 disabled:opacity-50"
                >
                  {savingBank ? 'Saving…' : 'Save Details'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

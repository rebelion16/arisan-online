import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    ArrowLeft, Settings, Wallet, Calendar,
    Clock, CheckCircle, AlertCircle, Crown,
    Share2, Copy, Phone, Plus, Trash2, Check,
    ChevronUp, ChevronDown, X, Upload, Download,
    MessageCircle, Send, UserPlus, Image as ImageIcon,
    Building2, Smartphone, CreditCard, Users, Target, FileText
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useArisan } from '../context/ArisanContext';
import { useToast } from '../context/ToastContext';
import SettingsModal from '../components/SettingsModal';
import ConfirmModal from '../components/ConfirmModal';
import type { ArisanDetailTab, MemberRole, Payment, PaymentAccountType } from '../types';
import { formatCurrency, formatDate, formatShortDate } from '../data/mockData';
import { calculateLatePenalty, compressImageToDataUrl, exportArisanCsv } from '../utils/arisanHelpers';

const ArisanDetail: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const { user } = useAuth();
    const {
        getArisanById, getPaymentsByRound, getRoundHistory,
        submitPayment, approvePayment, rejectPayment, disburseRound,
        addPaymentAccount, removePaymentAccount, updateMemberOrder,
        deleteArisan, updateArisan, updateSettings, removeMember,
        addMemberManually, updateMemberRole, randomDrawOrder, startNewRound
    } = useArisan();
    const { showToast } = useToast();

    const [activeTab, setActiveTab] = useState<ArisanDetailTab>('ringkasan');
    const [copied, setCopied] = useState(false);
    const [showAddAccount, setShowAddAccount] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [newAccount, setNewAccount] = useState({ type: 'bank' as PaymentAccountType, bankName: '', accountNumber: '', accountHolder: '' });

    // Payment submission state
    const [selectedAccountId, setSelectedAccountId] = useState('');
    const [paymentNote, setPaymentNote] = useState('');
    const [proofDataUrl, setProofDataUrl] = useState('');
    const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);

    // Reject & Proof Preview modals
    const [rejectTarget, setRejectTarget] = useState<{ memberId: string; memberName: string } | null>(null);
    const [rejectReason, setRejectReason] = useState('');
    const [previewProofUrl, setPreviewProofUrl] = useState<string | null>(null);

    // Disbursement confirm
    const [showDisburseConfirm, setShowDisburseConfirm] = useState(false);

    // Manual add member state
    const [showAddMember, setShowAddMember] = useState(false);
    const [manualMember, setManualMember] = useState({
        name: '',
        phone: '',
        role: 'anggota' as MemberRole,
        contributionAmount: '',
    });

    const arisan = id ? getArisanById(id) : undefined;
    const payments = arisan ? getPaymentsByRound(arisan.id, arisan.currentRound) : [];
    const rounds = arisan ? getRoundHistory(arisan.id) : [];

    // Client-side overdue check - compares current date with due date
    const isPaymentOverdue = (() => {
        if (!arisan?.dueDate) return false;
        const dueDate = arisan.dueDate instanceof Date
            ? arisan.dueDate
            : (arisan.dueDate as { toDate: () => Date }).toDate();
        return new Date() > dueDate;
    })();

    // Helper to check if a specific payment should show as overdue
    const checkOverdueStatus = (payment: Payment): boolean => {
        if (payment.status !== 'pending') return false;
        return isPaymentOverdue;
    };

    useEffect(() => {
        if (!arisan) {
            navigate('/dashboard');
        }
    }, [arisan, navigate]);

    if (!arisan) return null;

    const currentMember = arisan.members.find(m => m.userId === user?.id);
    // Match payment by id OR name (legacy data uses name as memberId)
    const currentPayment = payments.find(p =>
        p.memberId === currentMember?.id || p.memberId === currentMember?.name
    );
    const isAdmin = arisan.createdBy === user?.id || currentMember?.role === 'ketua';
    const canManagePayments = isAdmin || currentMember?.role === 'bendahara';
    const currentWinner = arisan.members.find(m => m.turnOrder === arisan.currentRound);
    const currentRoundObj = rounds.find(r => r.roundNumber === arisan.currentRound);
    const penaltyInfo = currentMember
        ? calculateLatePenalty(arisan, currentMember.contributionAmount)
        : { daysLate: 0, penaltyAmount: 0 };

    const paidCount = payments.filter(p => p.status === 'paid' || p.status === 'approved').length;
    const submittedCount = payments.filter(p => p.status === 'submitted').length;
    const pendingCount = payments.filter(p => p.status === 'pending').length;
    // Count overdue: either status is 'overdue' OR pending but past due date (client-side check)
    const overdueCount = payments.filter(p => p.status === 'overdue' || checkOverdueStatus(p)).length;

    const handleCopyLink = () => {
        const link = `${window.location.origin}/join/${arisan.inviteCode}`;
        navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleShareWhatsApp = () => {
        const link = `${window.location.origin}/join/${arisan.inviteCode}`;
        const text = `Hai! Yuk gabung arisan *${arisan.name}*!\n\n💰 Nominal: ${formatCurrency(arisan.nominal)}\n📅 Periode: ${arisan.period === 'mingguan' ? 'Mingguan' : 'Bulanan'}\n👥 Anggota: ${arisan.members.length}/${arisan.totalMembers}\n\nKlik untuk gabung:\n${link}`;
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    };

    const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const compressed = await compressImageToDataUrl(file);
            setProofDataUrl(compressed);
            showToast('Bukti transfer siap dikirim', 'success');
        } catch {
            showToast('Gagal memproses gambar bukti transfer', 'error');
        }
    };

    const handleConfirmPayment = async () => {
        if (!currentMember) return;
        setIsSubmittingPayment(true);
        const ok = await submitPayment(arisan.id, currentMember.id, arisan.currentRound, {
            paymentAccountId: selectedAccountId || arisan.paymentAccounts.find(a => a.isActive)?.id,
            note: paymentNote.trim() || undefined,
            proofDataUrl: proofDataUrl || undefined,
            penaltyAmount: penaltyInfo.penaltyAmount > 0 ? penaltyInfo.penaltyAmount : undefined,
        });
        setIsSubmittingPayment(false);
        if (ok) {
            setPaymentNote('');
            setProofDataUrl('');
            showToast('Konfirmasi setoran berhasil dikirim!', 'success');
        } else {
            showToast('Gagal mengirim konfirmasi setoran', 'error');
        }
    };

    const handleApprovePayment = async (memberId: string) => {
        const ok = await approvePayment(arisan.id, memberId, arisan.currentRound);
        if (ok) showToast('Pembayaran disetujui!', 'success');
    };

    const handleRejectPayment = async () => {
        if (!rejectTarget) return;
        const reason = rejectReason.trim() || 'Bukti transfer belum sesuai';
        const ok = await rejectPayment(arisan.id, rejectTarget.memberId, arisan.currentRound, reason);
        setRejectTarget(null);
        setRejectReason('');
        if (ok) showToast('Pembayaran ditolak', 'warning');
    };

    const handleDisburseRound = async () => {
        setShowDisburseConfirm(false);
        const ok = await disburseRound(arisan.id, arisan.currentRound);
        if (ok) showToast('Pencairan dana ke pemenang berhasil dicatat!', 'success');
    };

    const handleAddManualMember = async () => {
        if (!manualMember.name.trim()) {
            showToast('Nama anggota wajib diisi', 'error');
            return;
        }
        const takenTurns = new Set(arisan.members.map(m => m.turnOrder));
        let nextTurn = 1;
        while (takenTurns.has(nextTurn)) nextTurn++;

        const ok = await addMemberManually(arisan.id, {
            name: manualMember.name.trim(),
            phone: manualMember.phone.trim(),
            role: manualMember.role,
            turnOrder: nextTurn,
            contributionAmount: parseInt(manualMember.contributionAmount) || arisan.nominal,
            status: 'active',
        });

        if (ok) {
            setManualMember({ name: '', phone: '', role: 'anggota', contributionAmount: '' });
            setShowAddMember(false);
            showToast('Anggota berhasil ditambahkan', 'success');
        } else {
            showToast('Gagal menambahkan anggota (slot penuh)', 'error');
        }
    };

    const handleRemindWhatsApp = (memberName: string, phone: string, amount: number) => {
        let cleanPhone = phone.replace(/\D/g, '');
        if (cleanPhone.startsWith('0')) cleanPhone = `62${cleanPhone.slice(1)}`;
        const dueStr = arisan.dueDate ? formatShortDate(arisan.dueDate) : '-';
        const text = `Hai ${memberName}, pengingat setoran arisan *${arisan.name}* putaran ke-${arisan.currentRound} sebesar *${formatCurrency(amount)}* (batas bayar: ${dueStr}). Terima kasih! 🙏`;
        window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
    };

    const handleAddAccount = () => {
        if (newAccount.bankName && newAccount.accountNumber && newAccount.accountHolder) {
            addPaymentAccount(arisan.id, { ...newAccount, isActive: true });
            setNewAccount({ type: 'bank', bankName: '', accountNumber: '', accountHolder: '' });
            setShowAddAccount(false);
        }
    };

    const getPaymentStatusBadge = (payment: Payment) => {
        switch (payment.status) {
            case 'paid':
            case 'approved':
                return <span className="badge badge-success"><CheckCircle size={12} /> Lunas</span>;
            case 'submitted':
                return <span className="badge badge-info" style={{ background: 'rgba(59, 130, 246, 0.2)', color: '#3b82f6' }}><Clock size={12} /> Menunggu</span>;
            case 'pending':
                // Client-side check: show as overdue if past due date
                if (checkOverdueStatus(payment)) {
                    return <span className="badge badge-error"><AlertCircle size={12} /> Telat</span>;
                }
                return <span className="badge badge-warning"><Clock size={12} /> Belum</span>;
            case 'overdue':
                return <span className="badge badge-error"><AlertCircle size={12} /> Telat</span>;
            case 'rejected':
                return <span className="badge badge-error"><X size={12} /> Ditolak</span>;
            default:
                return <span className="badge badge-secondary"><Clock size={12} /> {payment.status}</span>;
        }
    };

    const tabs: { key: ArisanDetailTab; label: string }[] = [
        { key: 'ringkasan', label: 'Ringkasan' },
        { key: 'anggota', label: 'Anggota' },
        { key: 'riwayat', label: 'Riwayat' },
    ];

    return (
        <div className="page">
            {/* Header */}
            <header className="header">
                <div className="header-content">
                    <button onClick={() => navigate('/dashboard')} className="btn btn-ghost btn-icon">
                        <ArrowLeft size={20} />
                    </button>
                    <h1 className="font-semibold" style={{ flex: 1, textAlign: 'center' }}>
                        {arisan.name}
                    </h1>
                    {isAdmin && (
                        <div className="flex gap-xs">
                            <button
                                onClick={() => setShowDeleteConfirm(true)}
                                className="btn btn-ghost btn-icon text-error"
                                title="Hapus Arisan"
                            >
                                <Trash2 size={18} />
                            </button>
                            <button onClick={() => setShowSettings(true)} className="btn btn-ghost btn-icon" title="Settings">
                                <Settings size={20} />
                            </button>
                        </div>
                    )}
                </div>
            </header>

            {/* Tabs */}
            <div className="tabs" style={{ padding: '0 var(--space-md)' }}>
                {tabs.map(tab => (
                    <button
                        key={tab.key}
                        className={`tab ${activeTab === tab.key ? 'tab-active' : ''}`}
                        onClick={() => setActiveTab(tab.key)}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            <main className="container py-lg">
                {/* Tab: Ringkasan */}
                {activeTab === 'ringkasan' && (
                    <div className="animate-fade-in">
                        {/* Stats Grid */}
                        <div className="grid grid-cols-3 stat-grid-responsive gap-sm mb-lg">
                            <div className="card stat-card">
                                <div className="stat-value">
                                    {formatCurrency(arisan.mode === 'menurun' && arisan.targetAmount ? arisan.targetAmount : arisan.nominal)}
                                </div>
                                <div className="stat-label">
                                    {arisan.mode === 'menurun' ? 'Target/Bulan' : 'Nominal'}
                                </div>
                            </div>
                            <div className="card stat-card">
                                <div className="stat-value">{arisan.period === 'mingguan' ? 'Mingguan' : 'Bulanan'}</div>
                                <div className="stat-label">Periode</div>
                            </div>
                            <div className="card stat-card">
                                <div className="stat-value">{arisan.members.length}/{arisan.totalMembers}</div>
                                <div className="stat-label">Anggota</div>
                            </div>
                        </div>

                        {/* Schedule Info */}
                        {arisan.period === 'bulanan' && (arisan.disbursementDate || arisan.paymentDeadline) && (
                            <div className="card card-body mb-lg">
                                <div className="grid grid-cols-2 gap-md">
                                    <div className="flex items-center gap-sm">
                                        <div className="feature-icon" style={{ flexShrink: 0 }}>
                                            <Calendar size={18} />
                                        </div>
                                        <div>
                                            <div className="font-semibold text-sm">Tanggal {arisan.disbursementDate || 1}</div>
                                            <div className="text-xs text-muted">Pencairan</div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-sm">
                                        <div className="feature-icon" style={{ flexShrink: 0, background: 'var(--warning-bg)', color: 'var(--warning)' }}>
                                            <Clock size={18} />
                                        </div>
                                        <div>
                                            <div className="font-semibold text-sm">Tanggal {arisan.paymentDeadline || 25}</div>
                                            <div className="text-xs text-muted">Batas Bayar</div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Current Round Info */}
                        <div className="card card-body mb-lg">
                            <h3 className="font-semibold mb-md flex items-center gap-sm">
                                <Calendar size={18} className="text-primary-color" />
                                Pencairan Arisan ke-{arisan.currentRound}
                            </h3>

                            {currentWinner && (
                                <div className="surface-subtle flex items-center gap-md">
                                    <div className="avatar">
                                        <Crown size={18} />
                                    </div>
                                    <div className="flex-1">
                                        <div className="font-semibold text-sm">Giliran: {currentWinner.name}</div>
                                        <div className="text-xs text-secondary flex flex-col gap-xs mt-xs">
                                            {arisan.disbursementDate && (
                                                <span className="flex items-center gap-xs">
                                                    <Calendar size={12} />
                                                    Pencairan: Tanggal {arisan.disbursementDate} setiap {arisan.period === 'mingguan' ? 'minggu' : 'bulan'}
                                                </span>
                                            )}
                                            {arisan.dueDate && (
                                                <span className="flex items-center gap-xs">
                                                    <Clock size={12} />
                                                    Batas bayar: {formatShortDate(arisan.dueDate)}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            <div className="flex flex-wrap gap-md mt-md">
                                <div className="flex items-center gap-xs text-success">
                                    <CheckCircle size={16} />
                                    <span className="text-sm">{paidCount} lunas</span>
                                </div>
                                {submittedCount > 0 && (
                                    <div className="flex items-center gap-xs" style={{ color: '#3b82f6' }}>
                                        <Clock size={16} />
                                        <span className="text-sm">{submittedCount} menunggu</span>
                                    </div>
                                )}
                                <div className="flex items-center gap-xs text-warning">
                                    <Clock size={16} />
                                    <span className="text-sm">{pendingCount} belum</span>
                                </div>
                                {overdueCount > 0 && (
                                    <div className="flex items-center gap-xs text-error">
                                        <AlertCircle size={16} />
                                        <span className="text-sm">{overdueCount} telat</span>
                                    </div>
                                )}
                            </div>

                            {/* Disbursement Status / Action */}
                            {currentRoundObj?.disbursedAt ? (
                                <div className="mt-md p-sm flex items-center gap-xs text-success text-sm" style={{ background: 'rgba(34, 197, 94, 0.1)', borderRadius: 'var(--radius-md)' }}>
                                    <CheckCircle size={16} />
                                    <span>Dana putaran ke-{arisan.currentRound} sudah dicairkan ke {currentWinner?.name}</span>
                                </div>
                            ) : (
                                canManagePayments && currentWinner && (
                                    <button
                                        onClick={() => setShowDisburseConfirm(true)}
                                        className="btn btn-outline btn-sm w-full mt-md"
                                    >
                                        <Send size={14} />
                                        Konfirmasi Pencairan ke {currentWinner.name}
                                    </button>
                                )
                            )}
                        </div>

                        {/* User Status */}
                        {currentMember && (
                            <div className="card card-body mb-lg">
                                <h3 className="font-semibold mb-md">Status Kamu</h3>

                                <div className="flex flex-col gap-sm">
                                    <div className="flex justify-between items-center">
                                        <span className="text-secondary">Giliran</span>
                                        <span className="font-semibold">ke-{currentMember.turnOrder}</span>
                                    </div>
                                    <div className="flex justify-between items-center">
                                        <span className="text-secondary">Setoran</span>
                                        <span className="font-semibold">{formatCurrency(currentMember.contributionAmount)}</span>
                                    </div>
                                    {penaltyInfo.penaltyAmount > 0 && (
                                        <>
                                            <div className="flex justify-between items-center text-error">
                                                <span>Denda Telat ({penaltyInfo.daysLate} hari)</span>
                                                <span className="font-semibold">+ {formatCurrency(penaltyInfo.penaltyAmount)}</span>
                                            </div>
                                            <div className="flex justify-between items-center" style={{ borderTop: '1px dashed var(--border)', paddingTop: '6px' }}>
                                                <span className="font-semibold">Total Bayar</span>
                                                <span className="font-bold text-primary-color">
                                                    {formatCurrency(currentMember.contributionAmount + penaltyInfo.penaltyAmount)}
                                                </span>
                                            </div>
                                        </>
                                    )}
                                    <div className="flex justify-between items-center">
                                        <span className="text-secondary">Status Bayar</span>
                                        {currentPayment ? (
                                            getPaymentStatusBadge(currentPayment)
                                        ) : (
                                            <span className="badge badge-warning"><Clock size={12} /> Belum</span>
                                        )}
                                    </div>
                                </div>

                                {currentPayment?.status === 'rejected' && (
                                    <div className="mt-md p-sm text-sm text-error" style={{ background: 'rgba(239, 68, 68, 0.1)', borderRadius: 'var(--radius-md)' }}>
                                        <strong>Pembayaran ditolak:</strong> {currentPayment.rejectionReason || 'Bukti belum sesuai'}. Silakan kirim ulang.
                                    </div>
                                )}

                                {/* Rekening Admin untuk Transfer - show when pending, rejected, or no payment yet */}
                                {arisan.paymentAccounts.length > 0 && (!currentPayment || currentPayment.status === 'pending' || currentPayment.status === 'rejected') && (
                                    <div className="mt-md surface-subtle">
                                        <h4 className="text-sm font-semibold mb-sm flex items-center gap-xs">
                                            <CreditCard size={15} className="text-primary-color" />
                                            Rekening Pembayaran
                                        </h4>
                                        <div className="flex flex-col gap-sm">
                                            {arisan.paymentAccounts.filter(acc => acc.isActive).map(acc => (
                                                <div key={acc.id} className="flex justify-between items-center gap-sm text-sm p-sm" style={{ background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                                                    <div className="flex-1">
                                                        <div className="flex items-center gap-xs font-semibold">
                                                            {acc.type === 'bank' ? <Building2 size={14} /> : <Smartphone size={14} />}
                                                            <span>{acc.bankName}</span>
                                                        </div>
                                                        <div className="text-base font-bold tabular-nums">{acc.accountNumber}</div>
                                                        <div className="text-xs text-muted">a.n. {acc.accountHolder}</div>
                                                    </div>
                                                    <button
                                                        onClick={() => {
                                                            navigator.clipboard.writeText(acc.accountNumber);
                                                            showToast('Nomor rekening disalin', 'success');
                                                        }}
                                                        className="btn btn-sm btn-secondary"
                                                        title="Salin Rekening"
                                                    >
                                                        <Copy size={14} />
                                                        Salin
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Show payment proof form when pending, rejected, or no payment record exists */}
                                {(!currentPayment || currentPayment.status === 'pending' || currentPayment.status === 'rejected') && (
                                    <div className="mt-md flex flex-col gap-sm">
                                        {arisan.paymentAccounts.filter(a => a.isActive).length > 0 && (
                                            <div className="form-group" style={{ marginBottom: 0 }}>
                                                <label className="form-label text-xs">Transfer ke Rekening</label>
                                                <select
                                                    className="form-input"
                                                    value={selectedAccountId}
                                                    onChange={e => setSelectedAccountId(e.target.value)}
                                                >
                                                    <option value="">-- Pilih Rekening (Opsional) --</option>
                                                    {arisan.paymentAccounts.filter(a => a.isActive).map(acc => (
                                                        <option key={acc.id} value={acc.id}>
                                                            {acc.bankName} - {acc.accountNumber} (a.n. {acc.accountHolder})
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                        )}

                                        <div className="form-group" style={{ marginBottom: 0 }}>
                                            <label className="form-label text-xs">Catatan Transfer (Opsional)</label>
                                            <input
                                                type="text"
                                                className="form-input"
                                                placeholder="Contoh: Transfer dari BCA a.n. Budi"
                                                value={paymentNote}
                                                onChange={e => setPaymentNote(e.target.value)}
                                            />
                                        </div>

                                        <div className="form-group" style={{ marginBottom: 0 }}>
                                            <label className="form-label text-xs">Bukti Transfer (Opsional)</label>
                                            <label className="btn btn-secondary btn-sm w-full" style={{ cursor: 'pointer' }}>
                                                <Upload size={14} />
                                                {proofDataUrl ? 'Ganti Foto Bukti' : 'Upload Foto Bukti'}
                                                <input
                                                    type="file"
                                                    accept="image/*"
                                                    onChange={handleProofFileChange}
                                                    style={{ display: 'none' }}
                                                />
                                            </label>
                                            {proofDataUrl && (
                                                <div className="mt-xs flex items-center gap-sm">
                                                    <img
                                                        src={proofDataUrl}
                                                        alt="Preview bukti"
                                                        style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 'var(--radius-sm)' }}
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => setProofDataUrl('')}
                                                        className="btn btn-ghost btn-sm text-error"
                                                    >
                                                        Hapus Foto
                                                    </button>
                                                </div>
                                            )}
                                        </div>

                                        <button
                                            onClick={handleConfirmPayment}
                                            className="btn btn-primary w-full mt-sm"
                                            disabled={isSubmittingPayment}
                                        >
                                            <Wallet size={18} />
                                            {isSubmittingPayment ? 'Mengirim...' : 'Kirim Konfirmasi Setoran'}
                                        </button>
                                    </div>
                                )}

                                {currentPayment?.status === 'submitted' && (
                                    <div className="mt-md p-sm flex items-center justify-center gap-xs text-warning text-sm" style={{ background: 'var(--warning-bg)', borderRadius: 'var(--radius-md)' }}>
                                        <Clock size={15} />
                                        <span>Menunggu konfirmasi admin</span>
                                    </div>
                                )}

                                {(currentPayment?.status === 'approved' || currentPayment?.status === 'paid') && (
                                    <div className="mt-md p-sm flex items-center justify-center gap-xs text-success text-sm" style={{ background: 'var(--success-bg)', borderRadius: 'var(--radius-md)' }}>
                                        <CheckCircle size={15} />
                                        <span>Pembayaran sudah lunas</span>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Invite Section */}
                        {arisan.members.length < arisan.totalMembers && (
                            <div className="card card-body mb-lg">
                                <h3 className="font-semibold mb-md">Undang Anggota</h3>
                                <p className="text-sm text-secondary mb-md">
                                    Masih butuh {arisan.totalMembers - arisan.members.length} anggota lagi
                                </p>

                                <div className="flex gap-sm mb-md">
                                    <input
                                        type="text"
                                        className="form-input"
                                        value={`${window.location.origin}/join/${arisan.inviteCode}`}
                                        readOnly
                                        style={{ fontSize: 'var(--font-size-sm)' }}
                                    />
                                    <button onClick={handleCopyLink} className="btn btn-secondary btn-icon">
                                        <Copy size={18} />
                                    </button>
                                </div>

                                {copied && (
                                    <p className="text-sm text-success mb-md">✓ Link disalin!</p>
                                )}

                                <button onClick={handleShareWhatsApp} className="btn btn-primary w-full">
                                    <Share2 size={18} />
                                    Share ke WhatsApp
                                </button>
                            </div>
                        )}

                        {/* Admin Panel: Payment Accounts */}
                        {isAdmin && (
                            <div className="card card-body mb-lg">
                                <div className="flex justify-between items-center mb-md">
                                    <h3 className="font-semibold flex items-center gap-xs">
                                        <CreditCard size={18} className="text-primary-color" />
                                        Rekening Pembayaran
                                    </h3>
                                    <button
                                        onClick={() => setShowAddAccount(!showAddAccount)}
                                        className="btn btn-sm btn-outline"
                                    >
                                        <Plus size={16} />
                                        Tambah
                                    </button>
                                </div>

                                {showAddAccount && (
                                    <div className="surface-subtle mb-md">
                                        <div className="flex flex-col gap-sm">
                                            <div className="flex gap-sm">
                                                <button
                                                    onClick={() => setNewAccount({ ...newAccount, type: 'bank' })}
                                                    className={`btn btn-sm ${newAccount.type === 'bank' ? 'btn-primary' : 'btn-secondary'}`}
                                                >
                                                    <Building2 size={14} />
                                                    Bank
                                                </button>
                                                <button
                                                    onClick={() => setNewAccount({ ...newAccount, type: 'ewallet' })}
                                                    className={`btn btn-sm ${newAccount.type === 'ewallet' ? 'btn-primary' : 'btn-secondary'}`}
                                                >
                                                    <Smartphone size={14} />
                                                    E-Wallet
                                                </button>
                                            </div>
                                            <input
                                                type="text"
                                                className="form-input"
                                                placeholder={newAccount.type === 'bank' ? 'Nama Bank (BCA, Mandiri)' : 'Nama E-Wallet (GoPay, OVO)'}
                                                value={newAccount.bankName}
                                                onChange={(e) => setNewAccount({ ...newAccount, bankName: e.target.value })}
                                            />
                                            <input
                                                type="text"
                                                className="form-input"
                                                placeholder="Nomor Rekening / HP"
                                                value={newAccount.accountNumber}
                                                onChange={(e) => setNewAccount({ ...newAccount, accountNumber: e.target.value })}
                                            />
                                            <input
                                                type="text"
                                                className="form-input"
                                                placeholder="Nama Pemilik"
                                                value={newAccount.accountHolder}
                                                onChange={(e) => setNewAccount({ ...newAccount, accountHolder: e.target.value })}
                                            />
                                            <button onClick={handleAddAccount} className="btn btn-primary btn-sm">
                                                Simpan
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {arisan.paymentAccounts.length === 0 ? (
                                    <p className="text-sm text-muted text-center">Belum ada rekening</p>
                                ) : (
                                    <div className="flex flex-col gap-sm">
                                        {arisan.paymentAccounts.map(acc => (
                                            <div key={acc.id} className="surface-subtle flex justify-between items-center gap-sm">
                                                <div className="flex-1">
                                                    <div className="flex items-center gap-xs">
                                                        <span className="badge badge-secondary">
                                                            {acc.type === 'bank' ? <Building2 size={12} /> : <Smartphone size={12} />}
                                                            {acc.bankName}
                                                        </span>
                                                    </div>
                                                    <div className="text-sm font-semibold tabular-nums mt-xs">{acc.accountNumber}</div>
                                                    <div className="text-xs text-muted">a.n. {acc.accountHolder}</div>
                                                </div>
                                                <button
                                                    onClick={() => removePaymentAccount(arisan.id, acc.id)}
                                                    className="btn btn-ghost btn-icon btn-sm text-error"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Admin / Bendahara Panel: Pending Approvals */}
                        {canManagePayments && payments.filter(p => p.status === 'submitted').length > 0 && (
                            <div className="card card-body">
                                <h3 className="font-semibold mb-md flex items-center gap-xs">
                                    <Clock size={18} className="text-warning" />
                                    Menunggu Konfirmasi
                                </h3>
                                <div className="flex flex-col gap-sm">
                                    {payments.filter(p => p.status === 'submitted').map(payment => {
                                        const member = arisan.members.find(m => m.id === payment.memberId || m.name === payment.memberId);
                                        const targetAcc = arisan.paymentAccounts.find(a => a.id === payment.paymentAccountId);
                                        return (
                                            <div key={payment.id} className="surface-subtle">
                                                <div className="flex justify-between items-start gap-sm flex-wrap">
                                                    <div className="flex-1">
                                                        <div className="font-semibold">{member?.name || payment.memberId}</div>
                                                        <div className="text-sm text-muted tabular-nums">
                                                            {formatCurrency(payment.amount)}
                                                            {payment.penaltyAmount ? ` + denda ${formatCurrency(payment.penaltyAmount)}` : ''}
                                                        </div>
                                                        {targetAcc && (
                                                            <div className="text-xs text-muted">Ke: {targetAcc.bankName} ({targetAcc.accountNumber})</div>
                                                        )}
                                                        {payment.note && (
                                                            <div className="text-xs text-secondary mt-xs flex items-center gap-xs">
                                                                <FileText size={12} />
                                                                {payment.note}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="flex gap-xs">
                                                        {payment.proofDataUrl && (
                                                            <button
                                                                onClick={() => setPreviewProofUrl(payment.proofDataUrl!)}
                                                                className="btn btn-sm btn-secondary"
                                                                title="Lihat Bukti"
                                                            >
                                                                <ImageIcon size={14} />
                                                            </button>
                                                        )}
                                                        <button
                                                            onClick={() => setRejectTarget({
                                                                memberId: payment.memberId,
                                                                memberName: member?.name || payment.memberId,
                                                            })}
                                                            className="btn btn-sm btn-outline text-error"
                                                            style={{ borderColor: 'var(--error)' }}
                                                            title="Tolak"
                                                        >
                                                            <X size={14} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleApprovePayment(payment.memberId)}
                                                            className="btn btn-sm btn-primary"
                                                        >
                                                            <Check size={16} />
                                                            Setujui
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Tab: Anggota */}
                {activeTab === 'anggota' && (
                    <div className="animate-fade-in">
                        {isAdmin && arisan.members.length < arisan.totalMembers && (
                            <div className="mb-md">
                                <button
                                    onClick={() => setShowAddMember(!showAddMember)}
                                    className="btn btn-outline btn-sm w-full"
                                >
                                    <UserPlus size={16} />
                                    {showAddMember ? 'Tutup Form Tambah Anggota' : 'Tambah Anggota Manual'}
                                </button>

                                {showAddMember && (
                                    <div className="card card-body mt-sm">
                                        <div className="flex flex-col gap-sm">
                                            <input
                                                type="text"
                                                className="form-input"
                                                placeholder="Nama Lengkap Anggota"
                                                value={manualMember.name}
                                                onChange={e => setManualMember({ ...manualMember, name: e.target.value })}
                                            />
                                            <input
                                                type="tel"
                                                className="form-input"
                                                placeholder="Nomor WhatsApp (08xxx)"
                                                value={manualMember.phone}
                                                onChange={e => setManualMember({ ...manualMember, phone: e.target.value })}
                                            />
                                            <div className="grid grid-cols-2 gap-sm">
                                                <select
                                                    className="form-input"
                                                    value={manualMember.role}
                                                    onChange={e => setManualMember({ ...manualMember, role: e.target.value as MemberRole })}
                                                >
                                                    <option value="anggota">Anggota</option>
                                                    <option value="bendahara">Bendahara</option>
                                                </select>
                                                <input
                                                    type="text"
                                                    inputMode="numeric"
                                                    className="form-input"
                                                    placeholder={`Nominal (${formatCurrency(arisan.nominal)})`}
                                                    value={manualMember.contributionAmount}
                                                    onChange={e => setManualMember({ ...manualMember, contributionAmount: e.target.value.replace(/\D/g, '') })}
                                                />
                                            </div>
                                            <button onClick={handleAddManualMember} className="btn btn-primary btn-sm">
                                                Simpan Anggota
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        {arisan.members.length === 0 ? (
                            <div className="empty-state">
                                <div className="empty-state-icon">
                                    <Users size={24} />
                                </div>
                                <p className="empty-state-title">Belum Ada Anggota</p>
                                <p className="empty-state-desc">Bagikan link undangan untuk menambah anggota</p>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-sm">
                                {[...arisan.members]
                                    .sort((a, b) => a.turnOrder - b.turnOrder)
                                    .map(member => {
                                        const payment = payments.find(p =>
                                            p.memberId === member.id || p.memberId === member.name
                                        );
                                        const isCurrentUser = member.userId === user?.id;

                                        return (
                                            <div
                                                key={member.id}
                                                className="member-card"
                                                style={isCurrentUser ? { borderColor: 'var(--primary)' } : undefined}
                                            >
                                                <div className="member-card-top">
                                                    <div className="member-card-identity">
                                                        <div className="avatar avatar-sm">
                                                            {member.turnOrder}
                                                        </div>
                                                        <div className="flex-1">
                                                            <div className="font-semibold text-sm flex items-center flex-wrap gap-xs">
                                                                <span>{member.name}</span>
                                                                {isCurrentUser && <span className="text-xs text-muted">(Kamu)</span>}
                                                                {member.role === 'ketua' && (
                                                                    <>
                                                                        <Crown size={13} className="text-warning" />
                                                                        <span className="badge badge-primary" style={{ padding: '1px 6px', fontSize: '10px' }}>Admin</span>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                    {payment && getPaymentStatusBadge(payment)}
                                                </div>

                                                <div className="member-card-bottom">
                                                    <div className="flex items-center flex-wrap gap-sm text-xs text-secondary">
                                                        <span className="badge badge-secondary">{member.role}</span>
                                                        <span className="font-semibold tabular-nums">{formatCurrency(member.contributionAmount)}</span>
                                                        {member.phone && (
                                                            <a href={`tel:${member.phone}`} className="flex items-center gap-xs text-muted">
                                                                <Phone size={12} />
                                                                <span>{member.phone}</span>
                                                            </a>
                                                        )}
                                                    </div>

                                                    <div className="flex items-center gap-xs">
                                                        {canManagePayments && member.phone && (!payment || payment.status === 'pending' || payment.status === 'overdue' || payment.status === 'rejected') && (
                                                            <button
                                                                onClick={() => handleRemindWhatsApp(member.name, member.phone, member.contributionAmount)}
                                                                className="btn btn-secondary btn-sm text-success"
                                                                title="Kirim Pengingat WhatsApp"
                                                            >
                                                                <MessageCircle size={14} />
                                                                WA
                                                            </button>
                                                        )}
                                                        {canManagePayments && payment?.status === 'submitted' && (
                                                            <button
                                                                onClick={() => handleApprovePayment(payment.memberId)}
                                                                className="btn btn-primary btn-sm"
                                                                title="Konfirmasi Setoran"
                                                            >
                                                                <Check size={14} />
                                                                Setujui
                                                            </button>
                                                        )}
                                                        {isAdmin && (
                                                            <div className="flex gap-xs">
                                                                <button
                                                                    onClick={() => updateMemberOrder(arisan.id, member.id, 'up')}
                                                                    className="btn btn-ghost btn-icon btn-sm"
                                                                    disabled={member.turnOrder === 1}
                                                                    title="Naikkan urutan"
                                                                >
                                                                    <ChevronUp size={15} />
                                                                </button>
                                                                <button
                                                                    onClick={() => updateMemberOrder(arisan.id, member.id, 'down')}
                                                                    className="btn btn-ghost btn-icon btn-sm"
                                                                    disabled={member.turnOrder === arisan.members.length}
                                                                    title="Turunkan urutan"
                                                                >
                                                                    <ChevronDown size={15} />
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                            </div>
                        )}
                    </div>
                )}

                {/* Tab: Riwayat */}
                {activeTab === 'riwayat' && (
                    <div className="animate-fade-in">
                        {rounds.length > 0 && (
                            <div className="flex justify-end mb-md">
                                <button
                                    onClick={() => {
                                        exportArisanCsv(arisan, rounds, payments);
                                        showToast('Laporan CSV berhasil diunduh', 'success');
                                    }}
                                    className="btn btn-secondary btn-sm"
                                >
                                    <Download size={14} />
                                    Export Laporan CSV
                                </button>
                            </div>
                        )}
                        {rounds.length > 0 ? (
                            <div className="flex flex-col gap-md">
                                {rounds.map(round => {
                                    // Calculate total collected from payments for this round
                                    const roundPayments = payments.filter(p =>
                                        p.arisanId === arisan.id &&
                                        p.round === round.roundNumber &&
                                        (p.status === 'approved' || p.status === 'paid')
                                    );
                                    // Subtract adminFee from non-admin payments to get base contribution (setoran pokok)
                                    const adminFee = arisan.adminFee || 0;
                                    const totalCollected = roundPayments.reduce((sum, p) => {
                                        const payer = arisan.members.find(m => m.id === p.memberId || m.name === p.memberId);
                                        const feeToSubtract = payer?.role === 'ketua' ? 0 : adminFee;
                                        return sum + Math.max(0, p.amount - feeToSubtract);
                                    }, 0);
                                    // For menurun mode, use targetAmount (target pencairan per bulan)
                                    // For tetap mode, use nominal × totalMembers
                                    const targetAmount = arisan.mode === 'menurun' && arisan.targetAmount
                                        ? arisan.targetAmount
                                        : arisan.nominal * arisan.totalMembers;

                                    return (
                                        <div key={round.id} className="card card-body">
                                            <div className="flex justify-between items-start gap-sm mb-sm">
                                                <div>
                                                    <h4 className="font-semibold">Pencairan Arisan ke-{round.roundNumber}</h4>
                                                    <div className="flex flex-col gap-xs mt-xs">
                                                        {arisan.disbursementDate && (
                                                            <p className="text-xs text-muted flex items-center gap-xs">
                                                                <Calendar size={12} />
                                                                Pencairan: Tanggal {arisan.disbursementDate}
                                                            </p>
                                                        )}
                                                        <p className="text-xs text-muted flex items-center gap-xs">
                                                            <Clock size={12} />
                                                            Batas bayar: {formatDate(round.dueDate)}
                                                        </p>
                                                    </div>
                                                </div>
                                                {round.completedAt ? (
                                                    <span className="badge badge-success">Selesai</span>
                                                ) : (
                                                    <span className="badge badge-warning">Berjalan</span>
                                                )}
                                            </div>

                                            <div className="surface-subtle flex items-center gap-md">
                                                <div className="avatar avatar-sm">
                                                    <Crown size={14} />
                                                </div>
                                                <div className="flex-1">
                                                    <div className="text-sm font-semibold">Penerima: {round.winnerName}</div>
                                                    <div className="text-xs text-muted flex flex-col gap-xs mt-xs tabular-nums">
                                                        <div className="flex flex-wrap gap-xs items-center">
                                                            <Wallet size={12} />
                                                            <span>Terkumpul:</span>
                                                            <span className={totalCollected >= targetAmount ? 'text-success font-semibold' : 'text-warning font-semibold'}>
                                                                {formatCurrency(totalCollected)}
                                                            </span>
                                                            <span>({roundPayments.length}/{arisan.totalMembers} lunas)</span>
                                                        </div>
                                                        <span className="flex items-center gap-xs">
                                                            <Target size={12} />
                                                            Target: {formatCurrency(targetAmount)}
                                                        </span>
                                                        {round.disbursedAt && (
                                                            <span className="text-success flex items-center gap-xs">
                                                                <CheckCircle size={12} />
                                                                Dana sudah dicairkan
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="empty-state">
                                <div className="empty-state-icon">
                                    <Calendar />
                                </div>
                                <p className="empty-state-title">Belum Ada Riwayat</p>
                                <p className="empty-state-desc">Riwayat putaran akan muncul di sini</p>
                            </div>
                        )}
                    </div>
                )}
            </main>

            {/* Delete Arisan Confirm Modal */}
            <ConfirmModal
                isOpen={showDeleteConfirm}
                title="Hapus Arisan"
                message={`Hapus arisan "${arisan.name}"? Semua data anggota, setoran, dan riwayat akan hilang permanen.`}
                confirmLabel="Hapus Arisan"
                variant="danger"
                onConfirm={() => {
                    setShowDeleteConfirm(false);
                    deleteArisan(arisan.id);
                    showToast('Arisan berhasil dihapus', 'warning');
                    navigate('/dashboard');
                }}
                onCancel={() => setShowDeleteConfirm(false)}
            />

            {/* Disbursement Confirm Modal */}
            <ConfirmModal
                isOpen={showDisburseConfirm}
                title="Konfirmasi Pencairan Dana"
                message={`Catat bahwa dana arisan putaran ke-${arisan.currentRound} sudah ditransfer ke ${currentWinner?.name || 'pemenang'}?`}
                confirmLabel="Ya, Sudah Dicairkan"
                onConfirm={handleDisburseRound}
                onCancel={() => setShowDisburseConfirm(false)}
            />

            {/* Reject Payment Modal */}
            {rejectTarget && (
                <div className="modal-overlay open" onClick={() => setRejectTarget(null)} style={{ zIndex: 1100 }}>
                    <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '400px' }}>
                        <div className="modal-header">
                            <h3 className="font-bold">Tolak Pembayaran {rejectTarget.memberName}</h3>
                            <button onClick={() => setRejectTarget(null)} className="btn btn-ghost btn-icon btn-sm">
                                <X size={18} />
                            </button>
                        </div>
                        <div className="modal-body">
                            <div className="form-group">
                                <label className="form-label">Alasan Penolakan</label>
                                <input
                                    type="text"
                                    className="form-input"
                                    placeholder="Contoh: Nominal kurang / bukti buram"
                                    value={rejectReason}
                                    onChange={e => setRejectReason(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className="modal-footer flex gap-sm justify-end" style={{ padding: 'var(--space-md)', borderTop: '1px solid var(--border)' }}>
                            <button onClick={() => setRejectTarget(null)} className="btn btn-secondary btn-sm">Batal</button>
                            <button
                                onClick={handleRejectPayment}
                                className="btn btn-primary btn-sm"
                                style={{ background: 'var(--error)', borderColor: 'var(--error)' }}
                            >
                                Tolak Setoran
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Proof Image Preview Modal */}
            {previewProofUrl && (
                <div className="modal-overlay open" onClick={() => setPreviewProofUrl(null)} style={{ zIndex: 1100 }}>
                    <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '480px' }}>
                        <div className="modal-header">
                            <h3 className="font-bold">Bukti Transfer</h3>
                            <button onClick={() => setPreviewProofUrl(null)} className="btn btn-ghost btn-icon btn-sm">
                                <X size={18} />
                            </button>
                        </div>
                        <div className="modal-body text-center">
                            <img src={previewProofUrl} alt="Bukti transfer" style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: 'var(--radius-md)' }} />
                        </div>
                    </div>
                </div>
            )}

            {/* Settings Modal */}
            {arisan && showSettings && (
                <SettingsModal
                    key={arisan.id}
                    arisan={arisan}
                    isOpen={showSettings}
                    onClose={() => setShowSettings(false)}
                    onUpdateSettings={(settings) => updateSettings(arisan.id, settings)}
                    onUpdateArisan={(data) => updateArisan(arisan.id, data)}
                    onRemoveMember={(memberId) => removeMember(arisan.id, memberId)}
                    onUpdateMemberRole={(memberId, role) => updateMemberRole(arisan.id, memberId, role)}
                    onRandomDraw={() => randomDrawOrder(arisan.id)}
                    onStartNewRound={() => startNewRound(arisan.id)}
                />
            )}
        </div>
    );
};

export default ArisanDetail;

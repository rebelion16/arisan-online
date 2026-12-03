import React, { createContext, useContext, useState, type ReactNode, useEffect, useCallback } from 'react';
import type { Arisan, Member, Payment, Round, CreateArisanFormData, PaymentAccount, ArisanSettings, DrawRecord } from '../types';
import { useAuth } from './AuthContext';
import {
    fetchUserArisansData,
    getArisanByInviteCode as fetchArisanByInviteCode,
    createArisanInDb,
    deleteArisanInDb,
    updateArisanInDb,
    updateArisanSettingsInDb,
    joinArisanInDb,
    updateMemberOrderInDb,
    removeMemberInDb,
    updateMemberRoleInDb,
    saveDrawOrderInDb,
    completeRoundAndAdvanceInDb,
    calculateNextDueDate,
    submitPaymentInDb,
    approvePaymentInDb,
    rejectPaymentInDb,
    disburseRoundInDb,
    addMemberManuallyInDb,
    subscribePaymentsAndRounds,
    updatePaymentAccountsInDb,
    type SubmitPaymentPayload,
} from '../lib/firestore';

interface ArisanContextType {
    arisans: Arisan[];
    currentArisan: Arisan | null;
    payments: Payment[];
    rounds: Round[];
    isLoading: boolean;

    // Actions
    setCurrentArisan: (arisan: Arisan | null) => void;
    getArisanById: (id: string) => Arisan | undefined;
    getArisanByInviteCode: (code: string) => Promise<Arisan | null>;
    getUserArisans: () => Arisan[];
    createArisan: (data: CreateArisanFormData) => Promise<Arisan>;
    deleteArisan: (arisanId: string) => Promise<void>;
    updateArisan: (arisanId: string, data: Partial<Arisan>) => Promise<void>;
    updateSettings: (arisanId: string, settings: Partial<ArisanSettings>) => Promise<void>;
    joinArisan: (
        inviteCode: string,
        contributionAmount?: number,
        name?: string,
        phone?: string,
        turnOrder?: number
    ) => Promise<boolean>;
    updateMemberOrder: (arisanId: string, memberId: string, direction: 'up' | 'down') => Promise<void>;
    removeMember: (arisanId: string, memberId: string) => Promise<void>;
    addMemberManually: (arisanId: string, member: Omit<Member, 'id' | 'joinedAt'>) => Promise<boolean>;
    updateMemberRole: (arisanId: string, memberId: string, role: Member['role']) => Promise<void>;
    randomDrawOrder: (arisanId: string) => Promise<DrawRecord | null>;
    startNewRound: (arisanId: string) => Promise<void>;
    disburseRound: (arisanId: string, roundNumber: number, note?: string) => Promise<boolean>;
    submitPayment: (arisanId: string, memberId: string, round: number, payload?: SubmitPaymentPayload) => Promise<boolean>;
    approvePayment: (arisanId: string, memberId: string, round: number) => Promise<boolean>;
    rejectPayment: (arisanId: string, memberId: string, round: number, reason: string) => Promise<boolean>;
    confirmPayment: (arisanId: string, memberId: string, round: number) => Promise<boolean>;
    getPaymentsByRound: (arisanId: string, round: number) => Payment[];
    getRoundHistory: (arisanId: string) => Round[];
    addPaymentAccount: (arisanId: string, account: Omit<PaymentAccount, 'id'>) => Promise<void>;
    removePaymentAccount: (arisanId: string, accountId: string) => Promise<void>;
    refreshArisans: () => Promise<void>;
}

const ArisanContext = createContext<ArisanContextType | undefined>(undefined);

const generateId = () => `id-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;

export const ArisanProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const { user } = useAuth();
    const [arisans, setArisans] = useState<Arisan[]>([]);
    const [payments, setPayments] = useState<Payment[]>([]);
    const [rounds, setRounds] = useState<Round[]>([]);
    const [currentArisan, setCurrentArisan] = useState<Arisan | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    const fetchUserArisans = useCallback(async () => {
        if (!user) {
            setArisans([]);
            setPayments([]);
            setRounds([]);
            setIsLoading(false);
            return;
        }

        setIsLoading(true);
        try {
            const data = await fetchUserArisansData(user.id);
            setArisans(data.arisans);
            setPayments(data.payments);
            setRounds(data.rounds);
        } catch (error) {
            console.error('Error fetching arisans:', error);
        } finally {
            setIsLoading(false);
        }
    }, [user]);

    useEffect(() => {
        fetchUserArisans();
    }, [fetchUserArisans]);

    // Realtime listeners for payments & rounds of user's arisans
    const arisanIdsKey = arisans.map(a => a.id).sort().join(',');
    useEffect(() => {
        if (!arisanIdsKey) return;
        const ids = arisanIdsKey.split(',');
        const unsubscribe = subscribePaymentsAndRounds(
            ids,
            (arisanId, updatedPayments) => {
                setPayments(prev => [
                    ...prev.filter(p => p.arisanId !== arisanId),
                    ...updatedPayments,
                ]);
            },
            (arisanId, updatedRounds) => {
                setRounds(prev => [
                    ...prev.filter(r => r.arisanId !== arisanId),
                    ...updatedRounds,
                ]);
            }
        );
        return () => unsubscribe();
    }, [arisanIdsKey]);

    const refreshArisans = async () => {
        await fetchUserArisans();
    };

    const getArisanById = (id: string): Arisan | undefined => {
        return arisans.find(a => a.id === id);
    };

    const getArisanByInviteCode = async (code: string): Promise<Arisan | null> => {
        return fetchArisanByInviteCode(code);
    };

    const getUserArisans = (): Arisan[] => {
        return arisans;
    };

    const createArisan = async (data: CreateArisanFormData): Promise<Arisan> => {
        if (!user) throw new Error('User not authenticated');
        const created = await createArisanInDb(user.id, data);
        await fetchUserArisans();
        return created;
    };

    const deleteArisan = async (arisanId: string): Promise<void> => {
        await deleteArisanInDb(arisanId);
        setArisans(prev => prev.filter(a => a.id !== arisanId));
        setPayments(prev => prev.filter(p => p.arisanId !== arisanId));
        setRounds(prev => prev.filter(r => r.arisanId !== arisanId));
    };

    const updateArisan = async (arisanId: string, data: Partial<Arisan>): Promise<void> => {
        await updateArisanInDb(arisanId, data);
        setArisans(prev => prev.map(a => a.id === arisanId ? { ...a, ...data } : a));
    };

    const updateSettings = async (arisanId: string, settings: Partial<ArisanSettings>): Promise<void> => {
        const arisan = getArisanById(arisanId);
        if (!arisan) return;
        const newSettings = { ...arisan.settings, ...settings };
        await updateArisanSettingsInDb(arisanId, newSettings);
        setArisans(prev => prev.map(a => a.id === arisanId ? { ...a, settings: newSettings } : a));
    };

    const joinArisan = async (
        inviteCode: string,
        contributionAmount?: number,
        name?: string,
        phone?: string,
        turnOrder?: number
    ): Promise<boolean> => {
        if (!user) return false;

        const arisan = await fetchArisanByInviteCode(inviteCode);
        if (!arisan) return false;

        if (arisan.members.some(m => m.userId === user.id)) return false;
        if (arisan.members.length >= arisan.totalMembers) return false;

        const takenTurns = new Set(arisan.members.map(m => m.turnOrder));
        let assignedTurn = turnOrder && turnOrder >= 1 && turnOrder <= arisan.totalMembers && !takenTurns.has(turnOrder)
            ? turnOrder
            : 0;

        if (!assignedTurn) {
            for (let t = 1; t <= arisan.totalMembers; t++) {
                if (!takenTurns.has(t)) {
                    assignedTurn = t;
                    break;
                }
            }
        }
        if (!assignedTurn) assignedTurn = arisan.members.length + 1;

        const newMember: Omit<Member, 'id' | 'joinedAt'> = {
            userId: user.id,
            name: name || user.name,
            phone: phone || user.phone || '',
            role: 'anggota',
            turnOrder: assignedTurn,
            contributionAmount: contributionAmount || arisan.nominal,
            status: 'active',
        };

        await joinArisanInDb(arisan, user.id, newMember);
        await fetchUserArisans();
        return true;
    };

    const updateMemberOrder = async (arisanId: string, memberId: string, direction: 'up' | 'down'): Promise<void> => {
        const arisan = getArisanById(arisanId);
        if (!arisan) return;

        const members = [...arisan.members].sort((a, b) => a.turnOrder - b.turnOrder);
        const idx = members.findIndex(m => m.id === memberId);
        if (idx === -1) return;

        const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= members.length) return;

        const temp = members[idx].turnOrder;
        members[idx] = { ...members[idx], turnOrder: members[swapIdx].turnOrder };
        members[swapIdx] = { ...members[swapIdx], turnOrder: temp };

        await updateMemberOrderInDb(
            arisanId,
            { id: members[idx].id, turnOrder: members[idx].turnOrder },
            { id: members[swapIdx].id, turnOrder: members[swapIdx].turnOrder }
        );

        setArisans(prev => prev.map(a => a.id === arisanId ? { ...a, members } : a));
    };

    const removeMember = async (arisanId: string, memberId: string): Promise<void> => {
        const arisan = getArisanById(arisanId);
        if (!arisan) return;

        const targetMember = arisan.members.find(m => m.id === memberId);
        if (!targetMember) return;

        const remainingMembers = arisan.members
            .filter(m => m.id !== memberId)
            .sort((a, b) => a.turnOrder - b.turnOrder);

        await removeMemberInDb(arisanId, targetMember, remainingMembers);

        const reordered = remainingMembers.map((m, i) => ({ ...m, turnOrder: i + 1 }));
        setArisans(prev => prev.map(a => a.id === arisanId ? { ...a, members: reordered } : a));
        setPayments(prev => prev.filter(p =>
            !(p.arisanId === arisanId &&
              (p.memberId === targetMember.id || p.memberId === targetMember.name) &&
              (p.status === 'pending' || p.status === 'submitted'))
        ));
    };

    const addMemberManually = async (
        arisanId: string,
        memberData: Omit<Member, 'id' | 'joinedAt'>
    ): Promise<boolean> => {
        const arisan = getArisanById(arisanId);
        if (!arisan) return false;
        if (arisan.members.length >= arisan.totalMembers) return false;

        const created = await addMemberManuallyInDb(arisan, memberData);
        setArisans(prev => prev.map(a =>
            a.id === arisanId ? { ...a, members: [...a.members, created] } : a
        ));
        return true;
    };

    const updateMemberRole = async (arisanId: string, memberId: string, role: Member['role']): Promise<void> => {
        await updateMemberRoleInDb(arisanId, memberId, role);
        setArisans(prev => prev.map(a =>
            a.id === arisanId
                ? { ...a, members: a.members.map(m => m.id === memberId ? { ...m, role } : m) }
                : a
        ));
    };

    const randomDrawOrder = async (arisanId: string): Promise<DrawRecord | null> => {
        if (!user) return null;
        const arisan = getArisanById(arisanId);
        if (!arisan) return null;

        const shuffled = [...arisan.members]
            .sort(() => Math.random() - 0.5)
            .map((m, i) => ({ ...m, turnOrder: i + 1 }));

        const record: DrawRecord = {
            id: generateId(),
            performedAt: new Date(),
            performedBy: user.id,
            result: shuffled.map(m => ({ memberId: m.id, memberName: m.name, turnOrder: m.turnOrder })),
        };

        const drawHistory = [...(arisan.drawHistory || []), record];
        await saveDrawOrderInDb(arisanId, shuffled, drawHistory);

        setArisans(prev => prev.map(a =>
            a.id === arisanId ? { ...a, members: shuffled, drawHistory } : a
        ));

        return record;
    };

    const startNewRound = async (arisanId: string): Promise<void> => {
        const arisan = getArisanById(arisanId);
        if (!arisan) return;

        const currentRoundPayments = payments.filter(
            p => p.arisanId === arisanId && p.round === arisan.currentRound
        );
        const newRoundNumber = arisan.currentRound + 1;
        const nextWinner = arisan.members.find(m => m.turnOrder === newRoundNumber);
        const newDueDate = calculateNextDueDate(arisan.period, arisan.paymentDeadline);

        await completeRoundAndAdvanceInDb(
            arisan,
            currentRoundPayments,
            newRoundNumber,
            nextWinner,
            newDueDate
        );

        await fetchUserArisans();
    };

    const disburseRound = async (arisanId: string, roundNumber: number, note?: string): Promise<boolean> => {
        if (!user) return false;
        const arisan = getArisanById(arisanId);
        if (!arisan) return false;

        const adminFee = arisan.adminFee || 0;
        const roundPayments = payments.filter(
            p => p.arisanId === arisanId && p.round === roundNumber && (p.status === 'approved' || p.status === 'paid')
        );
        const totalCollected = roundPayments.reduce((sum, p) => {
            const payer = arisan.members.find(m => m.id === p.memberId || m.name === p.memberId);
            const feeToSubtract = payer?.role === 'ketua' ? 0 : adminFee;
            return sum + Math.max(0, p.amount - feeToSubtract);
        }, 0);

        await disburseRoundInDb(arisanId, roundNumber, user.id, totalCollected, note);
        return true;
    };

    const submitPayment = async (
        arisanId: string,
        memberId: string,
        round: number,
        payload?: SubmitPaymentPayload
    ): Promise<boolean> => {
        const arisan = getArisanById(arisanId);
        const result = await submitPaymentInDb(arisan, arisanId, memberId, round, payload);
        if (!result) return false;

        if (result.createdId) {
            const member = arisan?.members.find(m => m.id === memberId);
            setPayments(prev => [...prev, {
                id: result.createdId!,
                arisanId,
                memberId: result.matchedMemberId,
                round,
                amount: member?.contributionAmount || arisan?.nominal || 0,
                status: 'submitted',
                submittedAt: new Date(),
                ...payload,
            }]);
        } else {
            setPayments(prev => prev.map(p =>
                p.arisanId === arisanId && p.memberId === result.matchedMemberId && p.round === round
                    ? { ...p, status: 'submitted', submittedAt: new Date(), rejectionReason: undefined, ...payload }
                    : p
            ));
        }

        return true;
    };

    const approvePayment = async (arisanId: string, memberId: string, round: number): Promise<boolean> => {
        const arisan = getArisanById(arisanId);
        const result = await approvePaymentInDb(arisan, arisanId, memberId, round, user?.id);
        if (!result) return false;

        setPayments(prev => prev.map(p =>
            p.arisanId === arisanId && p.memberId === result.matchedMemberId && p.round === round
                ? { ...p, status: 'approved', approvedAt: new Date(), approvedBy: user?.id, rejectionReason: undefined }
                : p
        ));

        return true;
    };

    const rejectPayment = async (arisanId: string, memberId: string, round: number, reason: string): Promise<boolean> => {
        const arisan = getArisanById(arisanId);
        const result = await rejectPaymentInDb(arisan, arisanId, memberId, round, reason);
        if (!result) return false;

        setPayments(prev => prev.map(p =>
            p.arisanId === arisanId && p.memberId === result.matchedMemberId && p.round === round
                ? { ...p, status: 'rejected', rejectedAt: new Date(), rejectionReason: reason }
                : p
        ));

        return true;
    };

    const confirmPayment = async (arisanId: string, memberId: string, round: number): Promise<boolean> => {
        return approvePayment(arisanId, memberId, round);
    };

    const getPaymentsByRound = (arisanId: string, round: number): Payment[] => {
        return payments.filter(p => p.arisanId === arisanId && p.round === round);
    };

    const getRoundHistory = (arisanId: string): Round[] => {
        return rounds.filter(r => r.arisanId === arisanId);
    };

    const addPaymentAccount = async (arisanId: string, account: Omit<PaymentAccount, 'id'>): Promise<void> => {
        const arisan = getArisanById(arisanId);
        if (!arisan) return;

        const newAccount: PaymentAccount = { ...account, id: generateId() };
        const updatedAccounts = [...arisan.paymentAccounts, newAccount];

        await updatePaymentAccountsInDb(arisanId, updatedAccounts);
        setArisans(prev => prev.map(a => a.id === arisanId ? { ...a, paymentAccounts: updatedAccounts } : a));
    };

    const removePaymentAccount = async (arisanId: string, accountId: string): Promise<void> => {
        const arisan = getArisanById(arisanId);
        if (!arisan) return;

        const updatedAccounts = arisan.paymentAccounts.filter(acc => acc.id !== accountId);
        await updatePaymentAccountsInDb(arisanId, updatedAccounts);
        setArisans(prev => prev.map(a => a.id === arisanId ? { ...a, paymentAccounts: updatedAccounts } : a));
    };

    return (
        <ArisanContext.Provider
            value={{
                arisans,
                currentArisan,
                payments,
                rounds,
                isLoading,
                setCurrentArisan,
                getArisanById,
                getArisanByInviteCode,
                getUserArisans,
                createArisan,
                deleteArisan,
                updateArisan,
                updateSettings,
                joinArisan,
                updateMemberOrder,
                removeMember,
                addMemberManually,
                updateMemberRole,
                randomDrawOrder,
                startNewRound,
                disburseRound,
                submitPayment,
                approvePayment,
                rejectPayment,
                confirmPayment,
                getPaymentsByRound,
                getRoundHistory,
                addPaymentAccount,
                removePaymentAccount,
                refreshArisans,
            }}
        >
            {children}
        </ArisanContext.Provider>
    );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useArisan = (): ArisanContextType => {
    const context = useContext(ArisanContext);
    if (!context) {
        throw new Error('useArisan must be used within an ArisanProvider');
    }
    return context;
};

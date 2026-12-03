// Firestore Service - Database Operations
import {
    collection,
    doc,
    getDoc,
    getDocs,
    addDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    orderBy,
    Timestamp,
    serverTimestamp,
    writeBatch,
    onSnapshot,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
    Arisan,
    Member,
    Payment,
    Round,
    User,
    ArisanSettings,
    CreateArisanFormData,
    DrawRecord,
    PaymentAccount,
} from '../types';

export const COLLECTIONS = {
    USERS: 'users',
    ARISANS: 'arisans',
    MEMBERSHIPS: 'memberships',
    PAYMENTS: 'payments',
    ROUNDS: 'rounds',
};

export const defaultSettings: ArisanSettings = {
    penaltyEnabled: false,
    penaltyType: 'percentage',
    penaltyAmount: 0,
    reminderEnabled: true,
    reminderDays: [-3, -1, 0],
    reminderTime: '09:00',
};

export const toDate = (timestamp: Timestamp | Date | undefined | null): Date => {
    if (!timestamp) return new Date();
    if (timestamp instanceof Timestamp) return timestamp.toDate();
    return timestamp;
};

export const generateInviteCode = (): string => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
};

export const calculateNextDueDate = (period: 'mingguan' | 'bulanan', paymentDeadline?: number): Date => {
    const dueDate = new Date();
    if (period === 'mingguan') {
        dueDate.setDate(dueDate.getDate() + 7);
    } else {
        const paymentDay = paymentDeadline || 25;
        dueDate.setMonth(dueDate.getMonth() + 1);
        dueDate.setDate(Math.min(paymentDay, new Date(dueDate.getFullYear(), dueDate.getMonth() + 1, 0).getDate()));
    }
    return dueDate;
};

// ==================== USER OPERATIONS ====================

export const getUserById = async (userId: string): Promise<User | null> => {
    const docSnap = await getDoc(doc(db, COLLECTIONS.USERS, userId));
    if (!docSnap.exists()) return null;
    const data = docSnap.data();
    return {
        id: docSnap.id,
        ...data,
        createdAt: toDate(data.createdAt),
    } as User;
};

// ==================== ARISAN FETCHING ====================

const mapArisanDoc = async (arisanId: string, data: Record<string, unknown>): Promise<Arisan> => {
    const membersSnap = await getDocs(collection(db, COLLECTIONS.ARISANS, arisanId, 'members'));
    const members: Member[] = membersSnap.docs.map(m => ({
        id: m.id,
        ...m.data(),
        joinedAt: toDate(m.data().joinedAt),
    })) as Member[];

    return {
        id: arisanId,
        ...data,
        createdAt: toDate(data.createdAt as Timestamp | Date | undefined),
        dueDate: data.dueDate ? toDate(data.dueDate as Timestamp | Date) : undefined,
        members,
        paymentAccounts: (data.paymentAccounts as PaymentAccount[]) || [],
        settings: (data.settings as ArisanSettings) || defaultSettings,
    } as Arisan;
};

export const getArisanById = async (arisanId: string): Promise<Arisan | null> => {
    const docSnap = await getDoc(doc(db, COLLECTIONS.ARISANS, arisanId));
    if (!docSnap.exists()) return null;
    return mapArisanDoc(docSnap.id, docSnap.data());
};

export const getArisanByInviteCode = async (inviteCode: string): Promise<Arisan | null> => {
    const q = query(collection(db, COLLECTIONS.ARISANS), where('inviteCode', '==', inviteCode.toUpperCase()));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return null;
    const docSnap = snapshot.docs[0];
    return mapArisanDoc(docSnap.id, docSnap.data());
};

export const fetchUserArisansData = async (userId: string): Promise<{
    arisans: Arisan[];
    payments: Payment[];
    rounds: Round[];
}> => {
    const createdQuery = query(collection(db, COLLECTIONS.ARISANS), where('createdBy', '==', userId));
    const createdSnap = await getDocs(createdQuery);

    const arisanList: Arisan[] = [];
    for (const docSnap of createdSnap.docs) {
        arisanList.push(await mapArisanDoc(docSnap.id, docSnap.data()));
    }

    const memberQuery = query(collection(db, COLLECTIONS.MEMBERSHIPS), where('userId', '==', userId));
    const memberSnap = await getDocs(memberQuery);

    for (const memberDoc of memberSnap.docs) {
        const arisanId = memberDoc.data().arisanId as string;
        if (!arisanList.find(a => a.id === arisanId)) {
            const arisan = await getArisanById(arisanId);
            if (arisan) arisanList.push(arisan);
        }
    }

    const payments: Payment[] = [];
    const rounds: Round[] = [];

    for (const arisan of arisanList) {
        const paymentsQuery = query(collection(db, COLLECTIONS.PAYMENTS), where('arisanId', '==', arisan.id));
        const paymentsSnap = await getDocs(paymentsQuery);
        paymentsSnap.docs.forEach(p => {
            const pData = p.data();
            payments.push({
                id: p.id,
                ...pData,
                submittedAt: pData.submittedAt ? toDate(pData.submittedAt) : undefined,
                approvedAt: pData.approvedAt ? toDate(pData.approvedAt) : undefined,
                rejectedAt: pData.rejectedAt ? toDate(pData.rejectedAt) : undefined,
                paidAt: pData.paidAt ? toDate(pData.paidAt) : undefined,
            } as Payment);
        });

        const roundsQuery = query(
            collection(db, COLLECTIONS.ROUNDS),
            where('arisanId', '==', arisan.id),
            orderBy('roundNumber', 'asc')
        );
        try {
            const roundsSnap = await getDocs(roundsQuery);
            roundsSnap.docs.forEach(r => {
                const rData = r.data();
                rounds.push({
                    id: r.id,
                    ...rData,
                    dueDate: toDate(rData.dueDate),
                    completedAt: rData.completedAt ? toDate(rData.completedAt) : undefined,
                    disbursedAt: rData.disbursedAt ? toDate(rData.disbursedAt) : undefined,
                } as Round);
            });
        } catch {
            // Fallback without orderBy if composite index isn't created yet
            const fallbackSnap = await getDocs(
                query(collection(db, COLLECTIONS.ROUNDS), where('arisanId', '==', arisan.id))
            );
            fallbackSnap.docs
                .map(r => {
                    const rData = r.data();
                    return {
                        id: r.id,
                        ...rData,
                        dueDate: toDate(rData.dueDate),
                        completedAt: rData.completedAt ? toDate(rData.completedAt) : undefined,
                        disbursedAt: rData.disbursedAt ? toDate(rData.disbursedAt) : undefined,
                    } as Round;
                })
                .sort((a, b) => a.roundNumber - b.roundNumber)
                .forEach(r => rounds.push(r));
        }
    }

    return { arisans: arisanList, payments, rounds };
};

// ==================== ARISAN MUTATIONS ====================

export const createArisanInDb = async (userId: string, data: CreateArisanFormData): Promise<Arisan> => {
    const inviteCode = generateInviteCode();
    const dueDate = calculateNextDueDate(data.period, data.paymentDeadline);

    const arisanRef = await addDoc(collection(db, COLLECTIONS.ARISANS), {
        name: data.name,
        nominal: data.nominal,
        period: data.period,
        totalMembers: data.totalMembers,
        currentRound: 1,
        status: 'aktif',
        turnMethod: data.turnMethod,
        mode: data.mode || 'tetap',
        targetAmount: data.targetAmount || null,
        selisihPeriod: data.selisihPeriod || null,
        selisihPerPeriod: data.selisihPerPeriod || null,
        adminFee: data.adminFee || 0,
        inviteCode,
        dueDate: Timestamp.fromDate(dueDate),
        disbursementDate: data.disbursementDate || 1,
        paymentDeadline: data.paymentDeadline || 25,
        createdBy: userId,
        createdAt: serverTimestamp(),
        paymentAccounts: data.paymentAccounts || [],
        settings: defaultSettings,
    });

    const createdMembers: Member[] = [];

    for (const member of data.members) {
        const memberUserId = member.role === 'ketua' ? userId : null;
        const memberRef = await addDoc(collection(db, COLLECTIONS.ARISANS, arisanRef.id, 'members'), {
            name: member.name,
            phone: member.phone || '',
            role: member.role,
            turnOrder: member.turnOrder,
            contributionAmount: member.contributionAmount || data.nominal,
            userId: memberUserId,
            status: 'active',
            joinedAt: serverTimestamp(),
        });

        createdMembers.push({
            id: memberRef.id,
            userId: memberUserId || undefined,
            name: member.name,
            phone: member.phone || '',
            role: member.role,
            turnOrder: member.turnOrder,
            contributionAmount: member.contributionAmount || data.nominal,
            status: 'active',
            joinedAt: new Date(),
        });

        if (member.role === 'ketua') {
            await addDoc(collection(db, COLLECTIONS.MEMBERSHIPS), {
                userId,
                arisanId: arisanRef.id,
                memberId: memberRef.id,
                joinedAt: serverTimestamp(),
            });
        }
    }

    const winner = createdMembers.find(m => m.turnOrder === 1);
    await addDoc(collection(db, COLLECTIONS.ROUNDS), {
        arisanId: arisanRef.id,
        roundNumber: 1,
        winnerId: winner?.id || '',
        winnerName: winner?.name || '',
        dueDate: Timestamp.fromDate(dueDate),
        totalCollected: 0,
        payments: [],
    });

    for (const member of createdMembers) {
        await addDoc(collection(db, COLLECTIONS.PAYMENTS), {
            arisanId: arisanRef.id,
            memberId: member.id,
            round: 1,
            amount: member.contributionAmount,
            status: 'pending',
            userId: member.userId || null,
        });
    }

    return {
        id: arisanRef.id,
        name: data.name,
        nominal: data.nominal,
        period: data.period,
        totalMembers: data.totalMembers,
        currentRound: 1,
        status: 'aktif',
        turnMethod: data.turnMethod,
        mode: data.mode || 'tetap',
        targetAmount: data.targetAmount,
        selisihPeriod: data.selisihPeriod,
        selisihPerPeriod: data.selisihPerPeriod,
        adminFee: data.adminFee || 0,
        inviteCode,
        dueDate,
        disbursementDate: data.disbursementDate || 1,
        paymentDeadline: data.paymentDeadline || 25,
        createdBy: userId,
        createdAt: new Date(),
        members: createdMembers,
        paymentAccounts: data.paymentAccounts || [],
        settings: defaultSettings,
    };
};

export const deleteArisanInDb = async (arisanId: string): Promise<void> => {
    const batch = writeBatch(db);

    const membersSnap = await getDocs(collection(db, COLLECTIONS.ARISANS, arisanId, 'members'));
    membersSnap.docs.forEach(d => batch.delete(d.ref));

    batch.delete(doc(db, COLLECTIONS.ARISANS, arisanId));
    await batch.commit();

    const relatedCollections = [COLLECTIONS.PAYMENTS, COLLECTIONS.ROUNDS, COLLECTIONS.MEMBERSHIPS];
    for (const colName of relatedCollections) {
        const snap = await getDocs(query(collection(db, colName), where('arisanId', '==', arisanId)));
        for (const d of snap.docs) {
            await deleteDoc(d.ref);
        }
    }
};

export const updateArisanInDb = async (arisanId: string, data: Partial<Arisan>): Promise<void> => {
    const updateData: Record<string, unknown> = { ...data };
    delete updateData.id;
    delete updateData.members;
    if (data.dueDate) {
        updateData.dueDate = Timestamp.fromDate(data.dueDate);
    }
    await updateDoc(doc(db, COLLECTIONS.ARISANS, arisanId), updateData);
};

export const updateArisanSettingsInDb = async (arisanId: string, settings: ArisanSettings): Promise<void> => {
    await updateDoc(doc(db, COLLECTIONS.ARISANS, arisanId), { settings });
};

// ==================== MEMBER OPERATIONS ====================

export const joinArisanInDb = async (
    arisan: Arisan,
    userId: string,
    memberData: Omit<Member, 'id' | 'joinedAt'>
): Promise<string> => {
    const memberRef = await addDoc(collection(db, COLLECTIONS.ARISANS, arisan.id, 'members'), {
        ...memberData,
        joinedAt: serverTimestamp(),
    });

    await addDoc(collection(db, COLLECTIONS.MEMBERSHIPS), {
        userId,
        arisanId: arisan.id,
        memberId: memberRef.id,
        joinedAt: serverTimestamp(),
    });

    await addDoc(collection(db, COLLECTIONS.PAYMENTS), {
        arisanId: arisan.id,
        memberId: memberRef.id,
        round: arisan.currentRound,
        amount: memberData.contributionAmount,
        status: 'pending',
        userId,
    });

    return memberRef.id;
};

export const updateMemberOrderInDb = async (
    arisanId: string,
    memberA: { id: string; turnOrder: number },
    memberB: { id: string; turnOrder: number }
): Promise<void> => {
    const batch = writeBatch(db);
    batch.update(doc(db, COLLECTIONS.ARISANS, arisanId, 'members', memberA.id), { turnOrder: memberA.turnOrder });
    batch.update(doc(db, COLLECTIONS.ARISANS, arisanId, 'members', memberB.id), { turnOrder: memberB.turnOrder });
    await batch.commit();
};

export const removeMemberInDb = async (
    arisanId: string,
    member: Member,
    remainingMembers: Member[]
): Promise<void> => {
    const batch = writeBatch(db);
    batch.delete(doc(db, COLLECTIONS.ARISANS, arisanId, 'members', member.id));

    remainingMembers.forEach((m, index) => {
        const newOrder = index + 1;
        if (m.turnOrder !== newOrder) {
            batch.update(doc(db, COLLECTIONS.ARISANS, arisanId, 'members', m.id), { turnOrder: newOrder });
        }
    });
    await batch.commit();

    // Clean up memberships if userId exists
    if (member.userId) {
        const membershipSnap = await getDocs(
            query(
                collection(db, COLLECTIONS.MEMBERSHIPS),
                where('arisanId', '==', arisanId),
                where('userId', '==', member.userId)
            )
        );
        for (const d of membershipSnap.docs) {
            await deleteDoc(d.ref);
        }
    }

    // Clean up unpaid/pending payments for this member
    const paymentsSnap = await getDocs(
        query(collection(db, COLLECTIONS.PAYMENTS), where('arisanId', '==', arisanId))
    );
    for (const p of paymentsSnap.docs) {
        const pData = p.data();
        const matchesMember = pData.memberId === member.id || pData.memberId === member.name;
        if (matchesMember && (pData.status === 'pending' || pData.status === 'submitted')) {
            await deleteDoc(p.ref);
        }
    }
};

export const updateMemberRoleInDb = async (
    arisanId: string,
    memberId: string,
    role: Member['role']
): Promise<void> => {
    await updateDoc(doc(db, COLLECTIONS.ARISANS, arisanId, 'members', memberId), { role });
};

export const saveDrawOrderInDb = async (
    arisanId: string,
    members: Member[],
    drawHistory: DrawRecord[]
): Promise<void> => {
    const batch = writeBatch(db);
    for (const member of members) {
        batch.update(doc(db, COLLECTIONS.ARISANS, arisanId, 'members', member.id), { turnOrder: member.turnOrder });
    }
    batch.update(doc(db, COLLECTIONS.ARISANS, arisanId), { drawHistory });
    await batch.commit();
};

// ==================== ROUND & PAYMENT OPERATIONS ====================

export const completeRoundAndAdvanceInDb = async (
    arisan: Arisan,
    currentRoundPayments: Payment[],
    nextRoundNumber: number,
    nextWinner: Member | undefined,
    newDueDate: Date
): Promise<{ isFinished: boolean }> => {
    // Calculate totalCollected for the closing round (Admin/ketua is exempt from adminFee)
    const adminFee = arisan.adminFee || 0;
    const totalCollected = currentRoundPayments
        .filter(p => p.status === 'approved' || p.status === 'paid')
        .reduce((sum, p) => {
            const payer = arisan.members.find(m => m.id === p.memberId || m.name === p.memberId);
            const feeToSubtract = payer?.role === 'ketua' ? 0 : adminFee;
            return sum + Math.max(0, p.amount - feeToSubtract);
        }, 0);

    // Mark current round as completed
    const currentRoundSnap = await getDocs(
        query(
            collection(db, COLLECTIONS.ROUNDS),
            where('arisanId', '==', arisan.id),
            where('roundNumber', '==', arisan.currentRound)
        )
    );
    for (const rDoc of currentRoundSnap.docs) {
        await updateDoc(rDoc.ref, {
            completedAt: serverTimestamp(),
            totalCollected,
        });
    }

    if (nextRoundNumber > arisan.totalMembers) {
        await updateDoc(doc(db, COLLECTIONS.ARISANS, arisan.id), {
            status: 'selesai',
        });
        return { isFinished: true };
    }

    await updateArisanInDb(arisan.id, {
        currentRound: nextRoundNumber,
        dueDate: newDueDate,
    });

    await addDoc(collection(db, COLLECTIONS.ROUNDS), {
        arisanId: arisan.id,
        roundNumber: nextRoundNumber,
        winnerId: nextWinner?.id || '',
        winnerName: nextWinner?.name || '',
        dueDate: Timestamp.fromDate(newDueDate),
        totalCollected: 0,
        payments: [],
    });

    for (const member of arisan.members) {
        await addDoc(collection(db, COLLECTIONS.PAYMENTS), {
            arisanId: arisan.id,
            memberId: member.id,
            round: nextRoundNumber,
            amount: member.contributionAmount,
            status: 'pending',
            userId: member.userId || null,
        });
    }

    return { isFinished: false };
};

export const findPaymentDoc = async (arisan: Arisan | undefined, arisanId: string, memberId: string, round: number) => {
    let q = query(
        collection(db, COLLECTIONS.PAYMENTS),
        where('arisanId', '==', arisanId),
        where('memberId', '==', memberId),
        where('round', '==', round)
    );
    let snapshot = await getDocs(q);

    if (snapshot.empty && arisan) {
        const member = arisan.members.find(m => m.id === memberId || m.name === memberId);
        if (member) {
            const altId = memberId === member.id ? member.name : member.id;
            q = query(
                collection(db, COLLECTIONS.PAYMENTS),
                where('arisanId', '==', arisanId),
                where('memberId', '==', altId),
                where('round', '==', round)
            );
            snapshot = await getDocs(q);
        }
    }
    return snapshot;
};

export interface SubmitPaymentPayload {
    paymentAccountId?: string;
    note?: string;
    proofDataUrl?: string;
    penaltyAmount?: number;
}

export const submitPaymentInDb = async (
    arisan: Arisan | undefined,
    arisanId: string,
    memberId: string,
    round: number,
    payload?: SubmitPaymentPayload
): Promise<{ createdId?: string; matchedMemberId: string } | null> => {
    const snapshot = await findPaymentDoc(arisan, arisanId, memberId, round);
    const extraFields: Record<string, unknown> = {
        status: 'submitted',
        submittedAt: serverTimestamp(),
        rejectionReason: null,
        rejectedAt: null,
        ...(payload?.paymentAccountId ? { paymentAccountId: payload.paymentAccountId } : {}),
        ...(payload?.note !== undefined ? { note: payload.note } : {}),
        ...(payload?.proofDataUrl ? { proofDataUrl: payload.proofDataUrl } : {}),
        ...(payload?.penaltyAmount !== undefined ? { penaltyAmount: payload.penaltyAmount } : {}),
    };

    if (snapshot.empty) {
        const member = arisan?.members.find(m => m.id === memberId);
        if (!member || !arisan) return null;

        const paymentRef = await addDoc(collection(db, COLLECTIONS.PAYMENTS), {
            arisanId,
            memberId: member.id,
            round,
            amount: member.contributionAmount,
            userId: member.userId || null,
            ...extraFields,
        });

        return { createdId: paymentRef.id, matchedMemberId: member.id };
    }

    await updateDoc(snapshot.docs[0].ref, extraFields);

    return { matchedMemberId: snapshot.docs[0].data().memberId as string };
};

export const approvePaymentInDb = async (
    arisan: Arisan | undefined,
    arisanId: string,
    memberId: string,
    round: number,
    approvedBy?: string
): Promise<{ matchedMemberId: string } | null> => {
    const snapshot = await findPaymentDoc(arisan, arisanId, memberId, round);
    if (snapshot.empty) return null;

    await updateDoc(snapshot.docs[0].ref, {
        status: 'approved',
        approvedAt: serverTimestamp(),
        rejectionReason: null,
        ...(approvedBy ? { approvedBy } : {}),
    });

    return { matchedMemberId: snapshot.docs[0].data().memberId as string };
};

export const rejectPaymentInDb = async (
    arisan: Arisan | undefined,
    arisanId: string,
    memberId: string,
    round: number,
    reason: string
): Promise<{ matchedMemberId: string } | null> => {
    const snapshot = await findPaymentDoc(arisan, arisanId, memberId, round);
    if (snapshot.empty) return null;

    await updateDoc(snapshot.docs[0].ref, {
        status: 'rejected',
        rejectedAt: serverTimestamp(),
        rejectionReason: reason,
    });

    return { matchedMemberId: snapshot.docs[0].data().memberId as string };
};

export const disburseRoundInDb = async (
    arisanId: string,
    roundNumber: number,
    disbursedBy: string,
    totalCollected: number,
    note?: string
): Promise<void> => {
    const roundSnap = await getDocs(
        query(
            collection(db, COLLECTIONS.ROUNDS),
            where('arisanId', '==', arisanId),
            where('roundNumber', '==', roundNumber)
        )
    );
    for (const rDoc of roundSnap.docs) {
        await updateDoc(rDoc.ref, {
            disbursedAt: serverTimestamp(),
            disbursedBy,
            totalCollected,
            ...(note ? { disbursedNote: note } : {}),
        });
    }
};

export const addMemberManuallyInDb = async (
    arisan: Arisan,
    memberData: Omit<Member, 'id' | 'joinedAt'>
): Promise<Member> => {
    const memberRef = await addDoc(collection(db, COLLECTIONS.ARISANS, arisan.id, 'members'), {
        ...memberData,
        userId: memberData.userId || null,
        joinedAt: serverTimestamp(),
    });

    await addDoc(collection(db, COLLECTIONS.PAYMENTS), {
        arisanId: arisan.id,
        memberId: memberRef.id,
        round: arisan.currentRound,
        amount: memberData.contributionAmount,
        status: 'pending',
        userId: memberData.userId || null,
    });

    return {
        id: memberRef.id,
        ...memberData,
        joinedAt: new Date(),
    };
};

export const subscribePaymentsAndRounds = (
    arisanIds: string[],
    onPaymentsUpdate: (arisanId: string, payments: Payment[]) => void,
    onRoundsUpdate: (arisanId: string, rounds: Round[]) => void
): (() => void) => {
    const unsubscribers: (() => void)[] = [];

    for (const arisanId of arisanIds) {
        const pUnsub = onSnapshot(
            query(collection(db, COLLECTIONS.PAYMENTS), where('arisanId', '==', arisanId)),
            snapshot => {
                const list = snapshot.docs.map(p => {
                    const pData = p.data();
                    return {
                        id: p.id,
                        ...pData,
                        submittedAt: pData.submittedAt ? toDate(pData.submittedAt) : undefined,
                        approvedAt: pData.approvedAt ? toDate(pData.approvedAt) : undefined,
                        rejectedAt: pData.rejectedAt ? toDate(pData.rejectedAt) : undefined,
                        paidAt: pData.paidAt ? toDate(pData.paidAt) : undefined,
                    } as Payment;
                });
                onPaymentsUpdate(arisanId, list);
            }
        );
        unsubscribers.push(pUnsub);

        const rUnsub = onSnapshot(
            query(collection(db, COLLECTIONS.ROUNDS), where('arisanId', '==', arisanId)),
            snapshot => {
                const list = snapshot.docs
                    .map(r => {
                        const rData = r.data();
                        return {
                            id: r.id,
                            ...rData,
                            dueDate: toDate(rData.dueDate),
                            completedAt: rData.completedAt ? toDate(rData.completedAt) : undefined,
                            disbursedAt: rData.disbursedAt ? toDate(rData.disbursedAt) : undefined,
                        } as Round;
                    })
                    .sort((a, b) => a.roundNumber - b.roundNumber);
                onRoundsUpdate(arisanId, list);
            }
        );
        unsubscribers.push(rUnsub);
    }

    return () => {
        unsubscribers.forEach(unsub => unsub());
    };
};

export const updatePaymentAccountsInDb = async (
    arisanId: string,
    paymentAccounts: PaymentAccount[]
): Promise<void> => {
    await updateDoc(doc(db, COLLECTIONS.ARISANS, arisanId), { paymentAccounts });
};

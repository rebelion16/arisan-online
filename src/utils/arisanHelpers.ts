import type { Arisan, Payment, Round } from '../types';

export const compressImageToDataUrl = (
    file: File,
    maxWidth = 800,
    quality = 0.7
): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca file'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('File bukan gambar yang valid'));
            img.onload = () => {
                const scale = img.width > maxWidth ? maxWidth / img.width : 1;
                const width = Math.round(img.width * scale);
                const height = Math.round(img.height * scale);

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    reject(new Error('Canvas tidak tersedia'));
                    return;
                }
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.src = reader.result as string;
        };
        reader.readAsDataURL(file);
    });
};

export const calculateLatePenalty = (
    arisan: Arisan,
    contributionAmount: number
): { daysLate: number; penaltyAmount: number } => {
    if (!arisan.dueDate) return { daysLate: 0, penaltyAmount: 0 };

    const dueDate = arisan.dueDate instanceof Date
        ? arisan.dueDate
        : (arisan.dueDate as { toDate: () => Date }).toDate();

    const now = new Date();
    if (now <= dueDate) return { daysLate: 0, penaltyAmount: 0 };

    const diffMs = now.getTime() - dueDate.getTime();
    const daysLate = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)));

    if (!arisan.settings?.penaltyEnabled || !arisan.settings.penaltyAmount) {
        return { daysLate, penaltyAmount: 0 };
    }

    const perDay = arisan.settings.penaltyType === 'percentage'
        ? Math.round((contributionAmount * arisan.settings.penaltyAmount) / 100)
        : arisan.settings.penaltyAmount;

    return {
        daysLate,
        penaltyAmount: perDay * daysLate,
    };
};

export const exportArisanCsv = (
    arisan: Arisan,
    rounds: Round[],
    payments: Payment[]
): void => {
    const headers = [
        'Putaran',
        'Penerima Giliran',
        'Anggota',
        'Nominal Setoran',
        'Denda',
        'Status Bayar',
        'Catatan',
        'Tanggal Setor',
        'Tanggal Disetujui',
    ];

    const rows: string[][] = [];
    const sortedRounds = [...rounds].sort((a, b) => a.roundNumber - b.roundNumber);

    for (const round of sortedRounds) {
        const roundPayments = payments.filter(p => p.round === round.roundNumber);
        for (const member of arisan.members) {
            const p = roundPayments.find(
                pay => pay.memberId === member.id || pay.memberId === member.name
            );
            rows.push([
                round.roundNumber.toString(),
                round.winnerName,
                member.name,
                (p?.amount ?? member.contributionAmount).toString(),
                (p?.penaltyAmount ?? 0).toString(),
                p?.status ?? 'pending',
                p?.note ?? '',
                p?.submittedAt ? new Date(p.submittedAt).toLocaleDateString('id-ID') : '',
                p?.approvedAt ? new Date(p.approvedAt).toLocaleDateString('id-ID') : '',
            ]);
        }
    }

    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const csvContent =
        '\uFEFF' +
        [headers.map(escapeCsv).join(','), ...rows.map(r => r.map(escapeCsv).join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-${arisan.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

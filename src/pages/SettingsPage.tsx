import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    ArrowLeft, Wallet, Settings, User, Phone, Mail,
    Moon, Sun, LogOut, Save, Loader2
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const SettingsPage: React.FC = () => {
    const navigate = useNavigate();
    const { user, updateProfile, logout } = useAuth();
    const { showToast } = useToast();

    const [name, setName] = useState(user?.name || '');
    const [phone, setPhone] = useState(user?.phone || '');
    const [isSaving, setIsSaving] = useState(false);
    const [isDark, setIsDark] = useState(() => localStorage.getItem('theme') === 'dark');

    const handleToggleTheme = () => {
        const nextDark = !isDark;
        setIsDark(nextDark);
        document.documentElement.setAttribute('data-theme', nextDark ? 'dark' : 'light');
        localStorage.setItem('theme', nextDark ? 'dark' : 'light');
    };

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) {
            showToast('Nama lengkap tidak boleh kosong', 'error');
            return;
        }

        setIsSaving(true);
        const result = await updateProfile({ name: name.trim(), phone: phone.trim() });
        setIsSaving(false);

        if (result.success) {
            showToast('Profil berhasil diperbarui', 'success');
        } else {
            showToast(result.error || 'Gagal menyimpan profil', 'error');
        }
    };

    const handleLogout = async () => {
        await logout();
        navigate('/');
    };

    return (
        <div className="page">
            <header className="header">
                <div className="header-content">
                    <button onClick={() => navigate('/dashboard')} className="btn btn-ghost btn-icon">
                        <ArrowLeft size={20} />
                    </button>
                    <h1 className="font-semibold" style={{ flex: 1, textAlign: 'center' }}>
                        Pengaturan
                    </h1>
                    <div style={{ width: 40 }} />
                </div>
            </header>

            <main className="container py-lg" style={{ paddingBottom: '88px' }}>
                {/* Profile Card */}
                <form onSubmit={handleSaveProfile} className="card card-body mb-lg">
                    <h2 className="font-semibold mb-md flex items-center gap-sm">
                        <User size={18} />
                        Profil Akun
                    </h2>

                    <div className="form-group">
                        <label className="form-label flex items-center gap-sm">
                            <Mail size={14} className="text-muted" />
                            <span>Email</span>
                        </label>
                        <input
                            type="email"
                            className="form-input"
                            value={user?.email || ''}
                            disabled
                            style={{ background: 'var(--bg-secondary)', opacity: 0.7 }}
                        />
                    </div>

                    <div className="form-group">
                        <label className="form-label flex items-center gap-sm">
                            <User size={14} className="text-muted" />
                            <span>Nama Lengkap</span>
                        </label>
                        <input
                            type="text"
                            className="form-input"
                            placeholder="Masukkan nama lengkap"
                            value={name}
                            onChange={e => setName(e.target.value)}
                        />
                    </div>

                    <div className="form-group">
                        <label className="form-label flex items-center gap-sm">
                            <Phone size={14} className="text-muted" />
                            <span>Nomor WhatsApp / HP</span>
                        </label>
                        <input
                            type="tel"
                            className="form-input"
                            placeholder="08xxxxxxxxxx"
                            value={phone}
                            onChange={e => setPhone(e.target.value)}
                        />
                    </div>

                    <button type="submit" className="btn btn-primary w-full" disabled={isSaving}>
                        {isSaving ? (
                            <>
                                <Loader2 size={18} className="animate-pulse" />
                                Menyimpan...
                            </>
                        ) : (
                            <>
                                <Save size={18} />
                                Simpan Profil
                            </>
                        )}
                    </button>
                </form>

                {/* Appearance Card */}
                <div className="card card-body mb-lg">
                    <div className="flex justify-between items-center">
                        <div className="flex items-center gap-md">
                            <div className="avatar" style={{ background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}>
                                {isDark ? <Moon size={20} /> : <Sun size={20} />}
                            </div>
                            <div>
                                <div className="font-semibold">Tampilan {isDark ? 'Gelap' : 'Terang'}</div>
                                <div className="text-xs text-muted">Ubah tema aplikasi (Light / Dark Mode)</div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={handleToggleTheme}
                            className="btn btn-secondary btn-sm"
                        >
                            {isDark ? 'Mode Terang' : 'Mode Gelap'}
                        </button>
                    </div>
                </div>

                {/* Logout Card */}
                <div className="card card-body">
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="btn btn-outline w-full text-error"
                        style={{ borderColor: 'var(--error)' }}
                    >
                        <LogOut size={18} />
                        Keluar dari Akun
                    </button>
                </div>
            </main>

            {/* Bottom Navigation */}
            <nav className="bottom-nav">
                <Link to="/dashboard" className="nav-item">
                    <Wallet />
                    <span>Arisan</span>
                </Link>
                <Link to="/settings" className="nav-item active">
                    <Settings />
                    <span>Pengaturan</span>
                </Link>
            </nav>
        </div>
    );
};

export default SettingsPage;

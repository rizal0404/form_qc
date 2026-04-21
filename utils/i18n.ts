
// Simple translation utility
// Default to Indonesian ('id')

type Language = 'id' | 'en';

// Current language setting
// In a real app, this might be stored in localStorage or Context
let currentLang: Language = 'id';

export const getLanguage = (): Language => currentLang;

export const setLanguage = (lang: Language) => {
    currentLang = lang;
    // Trigger a re-render if we were using a real hook/context system
    // For now, this is static for the default view
};

type Translations = Record<string, Record<Language, string>>;

const translations: Translations = {
    // Navigation
    'nav.privacy': {
        id: 'Kebijakan Privasi',
        en: 'Privacy Policy'
    },
    'nav.terms': {
        id: 'Syarat dan Ketentuan',
        en: 'Terms of Service'
    },
    'nav.signin': {
        id: 'Masuk',
        en: 'Sign In'
    },
    'nav.getStarted': {
        id: 'Mulai Sekarang',
        en: 'Get Started'
    },

    // Landing Page - Hero
    'hero.badge': {
        id: 'MONITORING KONTROL KUALITAS INDUSTRI',
        en: 'INDUSTRIAL QUALITY CONTROL MONITORING'
    },
    'hero.title.prefix': {
        id: 'Analisis Presisi untuk',
        en: 'Precision Analytics for'
    },
    'hero.title.highlight': {
        id: 'Operasi Laboratorium',
        en: 'Laboratory Operations'
    },
    'hero.description': {
        id: 'CemLab QC adalah sistem informasi laboratorium profesional yang dirancang untuk memantau dan mengelola proses kontrol kualitas semen dengan analitik real-time dan pelaporan otomatis.',
        en: 'CemLab QC is a professional laboratory information system designed to monitor and manage cement quality control processes with real-time analytics and automated reporting.'
    },

    // Landing Page - Features
    'feature.entry.title': {
        id: 'Entri Real-time',
        en: 'Real-time Entry'
    },
    'feature.entry.desc': {
        id: 'Rekam hasil analisis secara instan di berbagai unit produksi dan sub-unit dengan formulir entri data yang disederhanakan.',
        en: 'Record analysis results instantly across different production units and subunits with simplified data entry forms.'
    },
    'feature.trends.title': {
        id: 'Tren Tingkat Lanjut',
        en: 'Advanced Trends'
    },
    'feature.trends.desc': {
        id: 'Visualisasikan parameter kualitas dari waktu ke waktu dengan grafik interaktif untuk mendeteksi penyimpangan dan menjaga standar produksi.',
        en: 'Visualize quality parameters over time with interactive charts to detect deviations and maintain production standards.'
    },
    'feature.export.title': {
        id: 'Ekspor Google',
        en: 'Google Export'
    },
    'feature.export.desc': {
        id: 'Sinkronkan data laboratorium Anda secara otomatis dengan Google Sheets untuk kolaborasi mudah dan pelaporan eksternal.',
        en: 'Automatically synchronize your laboratory data with Google Sheets for easy collaboration and external reporting.'
    },

    // Footer
    'footer.sysName': {
        id: 'Sistem Laboratorium CemLab QC',
        en: 'CemLab QC Laboratory System'
    },
    'footer.disclaimer': {
        id: 'CemLab QC berkomitmen untuk menjaga keamanan dan integritas data manufaktur Anda. Penggunaan aplikasi ini terbatas hanya untuk personel laboratorium yang berwenang.',
        en: 'CemLab QC is committed to ensuring the security and integrity of your manufacturing data. Use of this application is restricted to authorized laboratory personnel only.'
    },
    'footer.rights': {
        id: 'Hak cipta dilindungi undang-undang.',
        en: 'All rights reserved.'
    },

    // Login Page
    'login.subtitle': {
        id: 'Sistem Informasi Laboratorium',
        en: 'Laboratory Information System'
    },
    'login.signin.title': {
        id: 'Masuk ke akun Anda',
        en: 'Sign In to your account'
    },
    'login.signup.title': {
        id: 'Buat akun baru',
        en: 'Create an account'
    },
    'login.email': {
        id: 'Alamat Email',
        en: 'Email Address'
    },
    'login.password': {
        id: 'Kata Sandi',
        en: 'Password'
    },
    'login.button.signin': {
        id: 'Masuk',
        en: 'Sign In'
    },
    'login.button.register': {
        id: 'Daftar',
        en: 'Register'
    },
    'login.button.processing': {
        id: 'Memproses...',
        en: 'Processing...'
    },
    'login.google': {
        id: 'Masuk dengan Google',
        en: 'Sign In with Google'
    },
    'login.noAccount': {
        id: 'Belum punya akun?',
        en: "Don't have an account?"
    },
    'login.hasAccount': {
        id: 'Sudah punya akun?',
        en: 'Already have an account?'
    },
    'login.footer': {
        id: 'Sistem Kontrol Kualitas Laboratorium Semen Aman v1.1',
        en: 'Secure Cement Laboratory Quality Control System v1.1'
    },
    'login.success.register': {
        id: 'Pendaftaran berhasil! Anda mungkin perlu memverifikasi email Anda.',
        en: 'Registration successful! You may need to verify your email.'
    },
    'login.error.generic': {
        id: 'Terjadi kesalahan saat otentikasi',
        en: 'An error occurred during authentication'
    },
    'login.forgotPassword': {
        id: 'Lupa kata sandi?',
        en: 'Forgot password?'
    },
    'login.resetPassword.title': {
        id: 'Reset Kata Sandi',
        en: 'Reset Password'
    },
    'login.resetPassword.desc': {
        id: 'Masukkan email Anda untuk menerima link reset kata sandi.',
        en: 'Enter your email to receive a password reset link.'
    },
    'login.resetPassword.send': {
        id: 'Kirim Link Reset',
        en: 'Send Reset Link'
    },
    'login.resetPassword.backToLogin': {
        id: 'Kembali ke login',
        en: 'Back to login'
    },
    'login.resetPassword.success': {
        id: 'Link reset kata sandi telah dikirim ke email Anda. Silakan cek inbox Anda.',
        en: 'Password reset link has been sent to your email. Please check your inbox.'
    },
    'login.newPassword.title': {
        id: 'Buat Kata Sandi Baru',
        en: 'Create New Password'
    },
    'login.newPassword.label': {
        id: 'Kata Sandi Baru',
        en: 'New Password'
    },
    'login.newPassword.confirm': {
        id: 'Konfirmasi Kata Sandi',
        en: 'Confirm Password'
    },
    'login.newPassword.submit': {
        id: 'Simpan Kata Sandi',
        en: 'Save Password'
    },
    'login.newPassword.success': {
        id: 'Kata sandi berhasil diperbarui! Silakan login.',
        en: 'Password updated successfully! Please log in.'
    },
    'login.newPassword.mismatch': {
        id: 'Kata sandi tidak cocok.',
        en: 'Passwords do not match.'
    },
    'login.newPassword.tooShort': {
        id: 'Kata sandi minimal 6 karakter.',
        en: 'Password must be at least 6 characters.'
    },
    'sidebar.changePassword': {
        id: 'Ganti Kata Sandi',
        en: 'Change Password'
    },
    'sidebar.changePassword.current': {
        id: 'Kata Sandi Saat Ini',
        en: 'Current Password'
    },
    'sidebar.changePassword.new': {
        id: 'Kata Sandi Baru',
        en: 'New Password'
    },
    'sidebar.changePassword.confirm': {
        id: 'Konfirmasi Kata Sandi Baru',
        en: 'Confirm New Password'
    },
    'sidebar.changePassword.submit': {
        id: 'Simpan',
        en: 'Save'
    },
    'sidebar.changePassword.cancel': {
        id: 'Batal',
        en: 'Cancel'
    },
    'sidebar.changePassword.success': {
        id: 'Kata sandi berhasil diubah!',
        en: 'Password changed successfully!'
    },
    'sidebar.changePassword.mismatch': {
        id: 'Kata sandi baru tidak cocok.',
        en: 'New passwords do not match.'
    },
    'sidebar.changePassword.tooShort': {
        id: 'Kata sandi minimal 6 karakter.',
        en: 'Password must be at least 6 characters.'
    },

    // View Selector Modal
    'view.selector.title': {
        id: 'Pilih Tampilan Entri Data',
        en: 'Select Data Entry View'
    },
    'view.selector.desc': {
        id: 'Pilih cara Anda ingin memasukkan data analisis.',
        en: 'Choose how you want to input analysis data.'
    },
    'view.card.title': {
        id: 'Tampilan Kartu',
        en: 'Card View'
    },
    'view.card.desc': {
        id: 'Antarmuka visual menampilkan slot waktu sebagai kartu. Terbaik untuk melihat status dan memasukkan data waktu tertentu.',
        en: 'Visual interface showing individual time slots as cards. Best for viewing status and entering data for specific times.'
    },
    'view.spreadsheet.title': {
        id: 'Tampilan Spreadsheet',
        en: 'Spreadsheet View'
    },
    'view.spreadsheet.desc': {
        id: 'Antarmuka tabel seperti Excel. Terbaik untuk verifikasi massal, salin-tempel data, dan melihat tren dalam grid.',
        en: 'Excel-like table interface. Best for rapid bulk verification, copy-pasting data, and viewing trends in a grid.'
    },

    // Dashboard General
    'dashboard.plants': {
        id: 'Pabrik',
        en: 'Plants'
    },
    'dashboard.selectPlant': {
        id: 'Pilih Pabrik',
        en: 'Select Plant'
    },
    'dashboard.overview': {
        id: 'Ringkasan Dasbor',
        en: 'Dashboard Overview'
    },
    'dashboard.noOperator': {
        id: 'Tanpa Operator',
        en: 'No Operator'
    },
    'dashboard.noShift': {
        id: 'Tanpa Shift',
        en: 'No Shift'
    },
    'dashboard.selectInForm': {
        id: 'Pilih di Form',
        en: 'Select in Form'
    },
    'dashboard.dataEntry': {
        id: 'Entri Data',
        en: 'Data Entry'
    },
    'dashboard.trends': {
        id: 'Tren',
        en: 'Trends'
    },
    'dashboard.loading': {
        id: 'Memuat...',
        en: 'Loading...'
    },
    'dashboard.noPlantsDefined': {
        id: 'Tidak ada pabrik yang ditentukan.',
        en: 'No plants defined.'
    },
    'dashboard.noPlantsAssigned': {
        id: 'Tidak ada pabrik yang ditugaskan kepada Anda.',
        en: 'No plants assigned to you.'
    },
    'dashboard.noPlantsAvailable': {
        id: 'Tidak Ada Pabrik Tersedia',
        en: 'No Plants Available'
    },
    'dashboard.seedData': {
        id: 'Pergi ke Konfigurasi untuk mengisi data awal.',
        en: 'Go to Configuration to seed initial data.'
    },
    'dashboard.noAccessContact': {
        id: 'Anda belum diberikan akses ke pabrik mana pun. Hubungi administrator Anda.',
        en: 'You have not been assigned access to any plants. Contact your administrator.'
    },
    'dashboard.goToConfig': {
        id: 'Pergi ke Konfigurasi',
        en: 'Go to Configuration'
    },

    // Data Entry View
    'entry.showingSlots': {
        id: 'Menampilkan slot untuk',
        en: 'Showing slots for'
    },
    'entry.searchPlaceholder': {
        id: 'Cari Unit, Sampel...',
        en: 'Search Unit, Sample...'
    },
    'entry.noSamplesMatch': {
        id: 'Tidak ada sampel yang cocok dengan filter atau pencarian Anda.',
        en: 'No samples match your filter or search.'
    },
    'entry.product': {
        id: 'Produk:',
        en: 'Product:'
    },
    'entry.all': {
        id: 'Semua',
        en: 'All'
    },
    'entry.streams': {
        id: 'Aliran',
        en: 'Streams'
    },
    'entry.noSlots': {
        id: 'Tidak ada slot terjadwal untuk konfigurasi shift ini.',
        en: 'No scheduled slots for this shift configuration.'
    },
    'entry.noMatchingProduct': {
        id: 'Tidak ada sampel yang cocok dengan tipe produk yang dipilih.',
        en: 'No samples match the selected product type.'
    },
    'entry.shift': {
        id: 'Shift',
        en: 'Shift'
    }
};

/**
 * Get translation for a key
 * @param key The translation key
 * @returns The translated string
 */
export const t = (key: string): string => {
    const item = translations[key];
    if (!item) {
        console.warn(`Translation missing for key: ${key}`);
        return key;
    }
    return item[currentLang] || item['en'] || key;
};

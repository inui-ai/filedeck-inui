import { t } from '../../shared/i18n';
import React from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Download,
  FolderSync,
  HelpCircle,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import type { DriveAuthStatus } from '../../shared/types';
import { ExternalLink } from './ExternalLink';

const URLS = {
  cloudConsole: 'https://console.cloud.google.com/',
  driveApiLibrary: 'https://console.cloud.google.com/apis/library/drive.googleapis.com',
  credentials: 'https://console.cloud.google.com/apis/credentials',
  consentScreen: 'https://console.cloud.google.com/apis/credentials/consent',
  googleDrive: 'https://drive.google.com/',
} as const;

interface DriveDocsViewProps {
  driveAuth: DriveAuthStatus;
  onOpenDriveSettings: () => void;
  onOpenSyncQueue: () => void;
}

export const DriveDocsView: React.FC<DriveDocsViewProps> = ({
  driveAuth,
  onOpenDriveSettings,
  onOpenSyncQueue,
}) => {
  return (
    <div className="docs-view">
      {/* Ringkasan status & tombol cepat */}
      <section className="docs-hero">
        <div className="docs-hero-copy">
          <div className="docs-eyebrow">
            <BookOpen size={14} strokeWidth={1.7} />
            <span>{t("Panduan Pengguna")}</span>
          </div>
          <h1 className="docs-title">{t("Menghubungkan & Menggunakan Google Drive")}</h1>
          <p className="docs-subtitle">{t("Ikuti 4 langkah singkat di bawah ini untuk menghubungkan akun Google Drive Anda, lalu kelola file komputer dan cloud dari satu tempat dengan aman.")}{" "}</p>
        </div>

        <div className="docs-hero-status">
          <div className="status-inline">
            <span
              className={`status-dot${
                driveAuth.connected ? ' connected' : driveAuth.error ? ' error' : ''
              }`}
            />
            <strong>
              {driveAuth.connected
                ? t`Terhubung · ${driveAuth.email || driveAuth.displayName || t('Akun aktif')}`
                : driveAuth.configured
                  ? t("Kredensial siap dihubungkan")
                  : t('Belum terhubung ke Google Drive')}
            </strong>
          </div>
          <div className="docs-hero-actions">
            <button type="button" className="btn btn-primary" onClick={onOpenDriveSettings}>
              <KeyRound size={15} strokeWidth={1.6} />
              <span>{driveAuth.connected ? t("Kelola Koneksi") : t("Hubungkan Sekarang")}</span>
            </button>
            <button type="button" className="btn" onClick={onOpenSyncQueue}>
              <RefreshCw size={15} strokeWidth={1.6} />
              <span>{t("Antrean Sync")}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Bagian 1: Langkah menghubungkan */}
      <section className="docs-card" aria-labelledby="docs-setup-title">
        <div className="docs-card-head">
          <div>
            <h2 id="docs-setup-title" className="docs-section-title">{t("1. Cara Menghubungkan Google Drive")}{" "}</h2>
            <p className="docs-section-desc">{t("Cukup dilakukan sekali. Setelah login berhasil, koneksi akan tetap aktif secara otomatis.")}{" "}</p>
          </div>
        </div>

        <div className="docs-steps-grid">
          <article className="docs-step">
            <div className="docs-step-head">
              <span className="docs-step-num num">1</span>
              <h3>{t("Buat akses di Google Cloud")}</h3>
            </div>
            <p>{t("Buka")}{" "}<ExternalLink href={URLS.cloudConsole}>Google Cloud Console</ExternalLink>{t(", aktifkan")}{" "}<ExternalLink href={URLS.driveApiLibrary}>Google Drive API</ExternalLink>{t(", lalu buat")}{" "}<ExternalLink href={URLS.credentials}>OAuth client ID</ExternalLink>{" "}{t("bertipe")}{' '}
              <strong>Desktop app</strong>.
            </p>
          </article>

          <article className="docs-step">
            <div className="docs-step-head">
              <span className="docs-step-num num">2</span>
              <h3>{t("Daftarkan email Anda (Mode Testing)")}</h3>
            </div>
            <p>{t("Bila status aplikasi di Google Cloud masih")}{" "}<em>{t("Testing")}</em>{t(", tambahkan alamat Gmail Anda ke daftar")}{" "}<strong>Test users</strong>{" "}{t("di halaman")}{' '}
              <ExternalLink href={URLS.consentScreen}>OAuth consent screen</ExternalLink>{" "}{t("agar proses login tidak diblokir Google.")}{" "}</p>
          </article>

          <article className="docs-step">
            <div className="docs-step-head">
              <span className="docs-step-num num">3</span>
              <h3>{t("Masukkan Client ID & Secret")}</h3>
            </div>
            <p>{t("Klik")}{" "}<strong>{t("Hubungkan Sekarang")}</strong>{" "}{t("di atas (atau ikon roda gigi di sidebar), lalu tempel")}{" "}<code>Client ID</code>{" "}{t("dan")}{" "}<code>Client Secret</code>{" "}{t("yang sudah disalin.")}{" "}</p>
          </article>

          <article className="docs-step">
            <div className="docs-step-head">
              <span className="docs-step-num num">4</span>
              <h3>{t("Setujui login di browser")}</h3>
            </div>
            <p>{t("Browser akan terbuka ke halaman Google. Pilih akun Anda dan klik")}{" "}<em>Allow</em>{" "}{t("dalam")}{' '}
              <strong>{t("3 menit")}</strong>{t(". Tab browser dapat langsung ditutup setelah selesai.")}{" "}</p>
          </article>
        </div>
      </section>

      {/* Bagian 2: Cara memakai fitur utama */}
      <section className="docs-card" aria-labelledby="docs-usage-title">
        <div className="docs-card-head">
          <div>
            <h2 id="docs-usage-title" className="docs-section-title">{t("2. Cara Kerja Sinkronisasi, Unggah & Unduh")}{" "}</h2>
            <p className="docs-section-desc">{t("Pilih cara yang paling sesuai dengan kebutuhan Anda saat mengelola file.")}{" "}</p>
          </div>
        </div>

        <div className="docs-three-col">
          <div className="docs-feature-card">
            <div className="docs-feature-head">
              <span className="docs-icon-chip">
                <FolderSync size={16} strokeWidth={1.6} />
              </span>
              <h3>{t("Sinkronkan Folder")}</h3>
            </div>
            <p>{t("Klik")}{" "}<strong>{t("Sinkronkan ke Drive")}</strong>{" "}{t("di kanan atas untuk mencadangkan seluruh isi folder aktif ke folder bernama sama di")}{' '}
              <ExternalLink href={URLS.googleDrive}>Google Drive (My Drive)</ExternalLink>{t(". Hanya file baru atau yang berubah yang akan diunggah.")}{" "}</p>
          </div>

          <div className="docs-feature-card">
            <div className="docs-feature-head">
              <span className="docs-icon-chip">
                <UploadCloud size={16} strokeWidth={1.6} />
              </span>
              <h3>{t("Unggah File Pilihan")}</h3>
            </div>
            <p>{t("Centang file/folder tertentu lalu klik")}{" "}<strong>{t("Unggah ke Drive")}</strong>{t(". Jika sudah ada file bernama sama di folder Drive tersebut, versi lama akan diperbarui tanpa membuat duplikat.")}{" "}</p>
          </div>

          <div className="docs-feature-card">
            <div className="docs-feature-head">
              <span className="docs-icon-chip">
                <Download size={16} strokeWidth={1.6} />
              </span>
              <h3>{t("Unduh ke Komputer")}</h3>
            </div>
            <p>{t("Dari tab Google Drive atau file berstatus")}{" "}<code>{t('Di Drive')}</code>{t(", klik")}{' '}
              <strong>{t("Unduh")}</strong>{t(". Google Docs, Sheets, dan Slides otomatis dikonversi ke")}{' '}
              <code>.docx</code>, <code>.xlsx</code>{t(", atau")}{" "}<code>.pptx</code>.
            </p>
          </div>
        </div>
      </section>

      {/* Bagian 3: Arti label status */}
      <section className="docs-card" aria-labelledby="docs-badges-title">
        <div className="docs-card-head">
          <div>
            <h2 id="docs-badges-title" className="docs-section-title">{t("3. Arti Status di Daftar File")}{" "}</h2>
            <p className="docs-section-desc">{t("Saat folder komputer dipetakan ke Google Drive, kolom Status menunjukkan kondisi terbaru tiap file.")}{" "}</p>
          </div>
        </div>

        <div className="docs-status-grid">
          <div className="docs-status-item">
            <span className="status-tag">
              <span className="status-dot connected" />
              <strong>{t("Tersinkron")}</strong>
            </span>
            <p>{t("File di komputer dan di Google Drive sudah sama.")}</p>
          </div>

          <div className="docs-status-item">
            <span className="status-tag">
              <span className="status-dot pending" />
              <strong>{t("Perlu sync")}</strong>
            </span>
            <p>{t("File berubah di salah satu sisi (ukuran atau waktu ubah berbeda).")}</p>
          </div>

          <div className="docs-status-item">
            <span className="status-tag">
              <CheckCircle2 size={14} strokeWidth={1.6} style={{ color: 'var(--text-muted)' }} />
              <strong>{t("Lokal")}</strong>
            </span>
            <p>{t("File baru ada di komputer Anda dan belum diunggah ke Drive.")}</p>
          </div>

          <div className="docs-status-item">
            <span className="status-tag">
              <Cloud size={14} strokeWidth={1.6} style={{ color: 'var(--accent-strong)' }} />
              <strong>{t('Di Drive')}</strong>
            </span>
            <p>{t("File hanya ada di Google Drive. Klik unduh untuk menyimpannya di komputer.")}</p>
          </div>
        </div>
      </section>

      {/* Bagian 4: Keamanan & Tanya Jawab */}
      <section className="docs-card" aria-labelledby="docs-faq-title">
        <div className="docs-card-head">
          <div>
            <h2 id="docs-faq-title" className="docs-section-title">{t("4. Keamanan & Pertanyaan Umum")}{" "}</h2>
          </div>
        </div>

        <div className="docs-faq-list">
          <div className="docs-faq-item">
            <span className="docs-icon-chip">
              <ShieldCheck size={16} strokeWidth={1.6} />
            </span>
            <div>
              <h3>{t("Apakah data login dan file saya aman?")}</h3>
              <p>{t("Ya.")}{" "}<code>Client Secret</code>{" "}{t("dan token Google Anda dienkripsi oleh sistem keamanan Windows (DPAPI), tidak pernah dikirim ke server pihak ketiga, dan penghapusan file lokal selalu masuk ke")}{" "}<strong>{t("Recycle Bin")}</strong>{" "}{t("(bisa dipulihkan).")}{" "}</p>
            </div>
          </div>

          <div className="docs-faq-item">
            <span className="docs-icon-chip">
              <HelpCircle size={16} strokeWidth={1.6} />
            </span>
            <div>
              <h3>{t("Apakah sinkronisasi berjalan dua arah otomatis?")}</h3>
              <p>{t("Saat ini")}{" "}<strong>{t("Sinkronkan ke Drive")}</strong>{" "}{t("berjalan satu arah dari")}{' '}
                <strong>{t("Komputer → Google Drive")}</strong>{t(". File baru yang hanya ada di Drive akan ditandai")}{" "}<code>{t('Di Drive')}</code>{" "}{t("dan bisa Anda unduh kapan saja secara manual.")}{" "}</p>
            </div>
          </div>
        </div>

        <details className="docs-details">
          <summary>
            <ChevronRight size={15} strokeWidth={1.7} className="docs-details-arrow" />
            <span>{t("Detail teknis untuk pengguna lanjutan (OAuth, PKCE, & .env)")}</span>
          </summary>
          <div className="docs-details-body">
            <ul>
              <li>{t("Proses login memakai")}{" "}<strong>OAuth 2.0 PKCE (SHA-256)</strong> +{' '}
                <code>state</code>{" "}{t("acak dengan server loopback sementara di")}{' '}
                <code>http://127.0.0.1:&lt;port&gt;/oauth2callback</code>.
              </li>
              <li>{t("Anda dapat mengisi")}{" "}<code>GOOGLE_CLIENT_ID</code>{" "}{t("dan")}{' '}
                <code>GOOGLE_CLIENT_SECRET</code>{" "}{t("melalui file")}{" "}<code>.env</code>{" "}{t("di folder aplikasi sebagai alternatif pengisian di UI.")}{" "}</li>
              <li>{t("Konfigurasi terenkripsi disimpan di")}{" "}<code>filedeck-config.json</code>{" "}{t("dan riwayat antrean sinkronisasi disimpan di")}{" "}<code>filedeck-sync-queue.json</code>{" "}{t("(maks. 500 tugas).")}{" "}</li>
              <li>{t("Menekan tombol")}{" "}<strong>{t("Putuskan")}</strong>{" "}{t("di Pengaturan akan mencabut token ke Google serta menghapus token tersimpan di komputer Anda.")}{" "}</li>
            </ul>
          </div>
        </details>
      </section>
    </div>
  );
};

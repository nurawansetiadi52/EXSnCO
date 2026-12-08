import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Terjadi kesalahan pada aplikasi.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed.error) {
          friendlyMessage = `Akses data (${parsed.path || 'sistem'}) mengalami kendala: ${parsed.error}`;
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F1F6F4] dark:bg-[#0F1F28] p-5">
          <div className="sneat-card max-w-lg w-full rounded-lg p-6 text-center">
            <h2 className="text-base font-semibold text-[#172B36] dark:text-[#F1F6F4] mb-2">
              Terjadi Gangguan Sistem
            </h2>
            <p className="text-sm text-[#3C5D68] dark:text-[#D9E8E2] mb-5 leading-relaxed">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-[#114C5A] hover:bg-[#0D3C47] text-[#F1F6F4] dark:bg-[#FFC801] dark:hover:bg-[#E5B400] dark:text-[#172B36] text-sm font-semibold transition-colors cursor-pointer"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

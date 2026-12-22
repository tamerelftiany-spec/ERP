import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'حدث خطأ غير متوقع في التطبيق.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full bg-white border border-[#DDE3EC] rounded-lg p-6 text-right">
            <div className="flex items-center gap-3 text-[#B91C1C] mb-3">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="text-base font-semibold">تعذر تحميل الشيت</h1>
            </div>
            <p className="text-sm text-[#475569] leading-relaxed mb-4">
              حدث خطأ أثناء عرض البيانات أو مزامنتها. يمكنك إعادة تحميل الصفحة للاستمرار في العمل.
            </p>
            <div className="text-xs font-mono bg-[#F8FAFC] border border-[#E2E8F0] rounded p-3 text-[#334155] mb-5 break-words" dir="ltr">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#172B4D] text-white text-sm font-medium rounded-md hover:bg-[#1E3A66] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
